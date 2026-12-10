-- Migração · Contas a Pagar (decisão 0074): ver e excluir o comprovante já ligado a uma conta (pedido do dono em
-- 10/12/2026: "lance o excluir comprovante")
--
-- O que faz:
--   - api.ap_bill_receipts(p_bill) lista os comprovantes ligados à conta (código, tipo, valor, data e arquivo), para o
--     "Editar" mostrar e excluir com api.ap_delete_receipt (que já existe: guarda a cópia e, se era o único, a conta
--     volta a pendente ou deixa de ser agendada).
-- Risco: baixo. Só leitura; excluir continua só para quem confere (dono e sócio).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_bill_receipts(uuid);
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_bill_receipts((select id from mkt.ap_bills where payment_status = 'paid' limit 1));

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
                                               'created_at', r.created_at)
                            order by r.created_at), '[]')
    into v_out
    from mkt.ap_receipts r
   where r.bill_id = p_bill;
  return v_out;
end $$;

revoke all on function api.ap_bill_receipts(uuid) from public, anon;
grant execute on function api.ap_bill_receipts(uuid) to authenticated;
