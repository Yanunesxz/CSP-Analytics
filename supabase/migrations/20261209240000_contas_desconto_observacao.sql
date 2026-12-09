-- Migração · Contas a Pagar (decisão 0069): "Adicionar desconto" direto na linha da conta, com observação se quiser
-- (pedido do dono em 09/12/2026: "e nos boletos que a gente tem ter a opção de tipo 'adicionar desconto'" e "e colocar
-- observação se quiser")
--
-- O que faz:
--   - mkt.ap_bills.discount_note (texto curto, opcional): o motivo do desconto.
--   - api.ap_set_discount(id, p) passa a aceitar p.discount_note; desconto 0 apaga a observação.
--   - api.ap_list devolve discount_note.
-- Risco: baixo. Coluna nova opcional; a função continua aceitando o pedido antigo, só com o desconto.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_list de 20261209220000_contas_desconto.sql;
--   reaplicar api.ap_set_discount de 20261209220000_contas_desconto.sql;
--   alter table mkt.ap_bills drop constraint ap_bills_discount_note_check;
--   alter table mkt.ap_bills drop column discount_note;
-- Conferir (como o dono, no SQL Editor):
--   select code, discount_cents, discount_note from mkt.ap_bills where discount_cents > 0 order by updated_at desc;

alter table mkt.ap_bills add column if not exists discount_note text;
alter table mkt.ap_bills drop constraint if exists ap_bills_discount_note_check;
alter table mkt.ap_bills add constraint ap_bills_discount_note_check
  check (discount_note is null or char_length(discount_note) <= 500);

create or replace function api.ap_set_discount(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v bigint;
  v_note text;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  begin
    v := coalesce(nullif(p->>'discount_cents', '')::bigint, 0);
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'discount';
  end;
  v_note := nullif(btrim(p->>'discount_note'), '');
  if v_note is not null and char_length(v_note) > 500 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'discount_note';
  end if;
  select * into b from mkt.ap_bills where id = p_id for update;
  if not found or (authz.only_brand() is not null and b.company <> authz.only_brand()::text) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  begin
    update mkt.ap_bills
       set discount_cents = v,
           -- Sem desconto, sem observação. Pedido sem a chave mantém a observação que já estava.
           discount_note = case when v = 0 then null when p ? 'discount_note' then v_note else discount_note end
     where id = p_id
     returning * into b;
  exception
    when check_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'discount';
  end;
  return jsonb_build_object('id', b.id, 'code', b.code, 'discount_cents', b.discount_cents,
                            'discount_note', b.discount_note, 'updated_at', b.updated_at);
end $$;

revoke all on function api.ap_set_discount(uuid, jsonb) from public, anon;
grant execute on function api.ap_set_discount(uuid, jsonb) to authenticated;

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
             b.payment_method, b.pix_code, b.discount_cents, b.discount_note,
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

