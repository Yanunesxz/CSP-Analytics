-- Migração · Contas a Pagar (decisão 0072): o valor pago é sempre o líquido que saiu da conta (pedido do dono em
-- 09/12/2026: "a IA tem que pegar e colocar o valor liquido correto" e "deixar isso como sempre prioridade")
--
-- O que faz:
--   - Gatilho em mkt.ap_bills: quando a conta fica paga (ou o valor pago muda) com valor pago menor que o do
--     documento e sem desconto lançado, a diferença vira o desconto (abatimento), com a observação "Abatimento no
--     pagamento". Ex.: título 1.021,42, abatimento 167,10, pago 854,32.
--   - api.ap_update_receipt corrige também o comprovante já ligado: só valor, data, recebedor e linha (não liga de
--     novo); se a conta está paga, o valor pago e a data dela seguem o comprovante.
--   - api.ap_paid_receipts(p_month) lista os comprovantes ligados às contas pagas do mês, para a tela reler.
--   - api.ap_set_paid(p_id, p) muda o valor pago de uma conta paga ({"paid_cents": 85432}).
-- Risco: baixo. Só mexe em conta paga e em comprovante, com a mesma permissão de editar (edit_payables).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_set_paid(uuid, jsonb), api.ap_paid_receipts(text);
--   reaplicar api.ap_update_receipt de 20261208180000_contas_foto_e_anexo.sql;
--   drop trigger ap_bills_discount_from_paid on mkt.ap_bills;
--   drop function private.ap_bills_discount_from_paid();
-- Conferir (como o dono, no SQL Editor):
--   select code, amount_cents, discount_cents, paid_cents from mkt.ap_bills where payment_status = 'paid' order by code;

create or replace function private.ap_bills_discount_from_paid() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.payment_status = 'paid' and new.paid_cents is not null and new.amount_cents is not null
     and new.paid_cents < new.amount_cents and new.discount_cents = 0
     and (tg_op = 'INSERT' or old.paid_cents is distinct from new.paid_cents
          or old.payment_status is distinct from new.payment_status) then
    new.discount_cents := new.amount_cents - new.paid_cents;
    new.discount_note := coalesce(new.discount_note, 'Abatimento no pagamento');
  end if;
  return new;
end $$;

drop trigger if exists ap_bills_discount_from_paid on mkt.ap_bills;
create trigger ap_bills_discount_from_paid before insert or update on mkt.ap_bills
  for each row execute function private.ap_bills_discount_from_paid();

create or replace function api.ap_update_receipt(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_status mkt.ap_link_status;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into r from mkt.ap_receipts where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  if r.bill_id is not null and (authz.only_brand() is not null
     and not exists (select 1 from mkt.ap_bills b where b.id = r.bill_id and b.company = authz.only_brand()::text)) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  begin
    update mkt.ap_receipts
       set paid_on = case when p ? 'paid_on' then nullif(p->>'paid_on', '')::date else paid_on end,
           amount_cents = case when p ? 'amount_cents' then nullif(p->>'amount_cents', '')::bigint else amount_cents end,
           payee = case when p ? 'payee'
                        then nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), '')
                        else payee end,
           digitable_line = case when p ? 'digitable_line'
                                 then nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '')
                                 else digitable_line end,
           -- Já ligado: agendamento não muda por aqui (desligar e ligar de novo).
           is_scheduled = case when p ? 'is_scheduled' and r.bill_id is null
                               then coalesce((p->>'is_scheduled')::boolean, false) else is_scheduled end
     where id = p_id
    returning * into r;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  if r.bill_id is null then
    v_status := mkt.ap_auto_link(p_id);
  else
    -- Decisão 0072: o valor pago da conta é o líquido do comprovante.
    v_status := r.link_status;
    if not r.is_scheduled then
      update mkt.ap_bills
         set paid_cents = coalesce(r.amount_cents, paid_cents), paid_on = coalesce(r.paid_on, paid_on)
       where id = r.bill_id and payment_status = 'paid'
         and (paid_cents is distinct from coalesce(r.amount_cents, paid_cents)
              or paid_on is distinct from coalesce(r.paid_on, paid_on));
    end if;
  end if;
  return jsonb_build_object('id', p_id, 'code', r.code, 'link_status', v_status,
                            'bill_code', (select b.code from mkt.ap_bills b
                                            join mkt.ap_receipts x on x.bill_id = b.id where x.id = p_id));
end $$;

create or replace function api.ap_paid_receipts(p_month text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_month date;
  v_out jsonb;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if coalesce(p_month, '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  v_month := to_date(p_month || '-01', 'YYYY-MM-DD');
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'file_path', r.file_path,
                                               'file_name', r.file_name, 'amount_cents', r.amount_cents,
                                               'paid_on', r.paid_on, 'payee', r.payee, 'bill_code', b.code,
                                               'bill_paid_cents', b.paid_cents)
                            order by b.code), '[]')
    into v_out
    from mkt.ap_receipts r
    join mkt.ap_bills b on b.id = r.bill_id
   where b.payment_status = 'paid' and not r.is_scheduled
     and b.paid_on >= v_month and b.paid_on < (v_month + interval '1 month')::date
     and (authz.only_brand() is null or b.company = authz.only_brand()::text);
  return v_out;
end $$;

create or replace function api.ap_set_paid(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v bigint;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  begin
    v := nullif(p->>'paid_cents', '')::bigint;
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'paid';
  end;
  if v is null or v <= 0 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'paid';
  end if;
  select * into b from mkt.ap_bills where id = p_id for update;
  if not found or (authz.only_brand() is not null and b.company <> authz.only_brand()::text) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status <> 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'not_paid';
  end if;
  update mkt.ap_bills set paid_cents = v where id = p_id returning * into b;
  return jsonb_build_object('id', b.id, 'code', b.code, 'paid_cents', b.paid_cents,
                            'discount_cents', b.discount_cents, 'updated_at', b.updated_at);
end $$;

revoke all on function api.ap_paid_receipts(text) from public, anon;
grant execute on function api.ap_paid_receipts(text) to authenticated;
revoke all on function api.ap_set_paid(uuid, jsonb) from public, anon;
grant execute on function api.ap_set_paid(uuid, jsonb) to authenticated;
