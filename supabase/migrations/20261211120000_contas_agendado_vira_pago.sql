-- Migração · Contas a Pagar (decisão 0086): o agendado vira pago na data agendada (pedido do dono em 11/12/2026: "a
-- data do pagamento passou, então ele entra como pago, porque já estava agendado")
--
-- O que faz:
--   - private.ap_settle_scheduled(): toda conta em aberto com comprovante de agendamento ligado cuja data agendada
--     (a data do comprovante; sem ela, o vencimento) já chegou, no fuso de São Paulo, vira paga nessa data, com o
--     valor do comprovante (sem ele, o valor a pagar da conta). O comprovante deixa de ser só agendamento: passa a
--     valer como o pagamento, para que desligar ou excluir volte a conta a pendente, como nos outros.
--     Agendado para depois do vencimento entra pago com atraso (a tela compara a data paga com o vencimento).
--     Quem tem uma empresa só (only_brand) só dá baixa nas dela.
--   - api.ap_settle_scheduled(): quem vê o Contas a Pagar chama ao abrir a tela; devolve quantas viraram pagas.
-- Risco: baixo. Só mexe em conta agendada com comprovante ligado e data já passada; nada se apaga.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_settle_scheduled();
--   drop function private.ap_settle_scheduled();
-- Conferir (como o dono, no SQL Editor):
--   select b.code, b.due_on, b.paid_on, b.paid_cents from mkt.ap_bills b where b.scheduled_at is not null
--    and b.payment_status = 'paid' order by b.paid_on desc;

create or replace function private.ap_settle_scheduled() returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_brand text := authz.only_brand()::text;
  v_n integer := 0;
  x record;
begin
  for x in
    select b.id as bill_id, r.id as receipt_id,
           coalesce(r.paid_on, b.due_on) as dia,
           coalesce(r.amount_cents, b.amount_cents - coalesce(b.discount_cents, 0)) as valor
      from mkt.ap_bills b
      join lateral (select * from mkt.ap_receipts r
                     where r.bill_id = b.id and r.is_scheduled
                     order by r.paid_on nulls last, r.created_at limit 1) r on true
     where b.payment_status <> 'paid'
       and b.scheduled_at is not null
       and (v_brand is null or b.company::text = v_brand)
       and coalesce(r.paid_on, b.due_on) <= v_hoje
     for update of b
  loop
    if x.valor is null or x.valor <= 0 then
      continue;
    end if;
    update mkt.ap_receipts
       set is_scheduled = false, paid_on = x.dia, amount_cents = coalesce(amount_cents, x.valor)
     where id = x.receipt_id;
    update mkt.ap_bills
       set payment_status = 'paid', paid_on = x.dia, paid_cents = x.valor,
           system_status = case when system_status = 'to_define' then 'to_post' else system_status end
     where id = x.bill_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.ap_settle_scheduled() from public, anon, authenticated;

create or replace function api.ap_settle_scheduled() returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  return jsonb_build_object('settled', private.ap_settle_scheduled());
end $$;
revoke all on function api.ap_settle_scheduled() from public, anon;
grant execute on function api.ap_settle_scheduled() to authenticated;
