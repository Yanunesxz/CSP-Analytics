-- Migração · Sócio de uma empresa só (pedido do dono em 09/12/2026: "acesso do junin eu quero que ele veja APENAS o
-- da Plumene"; "do Alvaro tbm só contas a pagar e resumo mas o dele so da plumene"; decisão 0062)
--
-- O que faz:
--   - mkt.profiles ganha only_brand (marca ou empresa única da pessoa; vazio = todas). Só o dono muda, no SQL
--     Editor: update mkt.profiles set only_brand = 'plumene' where id = (select id from auth.users
--     where lower(email) = '...');
--   - authz.only_brand() lê a da sessão. Com ela:
--     - mkt.parse_filters (o filtro de toda função kpi_*) troca a marca pedida pela dela;
--     - api.ap_list e api.ap_summary trocam a empresa pedida pela dela, e os comprovantes sem boleto só os que ela
--       mesma enviou;
--     - mkt.ap_auto_link só liga sozinho a boleto da empresa dela (a lista já só oferece os dela);
--     - um gatilho em mkt.ap_bills recusa (CAP-403) gravar, mudar ou apagar boleto de outra empresa, venha de
--       qualquer função;
--     - a leitura de arquivos do bucket contas-a-pagar só deixa abrir boleto da empresa dela e comprovante dela ou
--       ligado a boleto dela.
--   - api.my_only_brand devolve a da sessão, para a tela fixar a marca e a empresa.
-- Risco: médio. Mexe no filtro de todos os números; sem only_brand nada muda (todos os perfis de hoje).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop trigger ap_bills_only_brand on mkt.ap_bills;
--   drop function private.ap_bills_only_brand();
--   reaplicar mkt.parse_filters de 20261119120000_kpi_seo_geo_ga4.sql;
--   reaplicar mkt.ap_auto_link de 20261209150000_contas_agendamento_e_limpeza.sql;
--   reaplicar api.ap_summary de 20261208120000_contas_a_pagar.sql;
--   reaplicar api.ap_list de 20261209130000_contas_repetido_e_agendado.sql;
--   alter policy ap_files_read on storage.objects using (bucket_id = 'contas-a-pagar' and (select authz.can('view_payables')));
--   drop function mkt.ap_file_allowed(text);
--   drop function api.my_only_brand();
--   drop function authz.only_brand();
--   alter table mkt.profiles drop column only_brand;
-- Conferir (como o dono, no SQL Editor):
--   select p.display_name, p.role, p.only_brand from mkt.profiles p order by 1;

alter table mkt.profiles add column if not exists only_brand mkt.brand_code;

create or replace function authz.only_brand() returns mkt.brand_code
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select p.only_brand from mkt.profiles p where p.id = auth.uid()
$$;
revoke all on function authz.only_brand() from public;
grant execute on function authz.only_brand() to authenticated, mkt_worker, mkt_executor;

create or replace function mkt.parse_filters(p jsonb) returns mkt.kpi_filters
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  f mkt.kpi_filters;
  v_none constant uuid := '00000000-0000-0000-0000-000000000000';   -- não casa com nenhuma linha
begin
  p := coalesce(p, '{}');
  if jsonb_typeof(p) <> 'object' or exists (
       select 1 from jsonb_object_keys(p) k
        where k not in ('brand', 'period', 'compare', 'platform', 'campaign', 'operator', 'origin', 'sales_rep')) then
    raise sqlstate 'PT400' using message = 'KPI-400';
  end if;

  if p->>'brand' is not null then
    f.brand_id := coalesce((select b.id from mkt.brands b where b.code = (p->>'brand')::mkt.brand_code), v_none);
  end if;
  -- Sócio de uma marca só (decisão 0062): a marca dele vale sempre, peça a tela o que pedir.
  if authz.only_brand() is not null then
    f.brand_id := coalesce((select b.id from mkt.brands b where b.code = authz.only_brand()), v_none);
  end if;
  f.period   := coalesce(p->>'period', 'this_month');
  f.compare  := coalesce((p->>'compare')::boolean, true);
  f.platform := p->>'platform';
  f.operator := p->>'operator';
  f.origin   := p->>'origin';
  if p->>'campaign' is not null then
    f.campaign_ids := array(select c.id from mkt.campaigns c
                             where c.id::text = p->>'campaign'
                                or c.external_id = btrim(p->>'campaign')
                                or c.utm_campaign_key = mkt.utm_key(p->>'campaign'));
  end if;
  if p->>'sales_rep' is not null then
    f.sales_rep_id := coalesce((select r.id from mkt.sales_reps r where r.code = p->>'sales_rep'), v_none);
  end if;
  return f;
exception
  when check_violation or invalid_text_representation then
    raise sqlstate 'PT400' using message = 'KPI-400';
end $$;

create or replace function mkt.ap_auto_link(p_receipt uuid) returns mkt.ap_link_status
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_top int;
  v_n int;
  v_bill uuid;
begin
  -- Sócio de uma empresa só (decisão 0062): só boleto da empresa dele entra na conta.
  select * into r from mkt.ap_receipts where id = p_receipt for update;
  select max(c.score), count(*) filter (where c.score = (select max(score) from (select c0.* from mkt.ap_open_candidates(p_receipt) c0 join mkt.ap_bills b0 on b0.id = c0.bill_id
         where authz.only_brand() is null or b0.company = authz.only_brand()::text) m))
    into v_top, v_n
    from (select c0.* from mkt.ap_open_candidates(p_receipt) c0 join mkt.ap_bills b0 on b0.id = c0.bill_id
         where authz.only_brand() is null or b0.company = authz.only_brand()::text) c;
  if v_top is null then
    update mkt.ap_receipts set link_status = 'unlinked', bill_id = null where id = p_receipt;
    return 'unlinked';
  end if;
  -- Pagamento: só com certeza (linha igual, ou valor e nome iguais, e um só). Agendamento não dá baixa e o dono
  -- pediu para não ligar à mão o que já está certo: basta um único boleto com a melhor nota.
  if r.amount_cents is null or v_n <> 1 or (not r.is_scheduled and (v_top < 2 or r.paid_on is null)) then
    update mkt.ap_receipts set link_status = 'to_review', bill_id = null where id = p_receipt;
    return 'to_review';
  end if;
  select c.bill_id into v_bill from (select c0.* from mkt.ap_open_candidates(p_receipt) c0 join mkt.ap_bills b0 on b0.id = c0.bill_id
         where authz.only_brand() is null or b0.company = authz.only_brand()::text) c where c.score = v_top;
  update mkt.ap_receipts set link_status = 'auto_linked', bill_id = v_bill, linked_at = now(), linked_by = null
   where id = p_receipt;
  if r.is_scheduled then
    -- Agendamento: o boleto fica em aberto, marcado como agendado.
    update mkt.ap_bills set scheduled_at = coalesce(scheduled_at, now()) where id = v_bill;
  else
    update mkt.ap_bills
       set payment_status = 'paid', paid_on = r.paid_on, paid_cents = r.amount_cents,
           system_status = case when system_status = 'to_define' then 'to_post' else system_status end
     where id = v_bill;
  end if;
  return 'auto_linked';
end $$;

create or replace function api.ap_list(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tab text := coalesce(p_filters->>'tab', 'pending');
  v_company text := nullif(p_filters->>'company', '');
  v_scheduled text := nullif(p_filters->>'scheduled', '');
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
     or (v_scheduled is not null and v_scheduled not in ('yes', 'no')) then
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
             to_jsonb(mkt.ap_bill_issues(b)) as issues, b.scheduled_at,
             (select r.code from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1) as receipt_code,
             (select r.file_path from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1)
               as receipt_file_path,
             case when v_tab = 'paid' then -extract(epoch from b.paid_on) else extract(epoch from coalesce(b.due_on, date '9999-12-31')) end as ordem1,
             b.created_at as ordem2
        from mkt.ap_bills b
       where (v_company is null or b.company = v_company)
         and (v_scheduled is null or (b.scheduled_at is not null) = (v_scheduled = 'yes'))
         and case v_tab
               when 'pending' then b.payment_status <> 'paid'
               when 'issues' then b.payment_status <> 'paid' and cardinality(mkt.ap_bill_issues(b)) > 0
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
           'issues', count(*) filter (where b.payment_status <> 'paid' and cardinality(mkt.ap_bill_issues(b)) > 0),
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

-- Boleto de outra empresa: nem gravar, nem mudar, nem apagar (qualquer função, inclusive a ligação do comprovante).
create or replace function private.ap_bills_only_brand() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v mkt.brand_code := authz.only_brand();
begin
  if v is not null and ((tg_op <> 'INSERT' and old.company <> v::text) or (tg_op <> 'DELETE' and new.company <> v::text)) then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function private.ap_bills_only_brand() from public, anon, authenticated;
drop trigger if exists ap_bills_only_brand on mkt.ap_bills;
create trigger ap_bills_only_brand before insert or update or delete on mkt.ap_bills
  for each row execute function private.ap_bills_only_brand();

-- Arquivo do bucket: quem tem uma empresa só abre o boleto dela e o comprovante dela (enviado por ela ou ligado a
-- boleto dela). O arquivo que acabou de subir, ainda sem linha, também abre (a tela lê antes de salvar).
create or replace function mkt.ap_file_allowed(p_name text) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select authz.only_brand() is null
      or exists (select 1 from mkt.ap_bills b where b.file_path = p_name and b.company = authz.only_brand()::text)
      or exists (select 1 from mkt.ap_receipts r left join mkt.ap_bills b on b.id = r.bill_id
                  where r.file_path = p_name
                    and (r.created_by = auth.uid() or b.company = authz.only_brand()::text))
      or exists (select 1 from storage.objects o
                  where o.bucket_id = 'contas-a-pagar' and o.name = p_name and o.owner = auth.uid())
$$;
revoke all on function mkt.ap_file_allowed(text) from public, anon, mkt_worker, mkt_executor;
grant execute on function mkt.ap_file_allowed(text) to authenticated;
alter policy ap_files_read on storage.objects
  using (bucket_id = 'contas-a-pagar' and (select authz.can('view_payables')) and mkt.ap_file_allowed(name));

-- A tela lê a marca única para fixar o seletor de marca e o de empresa.
create or replace function api.my_only_brand() returns mkt.brand_code
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not authz.is_active_user() then
    raise sqlstate 'PT403' using message = 'AUTH-403';
  end if;
  return authz.only_brand();
end $$;
revoke all on function api.my_only_brand() from public, anon;
grant execute on function api.my_only_brand() to authenticated;
