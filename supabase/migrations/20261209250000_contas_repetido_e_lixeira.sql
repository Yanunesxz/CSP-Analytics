-- Migração · Contas a Pagar (decisão 0070): lançar o boleto repetido mesmo assim e a Lixeira (pedido do dono em
-- 09/12/2026: "e quando eu quiser lançar já tiver e eu quiser lançar mesmo assim tem que poder e coloca ngc da
-- lixeira")
--
-- O que faz:
--   - mkt.ap_bills.barcode deixa de ser único (vira índice comum): o mesmo boleto pode entrar duas vezes quando a
--     pessoa confirma. api.ap_create_bill aceita p.allow_duplicate = true; sem isso, recusa como antes (CAP-409). O
--     repetido lançado ganha "Lançado mesmo repetido de CAP-XXXX" na observação.
--   - mkt.ap_bill_issues: o mesmo código de barras também conta como "parecido" (aba Com pendência).
--   - Lixeira: api.ap_trash() lista o que foi excluído nos últimos 90 dias (boletos de mkt.ap_deleted_bills e
--     comprovantes de mkt.ap_deleted_receipts) e api.ap_restore(p_kind, p_id) devolve: o boleto volta como estava; o
--     comprovante volta sem boleto ligado, para ligar de novo. Só quem confere (dono e sócio).
-- Risco: médio-baixo. Tira uma trava de unicidade, mas a tela só manda allow_duplicate depois de a pessoa confirmar.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_restore(text, uuid), api.ap_trash();
--   reaplicar mkt.ap_bill_issues de 20261208210000_contas_pendencias.sql;
--   reaplicar api.ap_create_bill de 20261208180000_contas_foto_e_anexo.sql;
--   drop index mkt.ap_bills_barcode_idx;
--   alter table mkt.ap_bills add constraint ap_bills_barcode_key unique (barcode);
-- Conferir (como o dono, no SQL Editor):
--   select barcode, count(*) from mkt.ap_bills where barcode is not null group by 1 having count(*) > 1;
--   select api.ap_trash();

alter table mkt.ap_bills drop constraint if exists ap_bills_barcode_key;
create index if not exists ap_bills_barcode_idx on mkt.ap_bills (barcode) where barcode is not null;

create or replace function api.ap_create_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v_dup text;
  v_payer text := nullif(regexp_replace(coalesce(p->>'payer_doc', ''), '\D', '', 'g'), '');
  v_force boolean := coalesce(p->>'allow_duplicate', '') = 'true';
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(p->>'company', '') = '' then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'company';
  end if;
  if not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  b := mkt.ap_parse_bill(p, null::mkt.ap_bills);
  b.file_path := p->>'file_path';
  b.file_name := left(nullif(btrim(p->>'file_name'), ''), 200);
  -- O mesmo boleto enviado duas vezes: mesmo código de barras. Quem confirmou na tela ("Lançar mesmo assim",
  -- decisão 0070) passa, com o aviso na observação; o boleto cai em "Com pendência" como parecido.
  select x.code into v_dup from mkt.ap_bills x where b.barcode is not null and x.barcode = b.barcode limit 1;
  if v_dup is not null and v_force then
    b.notes := left(concat_ws(' · ', b.notes, 'Lançado mesmo repetido de ' || v_dup), 500);
  elsif v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  begin
    insert into mkt.ap_bills (company, category, beneficiary, beneficiary_doc, description, competence_on, due_on,
                              amount_cents, barcode, digitable_line, file_path, file_name, notes, system_status,
                              created_by)
    values (b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description, b.competence_on, b.due_on,
            b.amount_cents, b.barcode, b.digitable_line, b.file_path, b.file_name, b.notes,
            coalesce(b.system_status, 'to_define'), auth.uid())
    returning * into b;
  exception
    when check_violation or not_null_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  -- Aprende a empresa pelo CNPJ do pagador que a leitura achou (o próximo boleto dela já vem com a empresa).
  if v_payer ~ '^[0-9]{11}$|^[0-9]{14}$' then
    insert into mkt.ap_payer_docs (doc, company) values (v_payer, b.company)
    on conflict (doc) do update set company = excluded.company, updated_at = now();
  end if;
  return jsonb_build_object('id', b.id, 'code', b.code);
end $$;

create or replace function mkt.ap_bill_issues(b mkt.ap_bills) returns text[]
language sql stable set search_path = pg_catalog, pg_temp as $$
  select array_remove(array[
    case when b.beneficiary is null then 'beneficiary' end,
    case when b.amount_cents is null then 'amount' end,
    case when b.due_on is null then 'due_on' end,
    case when b.digitable_line is null and b.barcode is null then 'line' end,
    case when exists (select 1 from mkt.ap_bills o where o.id <> b.id and b.barcode is not null and o.barcode = b.barcode)
           or b.amount_cents is not null and b.due_on is not null and exists (
      select 1 from mkt.ap_bills o
       where o.id <> b.id and o.amount_cents = b.amount_cents and o.due_on = b.due_on
         and ((b.beneficiary_doc is not null and o.beneficiary_doc = b.beneficiary_doc)
              or (mkt.ap_name_key(b.beneficiary) is not null
                  and mkt.ap_name_key(o.beneficiary) = mkt.ap_name_key(b.beneficiary)
                  and (b.beneficiary_doc is null or o.beneficiary_doc is null))
              or (b.beneficiary_doc is null and mkt.ap_name_key(b.beneficiary) is null))) then 'similar' end
  ], null)
$$;

-- ---------- Lixeira ----------

create or replace function api.ap_trash() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_brand text := authz.only_brand()::text;
  v_bills jsonb;
  v_receipts jsonb;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'code', d.code, 'company', d.snapshot->>'company',
           'beneficiary', d.snapshot->>'beneficiary', 'amount_cents', (d.snapshot->>'amount_cents')::bigint,
           'due_on', d.snapshot->>'due_on', 'file_path', d.snapshot->>'file_path', 'deleted_at', d.deleted_at,
           'deleted_by', (select p.display_name from mkt.profiles p where p.id = d.deleted_by))
         order by d.deleted_at desc), '[]')
    into v_bills
    from (select * from mkt.ap_deleted_bills x
           where x.deleted_at > now() - interval '90 days'
             and (v_brand is null or x.snapshot->>'company' = v_brand)
           order by x.deleted_at desc limit 200) d;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'code', d.code, 'payee', d.snapshot->>'payee',
           'amount_cents', (d.snapshot->>'amount_cents')::bigint, 'paid_on', d.snapshot->>'paid_on',
           'file_path', d.snapshot->>'file_path', 'kept_code', d.kept_code, 'deleted_at', d.deleted_at,
           'deleted_by', (select p.display_name from mkt.profiles p where p.id = d.deleted_by))
         order by d.deleted_at desc), '[]')
    into v_receipts
    from (select * from mkt.ap_deleted_receipts x
           where x.deleted_at > now() - interval '90 days'
             and (v_brand is null or x.snapshot->>'created_by' = auth.uid()::text)
           order by x.deleted_at desc limit 200) d;
  return jsonb_build_object('bills', v_bills, 'receipts', v_receipts);
end $$;
revoke all on function api.ap_trash() from public, anon;
grant execute on function api.ap_trash() to authenticated;

create or replace function api.ap_restore(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_brand text := authz.only_brand()::text;
  db mkt.ap_deleted_bills;
  dr mkt.ap_deleted_receipts;
  b mkt.ap_bills;
  r mkt.ap_receipts;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p_kind = 'bill' then
    select * into db from mkt.ap_deleted_bills where id = p_id for update;
    if not found or (v_brand is not null and db.snapshot->>'company' is distinct from v_brand) then
      raise sqlstate 'PT404' using message = 'CAP-404';
    end if;
    -- O que a cópia antiga não tinha fica no padrão de hoje.
    b := jsonb_populate_record(null::mkt.ap_bills,
                               '{"discount_cents": 0, "payment_method": "boleto"}'::jsonb || db.snapshot);
    begin
      insert into mkt.ap_bills select b.*;
    exception
      when unique_violation then
        raise sqlstate 'PT409' using message = 'CAP-409', detail = 'exists';
    end;
    delete from mkt.ap_deleted_bills where id = p_id;
    return jsonb_build_object('kind', 'bill', 'code', b.code);
  elsif p_kind = 'receipt' then
    select * into dr from mkt.ap_deleted_receipts where id = p_id for update;
    if not found or (v_brand is not null and dr.snapshot->>'created_by' is distinct from auth.uid()::text) then
      raise sqlstate 'PT404' using message = 'CAP-404';
    end if;
    -- Volta sem boleto: quem confere liga de novo.
    r := jsonb_populate_record(null::mkt.ap_receipts, dr.snapshot
           || '{"bill_id": null, "link_status": "unlinked", "linked_by": null, "linked_at": null}'::jsonb);
    begin
      insert into mkt.ap_receipts select r.*;
    exception
      when unique_violation then
        -- O mesmo arquivo, Pix ou código já está lá: é o repetido que ficou.
        raise sqlstate 'PT409' using message = 'CAP-409', detail = 'exists';
    end;
    delete from mkt.ap_deleted_receipts where id = p_id;
    return jsonb_build_object('kind', 'receipt', 'code', r.code);
  end if;
  raise sqlstate 'PT400' using message = 'CAP-400';
end $$;
revoke all on function api.ap_restore(text, uuid) from public, anon;
grant execute on function api.ap_restore(text, uuid) to authenticated;
