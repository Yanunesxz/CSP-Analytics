-- Migração · Contas a Pagar (decisão 0066): lançar Pix à mão, com observação e mais de uma foto (pedido do dono em
-- 09/12/2026: "Coloca opção de lançar pix e junto com pix outra foto e escrito uma observação")
--
-- O que faz:
--   - mkt.ap_bills.file_path deixa de ser obrigatório: o Pix lançado à mão pode não ter foto nenhuma.
--   - mkt.ap_bill_files: fotos a mais de uma conta (a nota, o pedido, o print da conversa). Só pelas funções.
--   - api.ap_create_pix(p): grava a conta Pix (empresa, beneficiário, chave ou código Pix, valor, vencimento,
--     categoria, descrição, observação) e as fotos (p.files, até 5, a primeira vira o arquivo da conta).
--   - api.ap_bill_files(id): o arquivo da conta e as fotos a mais. api.ap_add_bill_file(id, p): mais uma foto.
-- Risco: baixo. Uma coluna fica opcional; a tabela e as funções são novas.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_add_bill_file(uuid, jsonb);
--   drop function api.ap_bill_files(uuid);
--   drop function api.ap_create_pix(jsonb);
--   drop table mkt.ap_bill_files;
--   alter table mkt.ap_bills alter column file_path set not null;
-- Conferir (como o dono, no SQL Editor):
--   select code, payment_method, pix_code, file_path from mkt.ap_bills order by created_at desc limit 5;

alter table mkt.ap_bills alter column file_path drop not null;

create table if not exists mkt.ap_bill_files (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references mkt.ap_bills(id) on delete cascade,
  file_path text not null unique,
  file_name text check (file_name is null or length(file_name) <= 200),
  created_by uuid references mkt.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
create index if not exists ap_bill_files_bill on mkt.ap_bill_files (bill_id);
alter table mkt.ap_bill_files enable row level security;
revoke all on mkt.ap_bill_files from public, anon, authenticated;

create or replace function api.ap_create_pix(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v_files jsonb := coalesce(p->'files', '[]');
  v_file jsonb;
  v_primeira boolean := true;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(p->>'company', '') = '' then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'company';
  end if;
  if jsonb_typeof(v_files) <> 'array' or jsonb_array_length(v_files) > 5 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  for v_file in select value from jsonb_array_elements(v_files) loop
    if jsonb_typeof(v_file) <> 'object' or not mkt.ap_file_exists(v_file->>'file_path') then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
    end if;
  end loop;
  b := mkt.ap_parse_bill(p - 'barcode' - 'digitable_line' - 'file_path', null::mkt.ap_bills);
  begin
    insert into mkt.ap_bills (company, category, beneficiary, beneficiary_doc, description, competence_on, due_on,
                              amount_cents, file_path, file_name, notes, system_status, pix_code, created_by)
    values (b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description, b.competence_on, b.due_on,
            b.amount_cents, v_files->0->>'file_path', left(nullif(btrim(v_files->0->>'file_name'), ''), 200),
            b.notes, coalesce(b.system_status, 'to_define'),
            left(nullif(btrim(regexp_replace(coalesce(p->>'pix_code', ''), '[\r\n]+', '', 'g')), ''), 500),
            auth.uid())
    returning * into b;
    for v_file in select value from jsonb_array_elements(v_files) loop
      if not v_primeira then
        insert into mkt.ap_bill_files (bill_id, file_path, file_name, created_by)
        values (b.id, v_file->>'file_path', left(nullif(btrim(v_file->>'file_name'), ''), 200), auth.uid());
      end if;
      v_primeira := false;
    end loop;
  exception
    when check_violation or not_null_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  return jsonb_build_object('id', b.id, 'code', b.code);
end $$;

create or replace function api.ap_bill_files(p_bill uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into b from mkt.ap_bills where id = p_bill;
  if not found or (authz.only_brand() is not null and b.company <> authz.only_brand()::text) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  return (
    select coalesce(jsonb_agg(x order by x.ordem, x.created_at), '[]')
      from (
        select 0 as ordem, b.file_path, b.file_name, b.created_at where b.file_path is not null
        union all
        select 1, f.file_path, f.file_name, f.created_at from mkt.ap_bill_files f where f.bill_id = p_bill
      ) x
  );
end $$;

create or replace function api.ap_add_bill_file(p_bill uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  select * into b from mkt.ap_bills where id = p_bill for update;
  if not found or (authz.only_brand() is not null and b.company <> authz.only_brand()::text) then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if (select count(*) from mkt.ap_bill_files f where f.bill_id = p_bill) >= 10 then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  begin
    if b.file_path is null then
      update mkt.ap_bills set file_path = p->>'file_path', file_name = left(nullif(btrim(p->>'file_name'), ''), 200)
       where id = p_bill;
    else
      insert into mkt.ap_bill_files (bill_id, file_path, file_name, created_by)
      values (p_bill, p->>'file_path', left(nullif(btrim(p->>'file_name'), ''), 200), auth.uid());
    end if;
  exception
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  return jsonb_build_object('id', b.id, 'code', b.code);
end $$;

revoke all on function api.ap_create_pix(jsonb), api.ap_bill_files(uuid), api.ap_add_bill_file(uuid, jsonb)
  from public, anon;
grant execute on function api.ap_create_pix(jsonb), api.ap_bill_files(uuid), api.ap_add_bill_file(uuid, jsonb)
  to authenticated;
