-- Migração · CSP Contas a Pagar: boletos, comprovantes e o papel Financeiro (decisão 0056, pedido do dono em 08/12/2026)
--
-- O que faz:
--   - Papel novo "finance" (Financeiro, o escritório): só o Contas a Pagar e as próprias Configurações, sem número de
--     marketing. Três ações novas: view_payables (ver), edit_payables (subir boleto e comprovante, editar o boleto e a
--     situação no sistema) e review_payables (conferir o vínculo duvidoso, dar baixa sem comprovante). O dono tem as
--     três; o financeiro, as duas primeiras.
--   - Listas fechadas: ap_company (Corpo Sensual, Plumene, Alune, Corpo Natural; não é marca, decisão 0056),
--     ap_category, ap_payment_status, ap_system_status (A definir, A lançar, Não lançar, Lançado, Divergência) e
--     ap_link_status.
--   - mkt.ap_bills (um boleto por linha, código CAP-0001) e mkt.ap_receipts (um comprovante por linha, COMP-0001), com
--     RLS: lê quem tem view_payables; grava só pelas funções abaixo. O PDF original fica no bucket privado
--     "contas-a-pagar" do Storage; a linha guarda o caminho. Nada se apaga: o original é preservado.
--   - Vínculo automático do comprovante (mkt.ap_auto_link): mesma linha digitável, ou mesmo valor e mesmo
--     beneficiário com um candidato só. Dois candidatos, valor diferente ou agendamento: fica "A conferir", nunca no
--     chute. Agendamento não é pagamento.
--   - Funções da tela: api.ap_create_bill, api.ap_update_bill (trava otimista), api.ap_add_receipt,
--     api.ap_link_receipt, api.ap_mark_informed, api.ap_list e api.ap_summary (o mês por empresa e categoria; a tela
--     não soma, decisão 0034).
-- Risco: médio. É a primeira área que grava dado de negócio vindo da tela (a regra "a v1 só lê" vale para o
--   marketing; decisão 0056). Tabelas, ações e papel novos; nada que já existe muda de comportamento.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_summary(jsonb), api.ap_list(jsonb), api.ap_mark_informed(uuid, boolean),
--     api.ap_link_receipt(uuid, uuid), api.ap_add_receipt(jsonb), api.ap_update_bill(uuid, jsonb, timestamptz),
--     api.ap_create_bill(jsonb), mkt.ap_auto_link(uuid), mkt.ap_open_candidates(uuid), mkt.ap_name_key(text),
--     mkt.ap_file_exists(text), mkt.ap_parse_bill(jsonb, mkt.ap_bills);
--   drop policy if exists ap_files_read on storage.objects;
--   drop policy if exists ap_files_insert on storage.objects;
--   delete from storage.buckets where id = 'contas-a-pagar';
--   drop table mkt.ap_receipts;
--   drop table mkt.ap_bills;
--   drop sequence mkt.ap_bill_code_seq, mkt.ap_receipt_code_seq;
--   drop domain mkt.ap_company, mkt.ap_category, mkt.ap_payment_status, mkt.ap_system_status, mkt.ap_link_status;
--   delete from mkt.role_permissions where role = 'finance' or action in ('view_payables', 'edit_payables', 'review_payables');
--   alter domain mkt.role drop constraint role_check;
--   alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager', 'viewer')) not valid;
--   alter domain mkt.app_action drop constraint app_action_check;
--   alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
--     'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
--     'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings', 'name_sales_reps'))
--     not valid;
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_summary('{}');
--   select role, string_agg(action, ', ' order by action) from mkt.role_permissions group by role order by role;

-- ---------- Papel e ações ----------

alter domain mkt.role drop constraint role_check;
alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager', 'viewer', 'finance'));

alter domain mkt.app_action drop constraint app_action_check;
alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
  'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
  'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings', 'name_sales_reps',
  'view_payables', 'edit_payables', 'review_payables'));

insert into mkt.role_permissions (role, action)
select p.role, unnest(p.actions)
  from (values
    ('owner', array['view_payables', 'edit_payables', 'review_payables']),
    ('finance', array['view_payables', 'edit_payables', 'edit_settings'])
  ) as p(role, actions)
on conflict (role, action) do nothing;

-- ---------- Listas fechadas (iguais ao labels.ts) ----------

do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('ap_company',        array['cs', 'plumene', 'alune', 'corpo_natural']),
      ('ap_category',       array['water', 'electricity', 'phone_internet', 'rent', 'software', 'suppliers', 'trims',
                                  'freight', 'taxes', 'services', 'other']),
      ('ap_payment_status', array['pending', 'informed_no_receipt', 'paid']),
      ('ap_system_status',  array['to_define', 'to_post', 'do_not_post', 'posted', 'divergence']),
      ('ap_link_status',    array['unlinked', 'to_review', 'auto_linked', 'confirmed'])
    ) as l(nome, codigos)
  loop
    if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                    where n.nspname = 'mkt' and t.typname = v.nome) then
      execute format('create domain mkt.%I as text check (value in (%s))', v.nome,
                     (select string_agg(quote_literal(u.codigo), ', ' order by u.ordem)
                        from unnest(v.codigos) with ordinality as u(codigo, ordem)));
    end if;
  end loop;
end $$;

create sequence if not exists mkt.ap_bill_code_seq;
create sequence if not exists mkt.ap_receipt_code_seq;
revoke all on sequence mkt.ap_bill_code_seq, mkt.ap_receipt_code_seq from public, anon, authenticated;

-- ---------- Tabelas ----------

create table if not exists mkt.ap_bills (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('CAP', 'mkt.ap_bill_code_seq'),
  company mkt.ap_company not null,
  category mkt.ap_category,
  beneficiary text check (beneficiary is null or length(beneficiary) between 1 and 120),
  beneficiary_doc text check (beneficiary_doc is null or beneficiary_doc ~ '^[0-9]{11}$|^[0-9]{14}$'),
  description text check (description is null or length(description) <= 200),
  competence_on date check (competence_on is null or extract(day from competence_on) = 1),
  due_on date,
  amount_cents bigint check (amount_cents is null or amount_cents > 0),
  barcode text unique check (barcode is null or barcode ~ '^[0-9]{44}$'),
  digitable_line text check (digitable_line is null or digitable_line ~ '^[0-9]{47,48}$'),
  file_path text not null unique,
  file_name text check (file_name is null or length(file_name) <= 200),
  payment_status mkt.ap_payment_status not null default 'pending',
  paid_on date,
  paid_cents bigint check (paid_cents is null or paid_cents > 0),
  system_status mkt.ap_system_status not null default 'to_define',
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid references mkt.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  check ((payment_status = 'paid') = (paid_on is not null and paid_cents is not null))
);
alter table mkt.ap_bills enable row level security;

create or replace trigger ap_bills_updated_at before update on mkt.ap_bills
  for each row execute function private.set_updated_at();

create index if not exists ap_bills_open_idx on mkt.ap_bills (due_on) where payment_status <> 'paid';
create index if not exists ap_bills_paid_idx on mkt.ap_bills (paid_on) where payment_status = 'paid';

create table if not exists mkt.ap_receipts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('COMP', 'mkt.ap_receipt_code_seq'),
  bill_id uuid references mkt.ap_bills(id) on delete restrict,
  link_status mkt.ap_link_status not null default 'unlinked',
  pix_id text unique check (pix_id is null or pix_id ~ '^E[0-9]{20}[A-Za-z0-9]{11}$'),
  paid_on date,
  amount_cents bigint check (amount_cents is null or amount_cents > 0),
  payee text check (payee is null or length(payee) between 1 and 120),
  digitable_line text check (digitable_line is null or digitable_line ~ '^[0-9]{47,48}$'),
  is_scheduled boolean not null default false,
  file_path text not null unique,
  file_name text check (file_name is null or length(file_name) <= 200),
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid references mkt.profiles(id) on delete set null,
  linked_by uuid references mkt.profiles(id) on delete set null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  check ((bill_id is not null) = (link_status in ('auto_linked', 'confirmed')))
);
alter table mkt.ap_receipts enable row level security;

create or replace trigger ap_receipts_updated_at before update on mkt.ap_receipts
  for each row execute function private.set_updated_at();

create index if not exists ap_receipts_bill_idx on mkt.ap_receipts (bill_id);

drop policy if exists ap_bills_read on mkt.ap_bills;
create policy ap_bills_read on mkt.ap_bills
  for select to authenticated using ((select authz.can('view_payables')));
drop policy if exists ap_receipts_read on mkt.ap_receipts;
create policy ap_receipts_read on mkt.ap_receipts
  for select to authenticated using ((select authz.can('view_payables')));

-- ---------- Storage: os PDFs originais, num bucket privado ----------
-- Lê quem vê as contas (pela URL assinada); sobe quem grava. Ninguém troca nem apaga pela API: o original fica.

insert into storage.buckets (id, name, public) values ('contas-a-pagar', 'contas-a-pagar', false)
on conflict (id) do nothing;

drop policy if exists ap_files_read on storage.objects;
create policy ap_files_read on storage.objects
  for select to authenticated using (bucket_id = 'contas-a-pagar' and (select authz.can('view_payables')));
drop policy if exists ap_files_insert on storage.objects;
create policy ap_files_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'contas-a-pagar' and (select authz.can('edit_payables'))
              and name ~ '^(boletos|comprovantes)/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.pdf$');

-- ---------- Regras ----------

create or replace function mkt.ap_file_exists(p_path text) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from storage.objects o where o.bucket_id = 'contas-a-pagar' and o.name = p_path)
$$;

-- Nome para comparar beneficiário e recebedor: sem acento, sem pontuação, sem "ltda", "me", "sa", "eireli".
create or replace function mkt.ap_name_key(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(regexp_replace(
           regexp_replace(
             lower(translate(coalesce(p, ''), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
                                             'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')),
             '\m(ltda|me|epp|eireli|s\.?a|s/a|cia)\M', '', 'g'),
           '[^a-z0-9]', '', 'g'), '')
$$;

-- Boletos ainda em aberto que podem ser deste comprovante, do mais provável ao menos: mesma linha digitável; mesmo
-- valor e mesmo nome; mesmo valor; mesmo nome com até 20% de diferença (juros, multa, desconto).
create or replace function mkt.ap_open_candidates(p_receipt uuid)
returns table (bill_id uuid, score int)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with r as (select * from mkt.ap_receipts where id = p_receipt),
  c as (
    select b.id,
           case
             when r.digitable_line is not null and b.digitable_line = r.digitable_line then 3
             when b.amount_cents = r.amount_cents
                  and mkt.ap_name_key(b.beneficiary) is not null and mkt.ap_name_key(r.payee) is not null
                  and (strpos(mkt.ap_name_key(r.payee), mkt.ap_name_key(b.beneficiary)) > 0
                       or strpos(mkt.ap_name_key(b.beneficiary), mkt.ap_name_key(r.payee)) > 0) then 2
             when b.amount_cents = r.amount_cents then 1
             when mkt.ap_name_key(b.beneficiary) is not null and mkt.ap_name_key(r.payee) is not null
                  and (strpos(mkt.ap_name_key(r.payee), mkt.ap_name_key(b.beneficiary)) > 0
                       or strpos(mkt.ap_name_key(b.beneficiary), mkt.ap_name_key(r.payee)) > 0)
                  and b.amount_cents is not null and r.amount_cents is not null
                  and abs(b.amount_cents - r.amount_cents) <= b.amount_cents / 5 then 1
             else 0
           end as score
      from mkt.ap_bills b, r
     where b.payment_status <> 'paid'
  )
  select c.id, c.score from c where c.score > 0 order by c.score desc
$$;

-- Liga o comprovante sozinho só quando é certo: não agendado, com valor, e um único candidato da melhor nota (linha
-- igual, ou valor e nome iguais). Com candidato duvidoso fica "A conferir"; sem nenhum, "Sem boleto".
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
  if r.is_scheduled or r.paid_on is null or r.amount_cents is null or v_top < 2 or v_n <> 1 then
    update mkt.ap_receipts set link_status = 'to_review', bill_id = null where id = p_receipt;
    return 'to_review';
  end if;
  select c.bill_id into v_bill from mkt.ap_open_candidates(p_receipt) c where c.score = v_top;
  update mkt.ap_receipts set link_status = 'auto_linked', bill_id = v_bill, linked_at = now(), linked_by = null
   where id = p_receipt;
  update mkt.ap_bills
     set payment_status = 'paid', paid_on = r.paid_on, paid_cents = r.amount_cents,
         system_status = case when system_status = 'to_define' then 'to_post' else system_status end
   where id = v_bill;
  return 'auto_linked';
end $$;

-- Campos do boleto a partir do jsonb da tela (o que não vem fica como estava em `atual`).
create or replace function mkt.ap_parse_bill(p jsonb, atual mkt.ap_bills) returns mkt.ap_bills
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills := atual;
  v_txt text;
begin
  begin
    if p ? 'company' then b.company := p->>'company'; end if;
    if p ? 'category' then b.category := nullif(p->>'category', ''); end if;
    if p ? 'beneficiary' then b.beneficiary := nullif(btrim(regexp_replace(p->>'beneficiary', '\s+', ' ', 'g')), ''); end if;
    if p ? 'beneficiary_doc' then
      b.beneficiary_doc := nullif(regexp_replace(coalesce(p->>'beneficiary_doc', ''), '\D', '', 'g'), '');
    end if;
    if p ? 'description' then b.description := nullif(btrim(p->>'description'), ''); end if;
    if p ? 'competence' then
      v_txt := nullif(p->>'competence', '');
      if v_txt is not null and v_txt !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise sqlstate 'PT422' using message = 'CAP-422', detail = 'competence'; end if;
      b.competence_on := to_date(v_txt || '-01', 'YYYY-MM-DD');
    end if;
    if p ? 'due_on' then b.due_on := nullif(p->>'due_on', '')::date; end if;
    if p ? 'amount_cents' then b.amount_cents := nullif(p->>'amount_cents', '')::bigint; end if;
    if p ? 'barcode' then b.barcode := nullif(regexp_replace(coalesce(p->>'barcode', ''), '\D', '', 'g'), ''); end if;
    if p ? 'digitable_line' then
      b.digitable_line := nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '');
    end if;
    if p ? 'notes' then b.notes := nullif(btrim(p->>'notes'), ''); end if;
    if p ? 'system_status' then b.system_status := p->>'system_status'; end if;
  exception
    when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
         or numeric_value_out_of_range or check_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  return b;
end $$;

-- ---------- Funções da tela ----------

create or replace function api.ap_create_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v_dup text;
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
  -- O mesmo boleto enviado duas vezes: mesmo código de barras.
  select x.code into v_dup from mkt.ap_bills x where b.barcode is not null and x.barcode = b.barcode;
  if v_dup is not null then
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
  return jsonb_build_object('id', b.id, 'code', b.code);
end $$;

create or replace function api.ap_update_bill(p_id uuid, p jsonb, p_updated_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  atual mkt.ap_bills;
  b mkt.ap_bills;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into atual from mkt.ap_bills where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  -- Trava otimista: outra pessoa alterou depois que a tela leu.
  if p_updated_at is null or atual.updated_at <> p_updated_at then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'stale';
  end if;
  b := mkt.ap_parse_bill(coalesce(p, '{}') - 'file_path' - 'barcode' - 'digitable_line', atual);
  begin
    update mkt.ap_bills
       set company = b.company, category = b.category, beneficiary = b.beneficiary,
           beneficiary_doc = b.beneficiary_doc, description = b.description, competence_on = b.competence_on,
           due_on = b.due_on, amount_cents = b.amount_cents, notes = b.notes, system_status = b.system_status
     where id = p_id
    returning * into b;
  exception
    when check_violation or not_null_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  return jsonb_build_object('id', b.id, 'code', b.code, 'updated_at', b.updated_at);
end $$;

create or replace function api.ap_add_receipt(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_dup text;
  v_status mkt.ap_link_status;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or not mkt.ap_file_exists(p->>'file_path') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'file_path';
  end if;
  -- O mesmo comprovante enviado duas vezes: mesmo id do Pix.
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
  v_status := mkt.ap_auto_link(r.id);
  select * into r from mkt.ap_receipts where id = r.id;
  return jsonb_build_object('id', r.id, 'code', r.code, 'link_status', r.link_status,
                            'bill_code', (select b.code from mkt.ap_bills b where b.id = r.bill_id));
end $$;

-- Quem confere: liga o comprovante a um boleto em aberto (dá baixa) ou, com p_bill nulo, desfaz o vínculo (o boleto
-- volta a pendente).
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
    update mkt.ap_bills set payment_status = 'pending', paid_on = null, paid_cents = null where id = r.bill_id;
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
  if r.is_scheduled or r.paid_on is null or r.amount_cents is null then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'not_a_payment';
  end if;
  update mkt.ap_receipts set bill_id = p_bill, link_status = 'confirmed', linked_by = auth.uid(), linked_at = now()
   where id = p_receipt;
  update mkt.ap_bills
     set payment_status = 'paid', paid_on = r.paid_on, paid_cents = r.amount_cents,
         system_status = case when system_status = 'to_define' then 'to_post' else system_status end
   where id = p_bill;
  return jsonb_build_object('id', r.id, 'link_status', 'confirmed', 'bill_code', b.code);
end $$;

-- "Já paguei, comprovante depois": o pagamento informado sem comprovante fica à parte (não soma como pago).
create or replace function api.ap_mark_informed(p_bill uuid, p_informed boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into b from mkt.ap_bills where id = p_bill for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if b.payment_status = 'paid' then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'already_paid';
  end if;
  update mkt.ap_bills
     set payment_status = case when coalesce(p_informed, false) then 'informed_no_receipt' else 'pending' end
   where id = p_bill
  returning * into b;
  return jsonb_build_object('id', b.id, 'payment_status', b.payment_status);
end $$;

-- A lista da tela. tab: pending (todo boleto em aberto, vencido ou não, do vencimento mais antigo), paid (pagos no
-- mês, por data do pagamento), receipts (comprovantes ainda sem vínculo certo, com os candidatos) ou all.
create or replace function api.ap_list(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tab text := coalesce(p_filters->>'tab', 'pending');
  v_company text := nullif(p_filters->>'company', '');
  v_month date;
  v_end date;
  v_bills jsonb;
  v_receipts jsonb;
  v_counts jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if v_tab not in ('pending', 'paid', 'receipts', 'all')
     or (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ordem1, x.ordem2, x.code), '[]') into v_bills
    from (
      select b.id, b.code, b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description,
             to_char(b.competence_on, 'YYYY-MM') as competence, b.due_on, b.amount_cents, b.digitable_line,
             b.file_path, b.file_name, b.payment_status, b.paid_on, b.paid_cents, b.system_status, b.notes,
             b.updated_at, (b.due_on < mkt.today() and b.payment_status <> 'paid') as is_overdue,
             (select r.code from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1) as receipt_code,
             (select r.file_path from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1)
               as receipt_file_path,
             case when v_tab = 'paid' then -extract(epoch from b.paid_on) else extract(epoch from coalesce(b.due_on, date '9999-12-31')) end as ordem1,
             b.created_at as ordem2
        from mkt.ap_bills b
       where (v_company is null or b.company = v_company)
         and case v_tab
               when 'pending' then b.payment_status <> 'paid'
               when 'paid' then b.payment_status = 'paid' and b.paid_on between v_month and v_end
               when 'receipts' then false
               else true
             end
       limit 500
    ) x;

  select coalesce(jsonb_agg(to_jsonb(y) order by y.created_at desc), '[]') into v_receipts
    from (
      select r.id, r.code, r.link_status, r.pix_id, r.paid_on, r.amount_cents, r.payee, r.is_scheduled,
             r.file_path, r.file_name, r.notes, r.created_at,
             (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'company', b.company,
                                                           'beneficiary', b.beneficiary, 'due_on', b.due_on,
                                                           'amount_cents', b.amount_cents, 'score', c.score)
                                        order by c.score desc, b.due_on), '[]')
                from mkt.ap_open_candidates(r.id) c join mkt.ap_bills b on b.id = c.bill_id
               where v_company is null or b.company = v_company) as candidates
        from mkt.ap_receipts r
       where v_tab in ('receipts', 'all') and r.link_status in ('unlinked', 'to_review')
       limit 500
    ) y;

  select jsonb_build_object(
           'pending', count(*) filter (where b.payment_status = 'pending'),
           'overdue', count(*) filter (where b.payment_status <> 'paid' and b.due_on < mkt.today()),
           'informed_no_receipt', count(*) filter (where b.payment_status = 'informed_no_receipt'),
           'to_post', count(*) filter (where b.payment_status = 'paid' and b.system_status in ('to_define', 'to_post')),
           'receipts_to_review', (select count(*) from mkt.ap_receipts r where r.link_status in ('unlinked', 'to_review')))
    into v_counts
    from mkt.ap_bills b
   where v_company is null or b.company = v_company;

  return jsonb_build_object('has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
                            'month', to_char(v_month, 'YYYY-MM'), 'bills', v_bills, 'receipts', v_receipts,
                            'counts', v_counts);
end $$;

-- O mês por empresa e categoria. Pago = boleto com comprovante, pela data do pagamento (o que saiu do caixa no mês),
-- sem duplicidade (um boleto conta uma vez). À parte: os em aberto que vencem até o fim do mês (vencidos inclusive),
-- os informados sem comprovante, os comprovantes sem boleto e os pagos que faltam lançar.
create or replace function api.ap_summary(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_company text := nullif(p_filters->>'company', '');
  v_month date;
  v_end date;
  v_months jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  -- Os últimos 6 meses pagos, por empresa: a comparação com os meses anteriores.
  select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'paid_cents', coalesce(t.cents, 0),
                                               'paid_bills', coalesce(t.n, 0)) order by m desc), '[]')
    into v_months
    from generate_series(v_month - interval '5 months', v_month, interval '1 month') m
    left join lateral (
      select sum(b.paid_cents)::bigint as cents, count(*)::int as n
        from mkt.ap_bills b
       where b.payment_status = 'paid' and date_trunc('month', b.paid_on) = m
         and (v_company is null or b.company = v_company)
    ) t on true;

  return (
    with pagos as (
      select b.* from mkt.ap_bills b
       where b.payment_status = 'paid' and b.paid_on between v_month and v_end
         and (v_company is null or b.company = v_company)
    ),
    abertos as (
      select b.* from mkt.ap_bills b
       where b.payment_status <> 'paid' and (b.due_on is null or b.due_on <= v_end)
         and (v_company is null or b.company = v_company)
    )
    select jsonb_build_object(
      'has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
      'month', to_char(v_month, 'YYYY-MM'),
      'paid_cents', (select coalesce(sum(paid_cents), 0)::bigint from pagos),
      'paid_bills', (select count(*)::int from pagos),
      'interest_cents', (select coalesce(sum(greatest(paid_cents - amount_cents, 0)), 0)::bigint from pagos
                          where amount_cents is not null),
      'discount_cents', (select coalesce(sum(greatest(amount_cents - paid_cents, 0)), 0)::bigint from pagos
                          where amount_cents is not null),
      'by_company', (select coalesce(jsonb_agg(jsonb_build_object('company', company, 'paid_cents', cents,
                                                                 'paid_bills', n) order by cents desc), '[]')
                       from (select company, sum(paid_cents)::bigint as cents, count(*)::int as n
                               from pagos group by company) x),
      'by_category', (select coalesce(jsonb_agg(jsonb_build_object('company', company, 'category', category,
                                                                  'paid_cents', cents, 'paid_bills', n)
                                                order by company, cents desc), '[]')
                        from (select company, coalesce(category, 'other') as category,
                                     sum(paid_cents)::bigint as cents, count(*)::int as n
                                from pagos group by 1, 2) x),
      'open_cents', (select coalesce(sum(amount_cents), 0)::bigint from abertos where payment_status = 'pending'),
      'open_bills', (select count(*)::int from abertos where payment_status = 'pending'),
      'open_without_amount', (select count(*)::int from abertos where amount_cents is null),
      'informed_no_receipt_cents', (select coalesce(sum(amount_cents), 0)::bigint from abertos
                                     where payment_status = 'informed_no_receipt'),
      'informed_no_receipt_bills', (select count(*)::int from abertos where payment_status = 'informed_no_receipt'),
      'unlinked_receipts_cents', (select coalesce(sum(r.amount_cents), 0)::bigint from mkt.ap_receipts r
                                   where r.link_status in ('unlinked', 'to_review') and not r.is_scheduled
                                     and r.paid_on between v_month and v_end),
      'unlinked_receipts', (select count(*)::int from mkt.ap_receipts r
                             where r.link_status in ('unlinked', 'to_review') and r.paid_on between v_month and v_end),
      'to_post_bills', (select count(*)::int from pagos where system_status in ('to_define', 'to_post')),
      'months', v_months
    )
  );
end $$;

-- As regras daqui só rodam dentro das funções de api (security definer, dono postgres): ninguém mais executa.
revoke all on function mkt.ap_file_exists(text), mkt.ap_open_candidates(uuid), mkt.ap_auto_link(uuid),
  mkt.ap_parse_bill(jsonb, mkt.ap_bills), mkt.ap_name_key(text) from public, anon, authenticated, mkt_worker,
  mkt_executor;
revoke all on function api.ap_create_bill(jsonb), api.ap_update_bill(uuid, jsonb, timestamptz),
  api.ap_add_receipt(jsonb), api.ap_link_receipt(uuid, uuid), api.ap_mark_informed(uuid, boolean),
  api.ap_list(jsonb), api.ap_summary(jsonb) from public, anon;
grant execute on function api.ap_create_bill(jsonb), api.ap_update_bill(uuid, jsonb, timestamptz),
  api.ap_add_receipt(jsonb), api.ap_link_receipt(uuid, uuid), api.ap_mark_informed(uuid, boolean),
  api.ap_list(jsonb), api.ap_summary(jsonb) to authenticated;
