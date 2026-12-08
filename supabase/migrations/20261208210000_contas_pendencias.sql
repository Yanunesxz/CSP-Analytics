-- Migração · Contas a Pagar: boletos com pendência (pedido do dono em 08/12/2026: "crie aba boletos com pendencias e
-- tbm coloque para opção de mandar msm com pendencia")
--
-- O que faz:
--   - mkt.ap_bill_issues(b): o que falta ou está em dúvida num boleto, calculado na hora (nada gravado à parte, então
--     some sozinho quando alguém completa): beneficiary, amount, due_on (sem beneficiário, valor ou vencimento),
--     line (sem linha digitável nem código de barras) e similar (outro boleto com o mesmo valor, o mesmo vencimento e
--     o mesmo beneficiário, pela mesma regra de api.ap_check_duplicate).
--   - api.ap_list ganha a aba 'issues' (em aberto com alguma pendência), o campo issues em cada boleto e a contagem
--     counts.issues. A tela passa a deixar salvar mesmo com pendência, e o boleto aparece destacado em Pendentes.
--   - Excluir boleto (pedido do dono: "deixe opçao de exluir boleto tbm"): api.ap_delete_bill(id, updated_at), para quem
--     envia ou confere (edit_payables), só em boleto não pago e sem comprovante ligado, com a trava otimista. Antes de
--     apagar, guarda a linha inteira em mkt.ap_deleted_bills (quem, quando e o boleto em jsonb); o arquivo fica no
--     bucket.
-- Risco: baixo. Uma função nova de leitura e a lista ganha uma aba e um campo; nada muda nas tabelas.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_list de 20261208120000_contas_a_pagar.sql;
--   drop function api.ap_delete_bill(uuid, timestamptz);
--   drop table mkt.ap_deleted_bills;
--   drop function mkt.ap_bill_issues(mkt.ap_bills);
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_list('{"tab": "issues"}');

create or replace function mkt.ap_bill_issues(b mkt.ap_bills) returns text[]
language sql stable set search_path = pg_catalog, pg_temp as $$
  select array_remove(array[
    case when b.beneficiary is null then 'beneficiary' end,
    case when b.amount_cents is null then 'amount' end,
    case when b.due_on is null then 'due_on' end,
    case when b.digitable_line is null and b.barcode is null then 'line' end,
    case when b.amount_cents is not null and b.due_on is not null and exists (
      select 1 from mkt.ap_bills o
       where o.id <> b.id and o.amount_cents = b.amount_cents and o.due_on = b.due_on
         and (o.barcode is distinct from b.barcode or b.barcode is null)
         and ((b.beneficiary_doc is not null and o.beneficiary_doc = b.beneficiary_doc)
              or (mkt.ap_name_key(b.beneficiary) is not null
                  and mkt.ap_name_key(o.beneficiary) = mkt.ap_name_key(b.beneficiary)
                  and (b.beneficiary_doc is null or o.beneficiary_doc is null))
              or (b.beneficiary_doc is null and mkt.ap_name_key(b.beneficiary) is null))) then 'similar' end
  ], null)
$$;

revoke all on function mkt.ap_bill_issues(mkt.ap_bills) from public, anon, authenticated, mkt_worker, mkt_executor;

create or replace function api.ap_list(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tab text := coalesce(p_filters->>'tab', 'pending');
  v_company text := nullif(p_filters->>'company', '');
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
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ordem1, x.ordem2, x.code), '[]') into v_bills
    from (
      select b.id, b.code, b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description,
             to_char(b.competence_on, 'YYYY-MM') as competence, b.due_on, b.amount_cents, b.digitable_line,
             b.file_path, b.file_name, b.payment_status, b.paid_on, b.paid_cents, b.system_status, b.notes,
             b.updated_at, (b.due_on < mkt.today() and b.payment_status <> 'paid') as is_overdue,
             to_jsonb(mkt.ap_bill_issues(b)) as issues,
             (select r.code from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1) as receipt_code,
             (select r.file_path from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1)
               as receipt_file_path,
             case when v_tab = 'paid' then -extract(epoch from b.paid_on) else extract(epoch from coalesce(b.due_on, date '9999-12-31')) end as ordem1,
             b.created_at as ordem2
        from mkt.ap_bills b
       where (v_company is null or b.company = v_company)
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
       where v_tab in ('receipts', 'all') and r.link_status in ('unlinked', 'to_review')
       limit 500
    ) y;

  select jsonb_build_object(
           'pending', count(*) filter (where b.payment_status = 'pending'),
           'issues', count(*) filter (where b.payment_status <> 'paid' and cardinality(mkt.ap_bill_issues(b)) > 0),
           'overdue', count(*) filter (where b.payment_status <> 'paid' and b.due_on < mkt.today()),
           'informed_no_receipt', count(*) filter (where b.payment_status = 'informed_no_receipt'),
           'to_post', count(*) filter (where b.payment_status = 'paid' and b.system_status in ('to_define', 'to_post')),
           'receipts_to_review', (select count(*) from mkt.ap_receipts r where r.link_status in ('unlinked', 'to_review')))
    into v_counts
    from mkt.ap_bills b
   where v_company is null or b.company = v_company;

  return jsonb_build_object('has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
                            'month', to_char(v_month, 'YYYY-MM'), 'bills', v_bills, 'receipts', v_receipts,
                            'counts', v_counts);
end $$;

create table if not exists mkt.ap_deleted_bills (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null,
  code text not null,
  snapshot jsonb not null,
  deleted_by uuid references mkt.profiles(id) on delete set null,
  deleted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.ap_deleted_bills enable row level security;
revoke all on mkt.ap_deleted_bills from public, anon, authenticated;

create or replace function api.ap_delete_bill(p_id uuid, p_updated_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  atual mkt.ap_bills;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into atual from mkt.ap_bills where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if p_updated_at is null or atual.updated_at <> p_updated_at then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'stale';
  end if;
  -- Pago ou com comprovante ligado não se apaga: é histórico de caixa.
  if atual.payment_status = 'paid' or exists (select 1 from mkt.ap_receipts r where r.bill_id = p_id) then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'cannot_delete';
  end if;
  insert into mkt.ap_deleted_bills (bill_id, code, snapshot, deleted_by)
  values (atual.id, atual.code, to_jsonb(atual), auth.uid());
  delete from mkt.ap_bills where id = p_id;
  return jsonb_build_object('code', atual.code);
end $$;

revoke all on function api.ap_delete_bill(uuid, timestamptz) from public, anon;
grant execute on function api.ap_delete_bill(uuid, timestamptz) to authenticated;
