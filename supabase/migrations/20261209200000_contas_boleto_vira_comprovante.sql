-- Migração · Contas a Pagar (decisão 0065): o comprovante lançado como boleto vira comprovante (pedido do dono em
-- 09/12/2026: "oq é pix vai pro pix oq é boleto vai pro boleto e oq é comprovante vai pro comprovante")
--
-- O que faz:
--   - api.ap_bill_to_receipt(id, p): numa transação, guarda o boleto em mkt.ap_deleted_bills, apaga e grava um
--     comprovante com o mesmo arquivo e o que a leitura achou (p: paid_on, amount_cents, payee, pix_id,
--     digitable_line, is_scheduled), que tenta ligar sozinho como qualquer comprovante. Para quem envia ou confere,
--     só em boleto não pago e sem comprovante ligado.
-- Risco: baixo. Função nova; usa as regras de apagar boleto e de ligar comprovante que já existem.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_bill_to_receipt(uuid, jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select code, snapshot->>'file_path' from mkt.ap_deleted_bills order by deleted_at desc limit 5;

create or replace function api.ap_bill_to_receipt(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  atual mkt.ap_bills;
  r mkt.ap_receipts;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  select * into atual from mkt.ap_bills where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if atual.payment_status = 'paid' or exists (select 1 from mkt.ap_receipts x where x.bill_id = p_id) then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'cannot_delete';
  end if;
  -- Pix lançado à mão sem foto não tem arquivo para virar comprovante.
  if atual.file_path is null then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  -- O mesmo Pix já lançado: não duplica (o boleto fica, a pessoa apaga se quiser).
  if v_pix is not null and exists (select 1 from mkt.ap_receipts x where x.pix_id = v_pix) then
    raise sqlstate 'PT409' using message = 'CAP-409',
      detail = (select x.code from mkt.ap_receipts x where x.pix_id = v_pix);
  end if;
  insert into mkt.ap_deleted_bills (bill_id, code, snapshot, deleted_by)
  values (atual.id, atual.code, to_jsonb(atual), auth.uid());
  delete from mkt.ap_bills where id = p_id;
  begin
    insert into mkt.ap_receipts (pix_id, paid_on, amount_cents, payee, digitable_line, is_scheduled, file_path,
                                 file_name, notes, created_by)
    values (v_pix, nullif(p->>'paid_on', '')::date,
            coalesce(nullif(p->>'amount_cents', '')::bigint, atual.amount_cents),
            coalesce(nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), ''), atual.beneficiary),
            nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), ''),
            coalesce((p->>'is_scheduled')::boolean, false), atual.file_path, atual.file_name,
            left('Lançado como boleto (' || atual.code || ') e era comprovante.', 500), atual.created_by)
    returning * into r;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  perform mkt.ap_auto_link(r.id);
  select * into r from mkt.ap_receipts where id = r.id;
  return jsonb_build_object('bill_code', atual.code, 'id', r.id, 'code', r.code, 'link_status', r.link_status,
                            'linked_bill_code', (select b.code from mkt.ap_bills b where b.id = r.bill_id));
end $$;

revoke all on function api.ap_bill_to_receipt(uuid, jsonb) from public, anon;
grant execute on function api.ap_bill_to_receipt(uuid, jsonb) to authenticated;
