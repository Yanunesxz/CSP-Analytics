-- Migração · Contas a Pagar aceita foto e print, e o comprovante anexado direto no boleto (decisão 0056, pedido do
-- dono em 08/12/2026: "tem que colocar também a opção da pessoa mandar foto do boleto e print do comprovante")
--
-- O que faz:
--   - O bucket "contas-a-pagar" passa a aceitar, além de .pdf, foto e print: .jpg, .png, .webp e .heic. O original
--     continua guardado do jeito que veio.
--   - api.ap_attach_receipt(p_bill, p): quem confere (o dono) abre o boleto pendente e anexa o comprovante ali. Como a
--     pessoa escolheu o boleto, o vínculo nasce "Conferido", sem a procura automática. Data e valor pagos são
--     obrigatórios; agendamento não dá baixa (CAP-422 not_a_payment) e nada é gravado.
--   - api.ap_update_receipt(p_id, p): completa ou corrige o que a leitura da foto não achou (valor, data, quem
--     recebeu, linha digitável, agendamento) num comprovante que ainda não está ligado, e roda a procura automática de
--     novo. Comprovante já ligado não muda (CAP-409 linked).
--   - Preenchimento automático do boleto (pedido do dono: "categoria tem que ser automática"): api.ap_suggest(p)
--     devolve a categoria que o dono já deu a esse beneficiário (pelo CNPJ, senão pelo nome) e a empresa pelo CNPJ
--     do pagador, que api.ap_create_bill passa a guardar em mkt.ap_payer_docs (CNPJ → empresa, um por CNPJ).
--   - Leitura pela IA como reserva (decisão 0057, pedido do dono em 08/12/2026: "eu tenho créditos de API no claude
--     vamos usar eles"): api.ap_ai_ticket(p_kind) confere o papel de quem pede e anota cada leitura em
--     mkt.ap_ai_reads, com teto de 300 por dia para todo mundo (CAP-429 depois disso). Quem chama é a função da
--     Vercel que fala com a IA, com o login da pessoa; a tabela guarda só quem, o tipo e quando, nunca o arquivo.
-- Risco: baixo. Só amplia o tipo de arquivo aceito e soma uma função; nada que existe muda de comportamento.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_ai_ticket(text);
--   drop table mkt.ap_ai_reads;
--   reaplicar api.ap_create_bill de 20261208120000_contas_a_pagar.sql;
--   drop function api.ap_suggest(jsonb);
--   drop table mkt.ap_payer_docs;
--   drop function api.ap_attach_receipt(uuid, jsonb), api.ap_update_receipt(uuid, jsonb);
--   alter policy ap_files_insert on storage.objects
--     with check (bucket_id = 'contas-a-pagar' and (select authz.can('edit_payables'))
--                 and name ~ '^(boletos|comprovantes)/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.pdf$');
-- Conferir (como o dono, no SQL Editor):
--   select polname, pg_get_expr(polwithcheck, polrelid) from pg_policy where polname = 'ap_files_insert';

alter policy ap_files_insert on storage.objects
  with check (bucket_id = 'contas-a-pagar' and (select authz.can('edit_payables'))
              and name ~ '^(boletos|comprovantes)/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(pdf|jpg|png|webp|heic)$');

-- Anexar o comprovante no boleto que a pessoa escolheu: grava o comprovante e liga na hora, numa transação só.
create or replace function api.ap_attach_receipt(p_bill uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_dup text;
  v_pix text := nullif(btrim(coalesce(p->>'pix_id', '')), '');
  v_link jsonb;
begin
  if not authz.can('review_payables') then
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

revoke all on function api.ap_attach_receipt(uuid, jsonb) from public, anon;
grant execute on function api.ap_attach_receipt(uuid, jsonb) to authenticated;

-- Completar o comprovante que a foto leu pela metade (papel, foto torta) e procurar o boleto de novo.
create or replace function api.ap_update_receipt(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  r mkt.ap_receipts;
  v_status mkt.ap_link_status;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into r from mkt.ap_receipts where id = p_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CAP-404';
  end if;
  if r.bill_id is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = 'linked';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end if;
  begin
    update mkt.ap_receipts
       set paid_on = case when p ? 'paid_on' then nullif(p->>'paid_on', '')::date else paid_on end,
           amount_cents = case when p ? 'amount_cents' then nullif(p->>'amount_cents', '')::bigint else amount_cents end,
           payee = case when p ? 'payee'
                        then nullif(btrim(regexp_replace(coalesce(p->>'payee', ''), '\s+', ' ', 'g')), '')
                        else payee end,
           digitable_line = case when p ? 'digitable_line'
                                 then nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '')
                                 else digitable_line end,
           is_scheduled = case when p ? 'is_scheduled' then coalesce((p->>'is_scheduled')::boolean, false)
                               else is_scheduled end
     where id = p_id;
  exception
    when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow
         or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  v_status := mkt.ap_auto_link(p_id);
  return jsonb_build_object('id', p_id, 'code', r.code, 'link_status', v_status,
                            'bill_code', (select b.code from mkt.ap_bills b
                                            join mkt.ap_receipts x on x.bill_id = b.id where x.id = p_id));
end $$;

revoke all on function api.ap_update_receipt(uuid, jsonb) from public, anon;
grant execute on function api.ap_update_receipt(uuid, jsonb) to authenticated;

-- ---------- Preenchimento automático ----------

-- A empresa de cada CNPJ de pagador, aprendida ao salvar o boleto (as quatro empresas pagam com o próprio CNPJ).
create table if not exists mkt.ap_payer_docs (
  doc text primary key check (doc ~ '^[0-9]{11}$|^[0-9]{14}$'),
  company mkt.ap_company not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.ap_payer_docs enable row level security;
create or replace trigger ap_payer_docs_updated_at before update on mkt.ap_payer_docs
  for each row execute function private.set_updated_at();
drop policy if exists ap_payer_docs_read on mkt.ap_payer_docs;
create policy ap_payer_docs_read on mkt.ap_payer_docs
  for select to authenticated using ((select authz.can('view_payables')));

create or replace function api.ap_create_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  b mkt.ap_bills;
  v_dup text;
  v_payer text := nullif(regexp_replace(coalesce(p->>'payer_doc', ''), '\D', '', 'g'), '');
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
  -- Aprende a empresa pelo CNPJ do pagador que a leitura achou (o próximo boleto dela já vem com a empresa).
  if v_payer ~ '^[0-9]{11}$|^[0-9]{14}$' then
    insert into mkt.ap_payer_docs (doc, company) values (v_payer, b.company)
    on conflict (doc) do update set company = excluded.company, updated_at = now();
  end if;
  return jsonb_build_object('id', b.id, 'code', b.code);
end $$;

-- O que o sistema já sabe para preencher o boleto novo: a categoria que esse beneficiário teve no último boleto
-- classificado (pelo CNPJ; sem CNPJ, pelo nome) e a empresa do CNPJ do pagador. Sem histórico, nulo: a tela usa a
-- palavra do nome (categoriaPorPalavra) ou deixa "A definir".
create or replace function api.ap_suggest(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_doc text := nullif(regexp_replace(coalesce(p->>'beneficiary_doc', ''), '\D', '', 'g'), '');
  v_nome text := mkt.ap_name_key(p->>'beneficiary');
  v_payer text := nullif(regexp_replace(coalesce(p->>'payer_doc', ''), '\D', '', 'g'), '');
  v_categoria text;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select b.category into v_categoria
    from mkt.ap_bills b
   where b.category is not null
     and ((v_doc is not null and b.beneficiary_doc = v_doc)
          or (v_doc is null and v_nome is not null and mkt.ap_name_key(b.beneficiary) = v_nome))
   order by b.created_at desc
   limit 1;
  return jsonb_build_object(
    'category', v_categoria,
    'company', (select d.company from mkt.ap_payer_docs d where d.doc = v_payer));
end $$;

revoke all on function api.ap_suggest(jsonb) from public, anon;
grant execute on function api.ap_suggest(jsonb) to authenticated;

-- Cada leitura pela IA (decisão 0057): quem pediu, o quê e quando. Só a função abaixo grava; o dono lê.
create table if not exists mkt.ap_ai_reads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('boleto', 'comprovante')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.ap_ai_reads enable row level security;
create index if not exists ap_ai_reads_created_at on mkt.ap_ai_reads (created_at);
create or replace trigger ap_ai_reads_updated_at before update on mkt.ap_ai_reads
  for each row execute function private.set_updated_at();
drop policy if exists ap_ai_reads_read on mkt.ap_ai_reads;
create policy ap_ai_reads_read on mkt.ap_ai_reads
  for select to authenticated using ((select authz.can('review_payables')));

-- A licença para uma leitura pela IA: quem envia boleto ou comprovante pode; passa de 300 no dia (fuso de São
-- Paulo), CAP-429 e a tela pede para digitar. A trava de gasto de verdade é o limite mensal do workspace na Anthropic.
create or replace function api.ap_ai_ticket(p_kind text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_hoje int;
begin
  if not (authz.can('edit_payables') or authz.can('review_payables')) then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p_kind is null or p_kind not in ('boleto', 'comprovante') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'kind';
  end if;
  select count(*) into v_hoje from mkt.ap_ai_reads r
   where r.created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');
  if v_hoje >= 300 then
    raise sqlstate 'PT429' using message = 'CAP-429';
  end if;
  insert into mkt.ap_ai_reads (kind, created_by) values (p_kind, auth.uid());
  return jsonb_build_object('ok', true, 'today', v_hoje + 1);
end $$;

revoke all on function api.ap_ai_ticket(text) from public, anon;
grant execute on function api.ap_ai_ticket(text) to authenticated;
