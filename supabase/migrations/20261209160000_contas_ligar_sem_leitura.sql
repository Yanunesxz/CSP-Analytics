-- Migração · Contas a Pagar: ligar à mão o comprovante que a leitura não completou (pedido do dono em 09/12/2026:
-- "ta falando que comprovante sem data e sem valor nao tem como atrelar mais na print tem data e tem valor")
--
-- O que faz:
--   - api.ap_link_receipt: quando o dono escolhe o boleto e o comprovante ficou sem valor ou sem data (lido quando a
--     IA estava fora do ar), o valor vem do boleto e a data do dia em que o comprovante subiu (São Paulo), com uma
--     nota no comprovante. Só recusa (not_a_payment) se nem o boleto tiver valor.
--   - api.ap_delete_receipt: quem confere exclui um comprovante (cópia guardada); o boleto só volta a pendente se
--     ficar sem comprovante.
--   - Limpeza: dois comprovantes do mesmo tipo ligados ao mesmo boleto (o mesmo pagamento enviado duas vezes): fica
--     o mais antigo, o outro vai para mkt.ap_deleted_receipts.
-- Risco: baixo. Só a ligação feita pela pessoa muda, e o excluir guarda a cópia.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_link_receipt de 20261209150000_contas_agendamento_e_limpeza.sql;
--   drop function api.ap_delete_receipt(uuid);
--   alter table mkt.ap_deleted_receipts drop column deleted_by;
--   alter table mkt.ap_deleted_receipts alter column kept_code set not null;
-- Conferir (como o dono, no SQL Editor):
--   select code, amount_cents, paid_on, notes from mkt.ap_receipts where notes like '%Ligado à mão%';

create or replace function api.ap_link_receipt(p_receipt uuid, p_bill uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  b mkt.ap_bills;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into r from mkt.ap_receipts where id = p_receipt for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if r.bill_id is not null then
    if r.is_scheduled then
      update mkt.ap_bills set scheduled_at = null, scheduled_by = null
       where id = r.bill_id and payment_status <> 'paid';
    else
      update mkt.ap_bills set payment_status = 'pending', paid_on = null, paid_cents = null where id = r.bill_id;
    end if;
  end if;
  if p_bill is null then
    update mkt.ap_receipts set bill_id = null, link_status = 'unlinked', linked_by = auth.uid(), linked_at = now()
     where id = p_receipt;
    return jsonb_build_object('id', r.id, 'link_status', 'unlinked');
  end if;
  select * into b from mkt.ap_bills where id = p_bill for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status = 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'already_paid';
  end if;
  -- O dono escolheu o boleto: o que a leitura não achou (foto lida antes de a IA voltar, papel torto) vem do
  -- boleto (valor) e do dia em que o comprovante subiu (data), com nota no comprovante. Pedido do dono em 09/12.
  if r.amount_cents is null or (not r.is_scheduled and r.paid_on is null) then
    update mkt.ap_receipts
       set amount_cents = coalesce(amount_cents, b.amount_cents),
           paid_on = case when is_scheduled then paid_on
                          else coalesce(paid_on, (created_at at time zone 'America/Sao_Paulo')::date) end,
           notes = left(concat_ws(' ', notes, '[Ligado à mão: o que faltava veio do boleto e do dia do envio.]'), 500)
     where id = p_receipt
    returning * into r;
  end if;
  if not r.is_scheduled and r.amount_cents is null then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'not_a_payment';
  end if;
  update mkt.ap_receipts set bill_id = p_bill, link_status = 'confirmed', linked_by = auth.uid(), linked_at = now()
   where id = p_receipt;
  if r.is_scheduled then
    update mkt.ap_bills set scheduled_at = coalesce(scheduled_at, now()), scheduled_by = coalesce(scheduled_by, auth.uid())
     where id = p_bill;
  else
    update mkt.ap_bills
       set payment_status = 'paid', paid_on = r.paid_on, paid_cents = r.amount_cents,
           system_status = case when system_status = 'to_define' then 'to_post' else system_status end
     where id = p_bill;
  end if;
  return jsonb_build_object('id', r.id, 'link_status', 'confirmed', 'bill_code', b.code,
                            'scheduled', r.is_scheduled);
end $$;

-- Excluir comprovante (pedido do dono: "comprovante 0001 e 0002 tem o mesmo boleto e tem que juntar ou exlcuir um"):
-- por quem confere; o boleto só volta a pendente se ficar sem comprovante, com cópia em mkt.ap_deleted_receipts (o arquivo fica no
-- bucket).
alter table mkt.ap_deleted_receipts alter column kept_code drop not null;
alter table mkt.ap_deleted_receipts add column if not exists deleted_by uuid references mkt.profiles(id) on delete set null;

create or replace function api.ap_delete_receipt(p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into r from mkt.ap_receipts where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  -- Ligado: se era o único comprovante desse tipo no boleto, o boleto volta a pendente (ou deixa de ser agendado).
  if r.bill_id is not null and not exists (
    select 1 from mkt.ap_receipts x where x.bill_id = r.bill_id and x.id <> r.id and x.is_scheduled = r.is_scheduled
  ) then
    if r.is_scheduled then
      update mkt.ap_bills set scheduled_at = null, scheduled_by = null where id = r.bill_id and payment_status <> 'paid';
    else
      update mkt.ap_bills set payment_status = 'pending', paid_on = null, paid_cents = null where id = r.bill_id;
    end if;
  end if;
  insert into mkt.ap_deleted_receipts (receipt_id, code, snapshot, deleted_by)
  values (r.id, r.code, to_jsonb(r), auth.uid());
  delete from mkt.ap_receipts where id = p_id;
  return jsonb_build_object('id', r.id, 'code', r.code);
end $$;
revoke all on function api.ap_delete_receipt(uuid) from public, anon;
grant execute on function api.ap_delete_receipt(uuid) to authenticated;

-- Limpeza: dois comprovantes do mesmo tipo ligados ao mesmo boleto são o mesmo pagamento enviado duas vezes. Fica o
-- mais antigo; o outro vai para a cópia. O boleto não muda (segue com o que ficou).
with repetidos as (
  select r.id, r.code,
         first_value(r.code) over (partition by r.bill_id, r.is_scheduled order by r.created_at, r.id) as kept_code,
         row_number() over (partition by r.bill_id, r.is_scheduled order by r.created_at, r.id) as n
    from mkt.ap_receipts r
   where r.bill_id is not null
),
copia as (
  insert into mkt.ap_deleted_receipts (receipt_id, code, kept_code, snapshot)
  select x.id, x.code, x.kept_code, to_jsonb(r) from repetidos x join mkt.ap_receipts r on r.id = x.id where x.n > 1
  on conflict (receipt_id) do nothing
  returning receipt_id
)
delete from mkt.ap_receipts where id in (select receipt_id from copia);
