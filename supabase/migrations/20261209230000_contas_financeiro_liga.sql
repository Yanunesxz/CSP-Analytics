-- Migração · Contas a Pagar (decisão 0068): a Paola (Financeiro) liga comprovante a boleto (pedido do dono em
-- 09/12/2026: "Coloca botão de ligar pra Paola")
--
-- O que faz:
--   - Ação nova link_payables: ligar comprovante a boleto (api.ap_link_receipt) e anexar comprovante no boleto
--     (api.ap_attach_receipt). O dono, o sócio e o Financeiro têm. O resto do conferir (excluir comprovante, leitura
--     pela IA, reler todas) segue só com review_payables.
-- Risco: baixo. Só amplia quem liga; as regras da ligação não mudam.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_attach_receipt de 20261208180000_contas_foto_e_anexo.sql;
--   reaplicar api.ap_link_receipt de 20261209160000_contas_ligar_sem_leitura.sql;
--   delete from mkt.role_permissions where action = 'link_payables';
--   alter domain mkt.app_action drop constraint app_action_check;
--   alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
--     'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
--     'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings', 'name_sales_reps',
--     'view_payables', 'edit_payables', 'review_payables'));
-- Conferir (como o dono, no SQL Editor):
--   select role from mkt.role_permissions where action = 'link_payables' order by 1;

alter domain mkt.app_action drop constraint app_action_check;
alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
  'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
  'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings', 'name_sales_reps',
  'view_payables', 'edit_payables', 'review_payables', 'link_payables'));

insert into mkt.role_permissions (role, action)
select r, 'link_payables' from unnest(array['owner', 'partner', 'finance']) as r
on conflict (role, action) do nothing;

create or replace function api.ap_link_receipt(p_receipt uuid, p_bill uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  b mkt.ap_bills;
begin
  if not authz.can('link_payables') then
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

create or replace function api.ap_attach_receipt(p_bill uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_dup text;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
  v_link jsonb;
begin
  if not authz.can('link_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p_bill is null or not exists (select 1 from mkt.ap_bills b where b.id = p_bill) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  select x.code into v_dup from mkt.ap_receipts x where v_pix is not null and x.pix_id = v_pix;
  if v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  begin
    insert into mkt.ap_receipts (pix_id, paid_on, amount_cents, payee, digitable_line, is_scheduled, file_path,
                                 file_name, notes, created_by)
    values (v_pix, nullif(p->>'paid_on', '')::date, nullif(p->>'amount_cents', '')::bigint,
            nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), ''),
            nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), ''),
            coalesce((p->>'is_scheduled')::boolean, false), p->>'file_path',
            left(nullif(btrim(p->>'file_name'), ''), 200), nullif(btrim(p->>'notes'), ''), auth.uid())
    returning * into r;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  -- A mesma regra de dar baixa da ligação manual (já pago, agendamento, sem data ou valor): se recusar, nada fica.
  v_link := api.ap_link_receipt(r.id, p_bill);
  return jsonb_build_object('id', r.id, 'code', r.code, 'link_status', v_link->>'link_status',
                            'bill_code', v_link->>'bill_code');
end $$;
