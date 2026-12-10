-- Migração · Contas a Pagar (decisão 0077): comprovante repetido analisado por inteiro e "Enviar mesmo assim" (pedido
-- do dono em 10/12/2026: "quero colocar pra se eu quiser mandar mesmo comprovante"; "analisar a data, o valor";
-- "mesmo valor mas data diferente use a regra de análise; na dúvida me fale")
--
-- O que faz:
--   - api.ap_add_receipt: o mesmo arquivo segue repetido; o mesmo código (linha ou Pix) só é repetido quando a data
--     e o valor também batem (ou faltam). Mesmo código com data ou valor diferente volta CAP-409 'doubt:<código>',
--     para a tela perguntar. Com allow_duplicate = true, entra mesmo assim e ganha a nota
--     "Enviado mesmo repetido de <código>" (sem o hash do arquivo e o Pix, que são únicos na tabela).
-- Risco: baixo. Só a função; nenhuma tabela muda.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_add_receipt de 20261209150000_contas_agendamento_e_limpeza.sql;
-- Conferir (como o dono, no SQL Editor):
--   select code, notes from mkt.ap_receipts where notes like 'Enviado mesmo repetido%' order by created_at desc;

create or replace function api.ap_add_receipt(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_dup text;
  v_status mkt.ap_link_status;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
  v_hash text := nullif(lower(coalesce(p->>'file_hash', '')), '');
  v_linha text := nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '');
  v_agendado boolean;
  v_mesmo_assim boolean;
  v_duvida text;
  v_valor bigint;
  v_dia date;
  v_nota text := nullif(btrim(p->>'notes'), '');
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  begin
    v_agendado := coalesce((p->>'is_scheduled')::boolean, false);
    v_mesmo_assim := coalesce((p->>'allow_duplicate')::boolean, false);
    v_valor := nullif(p->>'amount_cents', '')::bigint;
    v_dia := nullif(p->>'paid_on', '')::date;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                 or numeric_value_out_of_range then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  -- Repetido (decisão 0077): o mesmo arquivo sempre; o mesmo código (linha ou Pix, só entre comprovantes do mesmo
  -- tipo) quando a data e o valor também batem ou um dos dois não tem. O mesmo código com outra data ou outro valor é
  -- dúvida: volta 'doubt:<código>' para quem enviou decidir. Com allow_duplicate, entra e fica a nota.
  select x.code into v_dup
    from mkt.ap_receipts x
   where (v_hash is not null and x.file_hash = v_hash)
      or (x.is_scheduled = v_agendado
          and ((v_pix is not null and x.pix_id = v_pix) or (v_linha is not null and x.digitable_line = v_linha))
          and (v_valor is null or x.amount_cents is null or x.amount_cents = v_valor)
          and (v_dia is null or x.paid_on is null or x.paid_on = v_dia))
   order by x.created_at
   limit 1;
  if v_dup is null then
    select x.code into v_duvida
      from mkt.ap_receipts x
     where x.is_scheduled = v_agendado
       and ((v_pix is not null and x.pix_id = v_pix) or (v_linha is not null and x.digitable_line = v_linha))
     order by x.created_at
     limit 1;
  end if;
  if not v_mesmo_assim and v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  if not v_mesmo_assim and v_duvida is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'doubt:' || v_duvida;
  end if;
  if v_mesmo_assim and coalesce(v_dup, v_duvida) is not null then
    v_nota := concat_ws(' · ', v_nota, 'Enviado mesmo repetido de ' || coalesce(v_dup, v_duvida));
  end if;
  -- O arquivo e o Pix são únicos na tabela: o enviado mesmo assim fica sem eles quando já são de outro.
  if v_mesmo_assim then
    if exists (select 1 from mkt.ap_receipts x where x.file_hash = v_hash) then v_hash := null; end if;
    if exists (select 1 from mkt.ap_receipts x where x.pix_id = v_pix) then v_pix := null; end if;
  end if;
  begin
    insert into mkt.ap_receipts (pix_id, paid_on, amount_cents, payee, digitable_line, is_scheduled, file_path,
                                 file_name, notes, created_by, file_hash)
    values (v_pix, v_dia, v_valor,
            nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), ''),
            v_linha, v_agendado, p->>'file_path',
            left(nullif(btrim(p->>'file_name'), ''), 200), v_nota, auth.uid(), v_hash)
    returning * into r;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  v_status := mkt.ap_auto_link(r.id);
  select * into r from mkt.ap_receipts where id = r.id;
  return jsonb_build_object('id', r.id, 'code', r.code, 'link_status', r.link_status,
                            'bill_code', (select b.code from mkt.ap_bills b where b.id = r.bill_id),
                            'scheduled', r.is_scheduled);
end $$;
