-- Migração · Contas a Pagar (decisão 0083): pagar conta com cheque (pedido do dono em 10/12/2026: "lança função pro
-- cheque, porque não tem comprovante, né")
--
-- O que faz:
--   - mkt.ap_receipts ganha payment_kind ('document' | 'cheque'), check_number e check_bank. O cheque não tem
--     comprovante digital: file_path passa a poder ficar vazio só no cheque (a foto do cheque é opcional).
--   - api.ap_pay_by_check(p_bill, p) grava o cheque como comprovante já ligado à conta e dá baixa: número do cheque
--     (obrigatório), banco, valor (padrão: o valor a pagar da conta), "bom para" (a data em que o cheque cai, que vira a
--     data paga), a categoria da conta, a observação e a foto, se houver (a IA lê a foto na tela e preenche). Quem liga comprovante pode (dono, sócio e financeiro: link_payables).
--   - api.ap_bill_receipts devolve também o tipo, o número e o banco do cheque, para o "Editar" mostrar. Excluir o
--     cheque (api.ap_delete_receipt, que já existe) volta a conta a pendente.
-- Risco: baixo. Coluna nova com padrão; a regra do arquivo só afrouxa para o cheque.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   delete from mkt.ap_receipts where payment_kind = 'cheque';
--   drop function api.ap_pay_by_check(uuid, jsonb);
--   reaplicar api.ap_bill_receipts de 20261210120000_contas_comprovantes_da_conta.sql;
--   alter table mkt.ap_receipts drop constraint ap_receipts_file_or_cheque;
--   alter table mkt.ap_receipts alter column file_path set not null;
--   alter table mkt.ap_receipts drop column payment_kind, drop column check_number, drop column check_bank;
-- Conferir (como o dono, no SQL Editor):
--   select code, payment_kind, check_number, paid_on, amount_cents from mkt.ap_receipts where payment_kind = 'cheque';

alter table mkt.ap_receipts
  add column if not exists payment_kind text not null default 'document'
    check (payment_kind in ('document', 'cheque')),
  add column if not exists check_number text check (check_number is null or length(check_number) between 1 and 30),
  add column if not exists check_bank text check (check_bank is null or length(check_bank) between 1 and 80);
alter table mkt.ap_receipts alter column file_path drop not null;
alter table mkt.ap_receipts drop constraint if exists ap_receipts_file_or_cheque;
alter table mkt.ap_receipts add constraint ap_receipts_file_or_cheque
  check (file_path is not null or (payment_kind = 'cheque' and check_number is not null));

create or replace function api.ap_pay_by_check(p_bill uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  r mkt.ap_receipts;
  v_numero text := nullif(btrim(coalesce(p->>'check_number', '')), '');
  v_banco text := nullif(btrim(regexp_replace(coalesce(p->>'check_bank', ''), '\s+', ' ', 'g')), '');
  v_valor bigint;
  v_dia date;
begin
  if not authz.can('link_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or v_numero is null then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'check_number';
  end if;
  select * into b from mkt.ap_bills where id = p_bill for update;
  if not found or (authz.only_brand() is not null and b.company <> authz.only_brand()::text) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status = 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'already_paid';
  end if;
  begin
    v_valor := coalesce(nullif(p->>'amount_cents', '')::bigint,
                        b.amount_cents - coalesce(b.discount_cents, 0));
    v_dia := coalesce(nullif(p->>'good_for', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
    perform nullif(p->>'category', '')::mkt.ap_category;
  exception
    when check_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation
         or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  if v_valor is null or v_valor <= 0 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'amount';
  end if;
  begin
    insert into mkt.ap_receipts (bill_id, link_status, paid_on, amount_cents, payee, is_scheduled, file_path,
                                 file_name, notes, payment_kind, check_number, check_bank, created_by, linked_by,
                                 linked_at)
    values (p_bill, 'confirmed', v_dia, v_valor, left(b.beneficiary, 120), false,
            nullif(p->>'file_path', ''), left(nullif(p->>'file_name', ''), 200),
            left(concat_ws(' · ', 'Cheque nº ' || v_numero, v_banco, nullif(btrim(coalesce(p->>'notes', '')), '')), 500),
            'cheque', left(v_numero, 30), left(v_banco, 80), auth.uid(), auth.uid(), now())
    returning * into r;
  exception
    when check_violation or not_null_violation or unique_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  update mkt.ap_bills
     set payment_status = 'paid', paid_on = v_dia, paid_cents = v_valor,
         category = coalesce(nullif(p->>'category', '')::mkt.ap_category, category),
         system_status = case when system_status = 'to_define' then 'to_post' else system_status end
   where id = p_bill;
  return jsonb_build_object('id', r.id, 'code', r.code, 'bill_code', b.code, 'paid_on', v_dia,
                            'amount_cents', v_valor);
end $$;

revoke all on function api.ap_pay_by_check(uuid, jsonb) from public, anon;
grant execute on function api.ap_pay_by_check(uuid, jsonb) to authenticated;

create or replace function api.ap_bill_receipts(p_bill uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_out jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if not exists (select 1 from mkt.ap_bills b where b.id = p_bill
                  and (authz.only_brand() is null or b.company = authz.only_brand()::text)) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'is_scheduled', r.is_scheduled,
                                               'amount_cents', r.amount_cents, 'paid_on', r.paid_on,
                                               'file_path', r.file_path, 'file_name', r.file_name,
                                               'payment_kind', r.payment_kind, 'check_number', r.check_number,
                                               'check_bank', r.check_bank, 'created_at', r.created_at)
                            order by r.created_at), '[]')
    into v_out
    from mkt.ap_receipts r
   where r.bill_id = p_bill;
  return v_out;
end $$;
