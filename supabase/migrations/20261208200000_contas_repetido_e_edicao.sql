-- Migração · Contas a Pagar: boleto repetido e edição de tudo depois de salvo (decisão 0058, pedidos do dono em
-- 08/12/2026: "se for boleto repetido tem que bloquear tbm ou avisar pra ter cta que nao ta repetido" e "tem que
-- preencher automatico e se a pessoa quiser mudar alguma info")
--
-- O que faz:
--   - api.ap_check_duplicate(p): antes de subir o arquivo, a tela pergunta se o boleto já existe.
--       same    = o código do boleto com o mesmo código de barras ou a mesma linha digitável (a tela bloqueia; o banco
--                 também recusa, CAP-409, em api.ap_create_bill e em api.ap_update_bill);
--       similar = boletos com o mesmo valor, o mesmo vencimento e o mesmo beneficiário (pelo CNPJ ou pelo nome), mas
--                 sem a mesma linha: a tela avisa e a pessoa confirma que não é repetido.
--   - api.ap_update_bill passa a aceitar também a linha digitável e o código de barras (corrigir a linha lida errado),
--     recusando com CAP-409 a linha que já está em outro boleto. O resto continua igual (trava otimista).
--   - Leitura pela IA ajustável pelo dono, sem deploy (pedido do dono: "nao precisa ser haiku pode ser em outro
--     modelo" e "mudar limite"): mkt.ap_settings (uma linha só) guarda o modelo, de uma lista fechada, e o teto de
--     leituras por dia. api.ap_ai_settings() lê e api.ap_set_ai_settings(p) grava, os dois só para quem confere (o
--     dono). api.ap_ai_ticket passa a usar esse teto e a devolver o modelo para a função da Vercel. O limite em dólar
--     continua no Console da Anthropic, fora do app. Padrão: Sonnet 5.5 e 300 por dia.
-- Risco: baixo. Uma tabela de configuração nova, funções novas e a edição ganha dois campos; o que existe só muda
-- o teto de leituras, que passa a vir da configuração (com o mesmo 300 de antes como padrão).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_check_duplicate(jsonb), api.ap_ai_settings(), api.ap_set_ai_settings(jsonb);
--   drop table mkt.ap_settings;
--   reaplicar api.ap_update_bill de 20261208120000_contas_a_pagar.sql;
--   reaplicar api.ap_ai_ticket de 20261208180000_contas_foto_e_anexo.sql;
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_check_duplicate('{"amount_cents": 100, "due_on": "2026-12-19"}');
--   select api.ap_ai_settings();

create or replace function api.ap_check_duplicate(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_barcode text := nullif(regexp_replace(coalesce(p->>'barcode', ''), '\D', '', 'g'), '');
  v_linha text := nullif(regexp_replace(coalesce(p->>'digitable_line', ''), '\D', '', 'g'), '');
  v_doc text := nullif(regexp_replace(coalesce(p->>'beneficiary_doc', ''), '\D', '', 'g'), '');
  v_nome text := mkt.ap_name_key(p->>'beneficiary');
  v_valor bigint;
  v_venc date;
  v_igual text;
  v_parecidos jsonb;
begin
  if not authz.can('edit_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  begin
    v_valor := nullif(p->>'amount_cents', '')::bigint;
    v_venc := nullif(p->>'due_on', '')::date;
  exception
    when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
         or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  select b.code into v_igual
    from mkt.ap_bills b
   where (v_barcode is not null and b.barcode = v_barcode)
      or (v_linha is not null and b.digitable_line = v_linha)
   order by b.created_at
   limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'beneficiary', x.beneficiary,
                                               'amount_cents', x.amount_cents, 'due_on', x.due_on,
                                               'payment_status', x.payment_status) order by x.created_at), '[]')
    into v_parecidos
    from (select b.* from mkt.ap_bills b
           where v_valor is not null and v_venc is not null
             and b.amount_cents = v_valor and b.due_on = v_venc
             and (v_igual is null or b.code <> v_igual)
             -- Mesmo beneficiário: o mesmo CNPJ; sem CNPJ de um dos lados, o mesmo nome; sem nada lido, basta
             -- valor e vencimento (a pessoa confere).
             and ((v_doc is not null and b.beneficiary_doc = v_doc)
                  or (v_nome is not null and mkt.ap_name_key(b.beneficiary) = v_nome
                      and (v_doc is null or b.beneficiary_doc is null))
                  or (v_doc is null and v_nome is null))
           order by b.created_at desc
           limit 5) x;
  return jsonb_build_object('same', v_igual, 'similar', v_parecidos);
end $$;

revoke all on function api.ap_check_duplicate(jsonb) from public, anon;
grant execute on function api.ap_check_duplicate(jsonb) to authenticated;

create or replace function api.ap_update_bill(p_id uuid, p jsonb, p_updated_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  atual mkt.ap_bills;
  b mkt.ap_bills;
  v_dup text;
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
  b := mkt.ap_parse_bill(coalesce(p, '{}') - 'file_path', atual);
  -- A linha corrigida não pode ser a de outro boleto.
  select x.code into v_dup from mkt.ap_bills x
   where x.id <> p_id
     and ((b.barcode is not null and x.barcode = b.barcode)
          or (b.digitable_line is not null and x.digitable_line = b.digitable_line))
   limit 1;
  if v_dup is not null then
    raise sqlstate 'PT409' using message = 'CAP-409', detail = v_dup;
  end if;
  begin
    update mkt.ap_bills
       set company = b.company, category = b.category, beneficiary = b.beneficiary,
           beneficiary_doc = b.beneficiary_doc, description = b.description, competence_on = b.competence_on,
           due_on = b.due_on, amount_cents = b.amount_cents, barcode = b.barcode, digitable_line = b.digitable_line,
           notes = b.notes, system_status = b.system_status
     where id = p_id
    returning * into b;
  exception
    when check_violation or not_null_violation then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
    when unique_violation then
      raise sqlstate 'PT409' using message = 'CAP-409';
  end;
  return jsonb_build_object('id', b.id, 'code', b.code, 'updated_at', b.updated_at);
end $$;

-- ---------- Leitura pela IA: modelo e teto do dia ----------

create table if not exists mkt.ap_settings (
  id uuid primary key default gen_random_uuid(),
  is_singleton boolean not null default true unique check (is_singleton),
  ai_model text not null default 'claude-sonnet-5-5'
    check (ai_model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  ai_daily_cap integer not null default 300 check (ai_daily_cap between 0 and 2000),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table mkt.ap_settings enable row level security;
create or replace trigger ap_settings_updated_at before update on mkt.ap_settings
  for each row execute function private.set_updated_at();
drop policy if exists ap_settings_read on mkt.ap_settings;
create policy ap_settings_read on mkt.ap_settings
  for select to authenticated using ((select authz.can('review_payables')));
insert into mkt.ap_settings (is_singleton) values (true) on conflict (is_singleton) do nothing;

create or replace function api.ap_ai_settings() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  c mkt.ap_settings;
  v_hoje int;
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  select * into c from mkt.ap_settings limit 1;
  select count(*) into v_hoje from mkt.ap_ai_reads r
   where r.created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');
  return jsonb_build_object('model', coalesce(c.ai_model, 'claude-sonnet-5-5'),
                            'daily_cap', coalesce(c.ai_daily_cap, 300), 'today', v_hoje,
                            'updated_at', c.updated_at);
end $$;

create or replace function api.ap_set_ai_settings(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not authz.can('review_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  begin
    insert into mkt.ap_settings (is_singleton, ai_model, ai_daily_cap, updated_by)
    values (true, coalesce(p->>'model', 'claude-sonnet-5-5'), coalesce((p->>'daily_cap')::int, 300), auth.uid())
    on conflict (is_singleton) do update
      set ai_model = coalesce(p->>'model', mkt.ap_settings.ai_model),
          ai_daily_cap = coalesce((p->>'daily_cap')::int, mkt.ap_settings.ai_daily_cap),
          updated_by = auth.uid();
  exception
    when check_violation or invalid_text_representation or numeric_value_out_of_range then
      raise sqlstate 'PT422' using message = 'CAP-422', detail = 'field';
  end;
  return api.ap_ai_settings();
end $$;

-- A licença de antes, com o teto e o modelo vindos da configuração do dono.
create or replace function api.ap_ai_ticket(p_kind text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_hoje int;
  c mkt.ap_settings;
begin
  if not (authz.can('edit_payables') or authz.can('review_payables')) then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if p_kind is null or p_kind not in ('boleto', 'comprovante') then
    raise sqlstate 'PT422' using message = 'CAP-422', detail = 'kind';
  end if;
  select * into c from mkt.ap_settings limit 1;
  select count(*) into v_hoje from mkt.ap_ai_reads r
   where r.created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');
  if v_hoje >= coalesce(c.ai_daily_cap, 300) then
    raise sqlstate 'PT429' using message = 'CAP-429';
  end if;
  insert into mkt.ap_ai_reads (kind, created_by) values (p_kind, auth.uid());
  return jsonb_build_object('ok', true, 'today', v_hoje + 1, 'model', coalesce(c.ai_model, 'claude-sonnet-5-5'));
end $$;

revoke all on function api.ap_ai_settings(), api.ap_set_ai_settings(jsonb) from public, anon;
grant execute on function api.ap_ai_settings(), api.ap_set_ai_settings(jsonb) to authenticated;
