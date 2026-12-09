-- Migração · Contas a Pagar: comprovante de agendamento marca o boleto como agendado, e limpeza dos repetidos
-- (pedido do dono em 09/12/2026: "os que estao agendado nao esta funcionando confere por favor e ja muda o status e
-- tira os comprovantes repetidos")
--
-- O que faz:
--   - Comprovante de agendamento (is_scheduled) liga ao boleto como os outros, mas NÃO dá baixa: o boleto fica em
--     aberto com "Pagamento agendado" (scheduled_at). Antes ele parava em "A conferir" e não dava para ligar.
--     mkt.ap_auto_link liga o agendamento sozinho quando um único boleto tem a melhor nota (mesmo valor já basta,
--     pedido do dono: "se ja tem ctz ja coloca"); o pagamento segue só com certeza. A ligação à mão (api.ap_link_receipt, e por ela api.ap_attach_receipt) aceita o agendamento. Desligar tira o agendado.
--   - api.ap_add_receipt: o comprovante do pagamento de um boleto agendado tem a mesma linha do agendamento; a
--     linha e o Pix só contam como repetidos entre comprovantes do mesmo tipo (agendamento com agendamento,
--     pagamento com pagamento). O mesmo arquivo segue barrado sempre.
--   - Os agendamentos que já estão no banco sem boleto passam pela ligação de novo (o boleto certo vira agendado).
--   - Limpeza dos repetidos já enviados: apaga o comprovante sem boleto que repete outro (a mesma linha, ou o mesmo
--     nome de arquivo e valor, ou o mesmo dia, valor e recebedor), do mesmo tipo; fica o ligado ou o mais antigo.
--     Cada apagado vai inteiro para mkt.ap_deleted_receipts; o arquivo fica no bucket.
-- Risco: médio. Apaga linhas de mkt.ap_receipts (com cópia). Dois pagamentos iguais de verdade no mesmo dia, ambos
--   sem boleto, perdem um: ele volta pela cópia.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar mkt.ap_auto_link de 20261208120000_contas_a_pagar.sql;
--   reaplicar api.ap_link_receipt de 20261208120000_contas_a_pagar.sql;
--   reaplicar api.ap_add_receipt de 20261209130000_contas_repetido_e_agendado.sql;
--   Para devolver os apagados, antes de tirar a tabela da cópia, rodar como o dono:
--   insert into mkt.ap_receipts select (jsonb_populate_record(null::mkt.ap_receipts, snapshot)).* from mkt.ap_deleted_receipts;
--   drop table mkt.ap_deleted_receipts;
-- Conferir (como o dono, no SQL Editor):
--   select code, snapshot->>'payee', snapshot->>'amount_cents' from mkt.ap_deleted_receipts order by deleted_at;
--   select code, scheduled_at from mkt.ap_bills where scheduled_at is not null;

create or replace function mkt.ap_auto_link(p_receipt uuid) returns mkt.ap_link_status
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_top int;
  v_n int;
  v_bill uuid;
begin
  select * into r from mkt.ap_receipts where id = p_receipt for update;
  select max(c.score), count(*) filter (where c.score = (select max(score) from mkt.ap_open_candidates(p_receipt)))
    into v_top, v_n
    from mkt.ap_open_candidates(p_receipt) c;
  if v_top is null then
    update mkt.ap_receipts set link_status = 'unlinked', bill_id = null where id = p_receipt;
    return 'unlinked';
  end if;
  -- Pagamento: só com certeza (linha igual, ou valor e nome iguais, e um só). Agendamento não dá baixa e o dono
  -- pediu para não ligar à mão o que já está certo: basta um único boleto com a melhor nota.
  if r.amount_cents is null or v_n <> 1 or (not r.is_scheduled and (v_top < 2 or r.paid_on is null)) then
    update mkt.ap_receipts set link_status = 'to_review', bill_id = null where id = p_receipt;
    return 'to_review';
  end if;
  select c.bill_id into v_bill from mkt.ap_open_candidates(p_receipt) c where c.score = v_top;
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
  if not r.is_scheduled and (r.paid_on is null or r.amount_cents is null) then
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
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  begin
    v_agendado := coalesce((p->>'is_scheduled')::boolean, false);
  exception when invalid_text_representation then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  -- Repetido: o mesmo arquivo sempre; a mesma linha ou o mesmo Pix só entre comprovantes do mesmo tipo (o pagamento
  -- de um boleto agendado traz a linha do agendamento).
  select x.code into v_dup
    from mkt.ap_receipts x
   where (v_hash is not null and x.file_hash = v_hash)
      or (x.is_scheduled = v_agendado
          and ((v_pix is not null and x.pix_id = v_pix) or (v_linha is not null and x.digitable_line = v_linha)))
   order by x.created_at
   limit 1;
  if v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  begin
    insert into mkt.ap_receipts (pix_id, paid_on, amount_cents, payee, digitable_line, is_scheduled, file_path,
                                 file_name, notes, created_by, file_hash)
    values (v_pix, nullif(p->>'paid_on', '')::date, nullif(p->>'amount_cents', '')::bigint,
            nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), ''),
            v_linha, v_agendado, p->>'file_path',
            left(nullif(btrim(p->>'file_name'), ''), 200), nullif(btrim(p->>'notes'), ''), auth.uid(), v_hash)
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

-- ---------- Limpeza dos repetidos já enviados ----------

create table if not exists mkt.ap_deleted_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null unique,
  code text not null,
  kept_code text not null,
  snapshot jsonb not null,
  deleted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.ap_deleted_receipts enable row level security;
revoke all on mkt.ap_deleted_receipts from public, anon, authenticated;

with chaves as (
  select r.id, r.code, r.bill_id, r.created_at,
         array_remove(array[
           case when r.digitable_line is not null then 'l:' || r.is_scheduled || ':' || r.digitable_line end,
           case when r.file_name is not null and r.amount_cents is not null
                then 'f:' || r.is_scheduled || ':' || lower(r.file_name) || ':' || r.amount_cents end,
           case when r.paid_on is not null and r.amount_cents is not null and mkt.ap_name_key(r.payee) is not null
                then 'v:' || r.is_scheduled || ':' || r.paid_on || ':' || r.amount_cents || ':'
                     || mkt.ap_name_key(r.payee) end
         ], null) as k
    from mkt.ap_receipts r
),
repetidos as (
  select distinct on (a.id) a.id, a.code, o.code as kept_code
    from chaves a
    join chaves o on o.id <> a.id and o.k && a.k
   where a.bill_id is null
     and (o.bill_id is not null or o.created_at < a.created_at or (o.created_at = a.created_at and o.id < a.id))
   order by a.id, (o.bill_id is null), o.created_at
),
copia as (
  insert into mkt.ap_deleted_receipts (receipt_id, code, kept_code, snapshot)
  select x.id, x.code, x.kept_code, to_jsonb(r) from repetidos x join mkt.ap_receipts r on r.id = x.id
  on conflict (receipt_id) do nothing
  returning receipt_id
)
delete from mkt.ap_receipts where id in (select receipt_id from copia);

-- Os agendamentos que ficaram parados sem boleto passam pela ligação de novo.
do $$
declare
  v uuid;
begin
  for v in select id from mkt.ap_receipts where is_scheduled and bill_id is null order by created_at loop
    perform mkt.ap_auto_link(v);
  end loop;
end $$;
