-- Migração · Contas a Pagar (decisão 0086, ajuste de 11/12/2026): a data agendada certa e a baixa de hora em hora
--
-- O que faz:
--   - private.ap_settle_scheduled() passa a usar a data agendada MAIS NOVA entre os comprovantes de agendamento
--     ligados à conta, e nunca uma data antes do vencimento: comprovante lido com a data da operação (ex.: 30/11
--     numa conta que vence em 28/12) não dá baixa antes da hora. Agendado para depois do vencimento entra pago nessa
--     data (com atraso). Vários comprovantes ligados à mesma conta dão UMA baixa só.
--   - Agenda a baixa de hora em hora no pg_cron (onde ele existe), para não depender de alguém abrir a tela.
-- Risco: baixo. Só conta agendada com comprovante ligado e data já chegada; nada se apaga.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   select cron.unschedule('contas-agendado-vira-pago');
--   reaplicar private.ap_settle_scheduled de 20261211120000_contas_agendado_vira_pago.sql;
-- Conferir (como o dono, no SQL Editor):
--   select jobname, schedule from cron.job where jobname = 'contas-agendado-vira-pago';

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
           greatest(coalesce(r.paid_on, b.due_on), coalesce(b.due_on, r.paid_on)) as dia,
           coalesce(r.amount_cents, b.amount_cents - coalesce(b.discount_cents, 0)) as valor
      from mkt.ap_bills b
      join lateral (select * from mkt.ap_receipts r
                     where r.bill_id = b.id and r.is_scheduled
                     order by r.paid_on desc nulls last, r.created_at desc limit 1) r on true
     where b.payment_status <> 'paid'
       and b.scheduled_at is not null
       and (v_brand is null or b.company::text = v_brand)
       and greatest(coalesce(r.paid_on, b.due_on), coalesce(b.due_on, r.paid_on)) <= v_hoje
     for update of b
  loop
    if x.valor is null or x.valor <= 0 or x.dia is null then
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

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'cron' and p.proname = 'schedule') then
    perform cron.schedule('contas-agendado-vira-pago', '5 * * * *', 'select private.ap_settle_scheduled()');
  end if;
end $$;
