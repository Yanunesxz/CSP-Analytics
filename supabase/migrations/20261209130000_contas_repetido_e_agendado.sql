-- Migração · Contas a Pagar: comprovante repetido não entra (pedido do dono em 09/12/2026: "quando algum comprovante
-- for enviado mais de uma vez nao deixar compovante repetido")
--
-- O que faz:
--   - mkt.ap_receipts ganha file_hash (SHA-256 do arquivo, calculado no navegador antes de subir), único.
--   - api.ap_add_receipt recusa com CAP-409 (detalhe = código do comprovante que já existe) o mesmo arquivo, o mesmo
--     id do Pix ou a mesma linha digitável. Antes só o id do Pix. A foto do mesmo papel tirada de novo dá outro
--     arquivo: essa cai na conferência como antes (mesmo valor, dia e recebedor pode ser outra conta igual).
--   - Pagamento agendado (pedido do dono: "quando ja for agendado deixa la assim pagamento ja agendado e da o filtro"):
--     mkt.ap_bills ganha scheduled_at e scheduled_by; api.ap_mark_scheduled(boleto, sim/não) marca ou desmarca, para
--     quem envia ou confere, só em boleto não pago. api.ap_list devolve scheduled_at, filtra por scheduled = yes|no e
--     conta counts.scheduled. O boleto segue em aberto até o comprovante.
-- Risco: baixo. Coluna nova opcional (os antigos ficam sem hash) e a função de enviar comprovante mais rígida.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_add_receipt de 20261208120000_contas_a_pagar.sql;
--   alter table mkt.ap_receipts drop column file_hash;
--   reaplicar api.ap_list de 20261208210000_contas_pendencias.sql;
--   drop function api.ap_mark_scheduled(uuid, boolean);
--   alter table mkt.ap_bills drop column scheduled_at, drop column scheduled_by;
-- Conferir (como o dono, no SQL Editor):
--   select code, file_hash is not null as tem_hash from mkt.ap_receipts order by created_at desc limit 5;

alter table mkt.ap_receipts add column if not exists file_hash text unique
  check (file_hash is null or file_hash ~ '^[0-9a-f]{64}$');

create or replace function api.ap_add_receipt(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_dup text;
  v_status mkt.ap_link_status;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
  v_hash text := nullif(lower(coalesce(p->>'file_hash', '')), '');
  v_linha text := nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '');
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  -- O mesmo comprovante enviado de novo (pedido do dono em 09/12): o mesmo arquivo (hash), o mesmo id do Pix ou a
  -- mesma linha digitável. Mesmo valor, dia e recebedor não bloqueia: duas contas iguais pagas no mesmo dia existem.
  select x.code into v_dup
    from mkt.ap_receipts x
   where (v_hash is not null and x.file_hash = v_hash)
      or (v_pix is not null and x.pix_id = v_pix)
      or (v_linha is not null and x.digitable_line = v_linha)
   order by x.created_at
   limit 1;
  if v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  begin
    insert into mkt.ap_receipts (pix_id, paid_on, amount_cents, payee, digitable_line, is_scheduled, file_path,
                                 file_name, notes, created_by, file_hash)
    values (v_pix, nullif(p->>'paid_on', '')::date, nullif(p->>'amount_cents', '')::bigint,
            nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), ''),
            nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), ''),
            coalesce((p->>'is_scheduled')::boolean, false), p->>'file_path',
            left(nullif(btrim(p->>'file_name'), ''), 200), nullif(btrim(p->>'notes'), ''), auth.uid(), v_hash)
    returning * into r;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  v_status := mkt.ap_auto_link(r.id);
  select * into r from mkt.ap_receipts where id = r.id;
  return jsonb_build_object('id', r.id, 'code', r.code, 'link_status', r.link_status,
                            'bill_code', (select b.code from mkt.ap_bills b where b.id = r.bill_id));
end $$;

alter table mkt.ap_bills add column if not exists scheduled_at timestamptz;
alter table mkt.ap_bills add column if not exists scheduled_by uuid references mkt.profiles(id) on delete set null;

create or replace function api.ap_mark_scheduled(p_bill uuid, p_scheduled boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into b from mkt.ap_bills where id = p_bill for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status = 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'already_paid';
  end if;
  update mkt.ap_bills
     set scheduled_at = case when coalesce(p_scheduled, false) then coalesce(b.scheduled_at, now()) end,
         scheduled_by = case when coalesce(p_scheduled, false) then coalesce(b.scheduled_by, auth.uid()) end
   where id = p_bill
  returning * into b;
  return jsonb_build_object('id', b.id, 'code', b.code, 'scheduled_at', b.scheduled_at, 'updated_at', b.updated_at);
end $$;

revoke all on function api.ap_mark_scheduled(uuid, boolean) from public, anon;
grant execute on function api.ap_mark_scheduled(uuid, boolean) to authenticated;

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
       where v_tab in ('receipts', 'all') and r.link_status in ('unlinked', 'to_review')
       limit 500
    ) y;

  select jsonb_build_object(
           'pending', count(*) filter (where b.payment_status = 'pending'),
           'scheduled', count(*) filter (where b.payment_status <> 'paid' and b.scheduled_at is not null),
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
