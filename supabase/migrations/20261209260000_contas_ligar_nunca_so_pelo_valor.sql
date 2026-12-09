-- Migração · Contas a Pagar (decisão 0071): nunca ligar comprovante a boleto só pelo valor (pedido do dono em
-- 09/12/2026: "nao pode ligar so pelo valor" e "primeiro o codigo de pagamento / depois valor / depois nome")
--
-- O que faz:
--   - mkt.ap_auto_link: o agendamento também só liga sozinho com nota 2 ou mais (linha igual, ou valor e nome
--     iguais), como o pagamento já fazia. Antes, um agendamento ligava com um único boleto do mesmo valor.
--   - O resto continua: um só boleto com a melhor nota, sócio de uma empresa só vê só a dele.
-- Risco: baixo. Liga menos sozinho; o que não liga fica em "A conferir".
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar mkt.ap_auto_link de 20261209170000_socio_so_plumene.sql;
-- Conferir (como o dono, no SQL Editor):
--   select link_status, count(*) from mkt.ap_receipts where is_scheduled group by 1;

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
  -- Pagamento e agendamento: só com certeza (linha igual, ou valor e nome iguais, e um só). Só o valor nunca liga
  -- (decisão 0071).
  if r.amount_cents is null or v_n <> 1 or v_top < 2 or (not r.is_scheduled and r.paid_on is null) then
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
