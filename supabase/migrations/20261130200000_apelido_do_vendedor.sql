-- Migração 19 · Apelido do vendedor: o dono dá um nome a cada código REP- (decisão 0046), para o top vendedores do
--   Resumo dizer quem é quem sem trazer o nome do CRM
--
-- O que faz:
--   - Cria mkt.sales_rep_nicknames (um apelido por representante, apagado junto com ele), com RLS: lê quem vê os
--     números; grava só pela função abaixo.
--   - Põe "name_sales_reps" na lista fechada de ações (mkt.app_action) e dá só ao dono, sem o segundo fator (não mexe
--     em dinheiro, acesso nem conta de anúncio).
--   - mkt.sales_rep_kind(external_id): o tipo do vendedor, pela regra do dono: quem tem login no CRM (veio de usuarios,
--     com external_id) é vendedora interna (internal_seller); quem só aparece pelo login do app é representante
--     (field_rep).
--   - api.list_sales_reps(): cada vendedor com o código, o tipo, o e os pedidos enviados nos últimos 90 dias, quem mais vendeu primeiro. Para quem vê os números.
--   - api.set_sales_rep_nickname(code, nickname): grava, troca ou apaga (vazio) o apelido. Até 40 letras, sem e-mail,
--     telefone ou documento (mkt.has_personal_data). Só com name_sales_reps.
-- Risco: baixo. Tabela nova e duas funções; nada que já existe muda de comportamento.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.set_sales_rep_nickname(text, text), api.list_sales_reps(), mkt.sales_rep_kind(text);
--   drop table mkt.sales_rep_nicknames;
--   delete from mkt.role_permissions where action = 'name_sales_reps';
--   alter domain mkt.app_action drop constraint app_action_check;
--   alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
--     'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
--     'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings'));
-- Conferir (como o dono, no SQL Editor):
--   select * from api.list_sales_reps();

alter domain mkt.app_action drop constraint app_action_check;
alter domain mkt.app_action add constraint app_action_check check (value in ('view_numbers', 'view_leads',
  'view_lead_personal_data', 'view_traffic', 'operate_traffic', 'approve_action', 'stop_all', 'configure_traffic',
  'view_connectors', 'retry_connector', 'manage_users', 'view_diagnostics', 'edit_settings', 'name_sales_reps'))
  not valid; -- rodada de novo depois de ações mais novas (migração 20261208120000), a mais nova troca o check em seguida

insert into mkt.role_permissions (role, action) values ('owner', 'name_sales_reps')
on conflict (role, action) do nothing;

create table if not exists mkt.sales_rep_nicknames (
  id uuid primary key default gen_random_uuid(),
  sales_rep_id uuid not null unique references mkt.sales_reps(id) on delete cascade,
  nickname text not null check (nickname = btrim(nickname) and length(nickname) between 1 and 40
                                and not mkt.has_personal_data(nickname)),
  updated_by uuid references mkt.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.sales_rep_nicknames enable row level security;

create or replace trigger sales_rep_nicknames_updated_at before update on mkt.sales_rep_nicknames
  for each row execute function private.set_updated_at();

drop policy if exists sales_rep_nicknames_read on mkt.sales_rep_nicknames;
create policy sales_rep_nicknames_read on mkt.sales_rep_nicknames
  for select to authenticated using ((select authz.can('view_numbers')));

create or replace function mkt.sales_rep_kind(p_external_id text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when p_external_id is not null then 'internal_seller' else 'field_rep' end
$$;

create or replace function api.list_sales_reps()
returns table (code text, kind text, nickname text, orders_90d bigint, orders_90d_cents bigint)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not authz.can('view_numbers') then
    raise sqlstate 'PT403' using message = 'REP-403';
  end if;
  return query
    select r.code, mkt.sales_rep_kind(r.external_id), n.nickname,
           count(o.id), coalesce(sum(o.total_cents), 0)::bigint
      from mkt.sales_reps r
      left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
      left join mkt.crm_orders o on o.sales_rep_id = r.id and o.status = 'sent'
                                 and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) > mkt.today() - 90
     group by r.id, r.code, r.external_id, n.nickname
     order by coalesce(sum(o.total_cents), 0) desc, n.nickname is null, r.code;
end $$;

create or replace function api.set_sales_rep_nickname(p_code text, p_nickname text)
returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_rep uuid;
  v_nome text := nullif(btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g')), '');
begin
  if not authz.can('name_sales_reps') then
    raise sqlstate 'PT403' using message = 'REP-403';
  end if;
  select r.id into v_rep from mkt.sales_reps r where r.code = btrim(p_code);
  if v_rep is null then
    raise sqlstate 'PT404' using message = 'REP-404';
  end if;
  if v_nome is not null and (length(v_nome) > 40 or mkt.has_personal_data(v_nome)) then
    raise sqlstate 'PT422' using message = 'REP-422';
  end if;
  if v_nome is null then
    delete from mkt.sales_rep_nicknames where sales_rep_id = v_rep;
  else
    insert into mkt.sales_rep_nicknames (sales_rep_id, nickname, updated_by)
    values (v_rep, v_nome, auth.uid())
    on conflict (sales_rep_id) do update set nickname = excluded.nickname, updated_by = excluded.updated_by;
  end if;
  return v_nome;
end $$;

revoke all on function api.list_sales_reps() from public, anon;
grant execute on function api.list_sales_reps() to authenticated;
revoke all on function api.set_sales_rep_nickname(text, text) from public, anon;
grant execute on function api.set_sales_rep_nickname(text, text) to authenticated;
