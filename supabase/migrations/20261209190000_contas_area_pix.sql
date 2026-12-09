-- Migração · Contas a Pagar: área de Pix (pedidos do dono em 09/12/2026: "oq for boleto vai ser boleto oq nao for entra
-- na area de pix"; "pode ser pix de qualquer outra coisa"; "isso ai muda a categoria pro wesley lançar pix ou mudar
-- do pix")
--
-- O que faz:
--   - mkt.ap_bills.payment_method ('boleto' | 'pix'): ao gravar, sem linha digitável nem código de barras é 'pix', com
--     é 'boleto' (gatilho private.ap_bills_payment_method). Ganhar a linha depois volta a conta para boleto. Os
--     lançados até hoje entram pela mesma regra.
--   - mkt.ap_bills.pix_code: a chave Pix ou o código copia e cola, para o "Copiar código".
--   - api.ap_set_payment(id, p): troca a forma à mão (Boleto ↔ Pix) e grava o código Pix, para quem envia ou confere
--     (edit_payables), em conta não paga.
--   - mkt.ap_issues_of(b): as pendências sem "sem linha" para a conta Pix.
--   - api.ap_list aceita method ('boleto' | 'pix'), devolve payment_method e pix_code e conta pix e boleto em aberto.
--   - api.ap_summary ganha by_method: o pago do mês em boleto e em Pix.
-- Risco: baixo. Duas colunas novas, um gatilho e a lista e o resumo ganham campos; nada muda no que já é gravado.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_list de 20261209170000_socio_so_plumene.sql;
--   reaplicar api.ap_summary de 20261209170000_socio_so_plumene.sql;
--   drop function api.ap_set_payment(uuid, jsonb);
--   drop function mkt.ap_issues_of(mkt.ap_bills);
--   drop trigger ap_bills_payment_method on mkt.ap_bills;
--   drop function private.ap_bills_payment_method();
--   alter table mkt.ap_bills drop column payment_method, drop column pix_code;
-- Conferir (como o dono, no SQL Editor):
--   select payment_method, count(*) from mkt.ap_bills group by 1;

alter table mkt.ap_bills
  add column if not exists payment_method text not null default 'boleto'
    check (payment_method in ('boleto', 'pix')),
  add column if not exists pix_code text check (pix_code is null or length(pix_code) between 1 and 512);

update mkt.ap_bills set payment_method = 'pix'
 where digitable_line is null and barcode is null and payment_method <> 'pix';

create or replace function private.ap_bills_payment_method() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.payment_method := case when new.digitable_line is null and new.barcode is null then 'pix' else 'boleto' end;
  elsif (old.digitable_line is null and old.barcode is null)
        and (new.digitable_line is not null or new.barcode is not null) then
    new.payment_method := 'boleto';
  end if;
  return new;
end $$;
revoke all on function private.ap_bills_payment_method() from public, anon, authenticated, mkt_worker, mkt_executor;

create or replace trigger ap_bills_payment_method before insert or update of digitable_line, barcode on mkt.ap_bills
  for each row execute function private.ap_bills_payment_method();

create or replace function mkt.ap_issues_of(b mkt.ap_bills) returns text[]
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  return case when b.payment_method = 'pix' then array_remove(mkt.ap_bill_issues(b), 'line')
              else mkt.ap_bill_issues(b) end;
end $$;
revoke all on function mkt.ap_issues_of(mkt.ap_bills) from public, anon, authenticated, mkt_worker, mkt_executor;

create or replace function api.ap_set_payment(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_method text := nullif(p->>'method', '');
  v_code text := nullif(btrim(regexp_replace(coalesce(p->>'pix_code', ''), '\s+', ' ', 'g')), '');
  b mkt.ap_bills;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or (v_method is not null and v_method not in ('boleto', 'pix'))
     or length(v_code) > 512 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  select * into b from mkt.ap_bills x where x.id = p_id;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status = 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'paid';
  end if;
  update mkt.ap_bills
     set payment_method = coalesce(v_method, payment_method),
         pix_code = case when p ? 'pix_code' then v_code else pix_code end
   where id = p_id
  returning * into b;
  return jsonb_build_object('id', b.id, 'payment_method', b.payment_method, 'pix_code', b.pix_code,
                            'updated_at', b.updated_at);
end $$;

revoke all on function api.ap_set_payment(uuid, jsonb) from public, anon;
grant execute on function api.ap_set_payment(uuid, jsonb) to authenticated;

create or replace function api.ap_list(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tab text := coalesce(p_filters->>'tab', 'pending');
  v_company text := nullif(p_filters->>'company', '');
  v_scheduled text := nullif(p_filters->>'scheduled', '');
  v_method text := nullif(p_filters->>'method', '');
  v_month date;
  v_end date;
  v_bills jsonb;
  v_receipts jsonb;
  v_counts jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if v_tab not in ('pending', 'issues', 'paid', 'receipts', 'all')
     or (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural'))
     or (v_scheduled is not null and v_scheduled not in ('yes', 'no'))
     or (v_method is not null and v_method not in ('boleto', 'pix')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  -- Sócio de uma empresa só (decisão 0062): a empresa dele vale sempre, peça a tela o que pedir.
  if authz.only_brand() is not null then
    v_company := authz.only_brand()::text;
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ordem1, x.ordem2, x.code), '[]') into v_bills
    from (
      select b.id, b.code, b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description,
             to_char(b.competence_on, 'YYYY-MM') as competence, b.due_on, b.amount_cents, b.digitable_line,
             b.file_path, b.file_name, b.payment_status, b.paid_on, b.paid_cents, b.system_status, b.notes,
             b.updated_at, (b.due_on < mkt.today() and b.payment_status <> 'paid') as is_overdue,
             to_jsonb(mkt.ap_issues_of(b)) as issues, b.scheduled_at,
             b.payment_method, b.pix_code,
             (select r.code from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1) as receipt_code,
             (select r.file_path from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1)
               as receipt_file_path,
             case when v_tab = 'paid' then -extract(epoch from b.paid_on) else extract(epoch from coalesce(b.due_on, date '9999-12-31')) end as ordem1,
             b.created_at as ordem2
        from mkt.ap_bills b
       where (v_company is null or b.company = v_company)
         and (v_scheduled is null or (b.scheduled_at is not null) = (v_scheduled = 'yes'))
         and (v_method is null or b.payment_method = v_method)
         and case v_tab
               when 'pending' then b.payment_status <> 'paid'
               when 'issues' then b.payment_status <> 'paid' and cardinality(mkt.ap_issues_of(b)) > 0
               when 'paid' then b.payment_status = 'paid' and b.paid_on between v_month and v_end
               when 'receipts' then false
               else true
             end
       limit 500
    ) x;

  select coalesce(jsonb_agg(to_jsonb(y) order by y.created_at desc), '[]') into v_receipts
    from (
      select r.id, r.code, r.link_status, r.pix_id, r.paid_on, r.amount_cents, r.payee, r.is_scheduled,
             r.file_path, r.file_name, r.notes, r.created_at,
             (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'company', b.company,
                                                           'beneficiary', b.beneficiary, 'due_on', b.due_on,
                                                           'amount_cents', b.amount_cents, 'score', c.score)
                                        order by c.score desc, b.due_on), '[]')
                from mkt.ap_open_candidates(r.id) c join mkt.ap_bills b on b.id = c.bill_id
               where v_company is null or b.company = v_company) as candidates
        from mkt.ap_receipts r
       where v_tab in ('receipts', 'all') and r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid())
       limit 500
    ) y;

  select jsonb_build_object(
           'pending', count(*) filter (where b.payment_status = 'pending'),
           'scheduled', count(*) filter (where b.payment_status <> 'paid' and b.scheduled_at is not null),
           'issues', count(*) filter (where b.payment_status <> 'paid' and cardinality(mkt.ap_issues_of(b)) > 0),
           'pix', count(*) filter (where b.payment_status <> 'paid' and b.payment_method = 'pix'),
           'boleto', count(*) filter (where b.payment_status <> 'paid' and b.payment_method = 'boleto'),
           'overdue', count(*) filter (where b.payment_status <> 'paid' and b.due_on < mkt.today()),
           'informed_no_receipt', count(*) filter (where b.payment_status = 'informed_no_receipt'),
           'to_post', count(*) filter (where b.payment_status = 'paid' and b.system_status in ('to_define', 'to_post')),
           'receipts_to_review', (select count(*) from mkt.ap_receipts r where r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid())))
    into v_counts
    from mkt.ap_bills b
   where v_company is null or b.company = v_company;

  return jsonb_build_object('has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
                            'month', to_char(v_month, 'YYYY-MM'), 'bills', v_bills, 'receipts', v_receipts,
                            'counts', v_counts);
end $$;

create or replace function api.ap_summary(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_company text := nullif(p_filters->>'company', '');
  v_month date;
  v_end date;
  v_months jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  -- Sócio de uma empresa só (decisão 0062): a empresa dele vale sempre, peça a tela o que pedir.
  if authz.only_brand() is not null then
    v_company := authz.only_brand()::text;
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  -- Os últimos 6 meses pagos, por empresa: a comparação com os meses anteriores.
  select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'paid_cents', coalesce(t.cents, 0),
                                               'paid_bills', coalesce(t.n, 0)) order by m desc), '[]')
    into v_months
    from generate_series(v_month - interval '5 months', v_month, interval '1 month') m
    left join lateral (
      select sum(b.paid_cents)::bigint as cents, count(*)::int as n
        from mkt.ap_bills b
       where b.payment_status = 'paid' and date_trunc('month', b.paid_on) = m
         and (v_company is null or b.company = v_company)
    ) t on true;

  return (
    with pagos as (
      select b.* from mkt.ap_bills b
       where b.payment_status = 'paid' and b.paid_on between v_month and v_end
         and (v_company is null or b.company = v_company)
    ),
    abertos as (
      select b.* from mkt.ap_bills b
       where b.payment_status <> 'paid' and (b.due_on is null or b.due_on <= v_end)
         and (v_company is null or b.company = v_company)
    )
    select jsonb_build_object(
      'has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
      'month', to_char(v_month, 'YYYY-MM'),
      'paid_cents', (select coalesce(sum(paid_cents), 0)::bigint from pagos),
      'paid_bills', (select count(*)::int from pagos),
      'interest_cents', (select coalesce(sum(greatest(paid_cents - amount_cents, 0)), 0)::bigint from pagos
                          where amount_cents is not null),
      'discount_cents', (select coalesce(sum(greatest(amount_cents - paid_cents, 0)), 0)::bigint from pagos
                          where amount_cents is not null),
      'by_company', (select coalesce(jsonb_agg(jsonb_build_object('company', company, 'paid_cents', cents,
                                                                 'paid_bills', n) order by cents desc), '[]')
                       from (select company, sum(paid_cents)::bigint as cents, count(*)::int as n
                               from pagos group by company) x),
      'by_method', (select coalesce(jsonb_agg(jsonb_build_object('method', payment_method, 'paid_cents', cents,
                                                                'paid_bills', n) order by payment_method), '[]')
                      from (select payment_method, sum(paid_cents)::bigint as cents, count(*)::int as n
                              from pagos group by payment_method) x),
      'by_category', (select coalesce(jsonb_agg(jsonb_build_object('company', company, 'category', category,
                                                                  'paid_cents', cents, 'paid_bills', n)
                                                order by company, cents desc), '[]')
                        from (select company, coalesce(category, 'other') as category,
                                     sum(paid_cents)::bigint as cents, count(*)::int as n
                                from pagos group by 1, 2) x),
      'open_cents', (select coalesce(sum(amount_cents), 0)::bigint from abertos where payment_status = 'pending'),
      'open_bills', (select count(*)::int from abertos where payment_status = 'pending'),
      'open_without_amount', (select count(*)::int from abertos where amount_cents is null),
      'informed_no_receipt_cents', (select coalesce(sum(amount_cents), 0)::bigint from abertos
                                     where payment_status = 'informed_no_receipt'),
      'informed_no_receipt_bills', (select count(*)::int from abertos where payment_status = 'informed_no_receipt'),
      'unlinked_receipts_cents', (select coalesce(sum(r.amount_cents), 0)::bigint from mkt.ap_receipts r
                                   where r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid()) and not r.is_scheduled
                                     and r.paid_on between v_month and v_end),
      'unlinked_receipts', (select count(*)::int from mkt.ap_receipts r
                             where r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid()) and r.paid_on between v_month and v_end),
      'to_post_bills', (select count(*)::int from pagos where system_status in ('to_define', 'to_post')),
      'months', v_months
    )
  );
end $$;
