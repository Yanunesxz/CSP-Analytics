-- Migração 18 · Instagram no banco: o gasto da Meta por posicionamento (Instagram, Facebook...) e a tela Instagram
--   (docs/dados/metricas.md, seções 4.8 e 6.6; docs/dados/integracoes.md, seções 4 e 6; decisão 0048)
--
-- O que faz:
--   - cria mkt.ad_placement_daily: o gasto, as impressões e os cliques de cada conta de anúncio por dia e por
--     plataforma de veiculação da Meta (publisher_platform: instagram, facebook, audience_network, messenger, threads,
--     whatsapp, other), lido do relatório da conta com o recorte por plataforma (decisão 0048). É a única forma de
--     saber quanto do gasto da Meta vai para o Instagram: a campanha pode rodar nos dois;
--   - cria ingest.replace_placement_day: o worker troca o dia inteiro de uma conta (grava o que leu, apaga o que não
--     veio), como a ingest.replace_day faz no gasto por campanha;
--   - cria mkt.v_ig_media_latest (o retrato mais recente de cada post) e api.kpi_instagram (IG1 a IG11), com o bloco
--     "ads": o investimento da Meta no período por plataforma de veiculação e quanto dele foi no Instagram;
--   - a api.kpi_overview passa a devolver o alcance do Instagram (VG9, instagram_reach_sum): a função de antes vira
--     mkt.kpi_overview_base, sem mudança, e a api.kpi_overview nova a chama e acrescenta a chave.
-- Risco: baixo. Uma tabela nova (RLS ligada, só leitura para quem tem view_numbers), uma função de gravação só do
--   worker e funções de leitura (security invoker: a RLS das tabelas vale). A api.kpi_overview devolve o mesmo de
--   antes mais uma chave.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_overview(jsonb);
--   alter function mkt.kpi_overview_base(jsonb) rename to kpi_overview;
--   alter function mkt.kpi_overview(jsonb) set schema api;
--   drop function api.kpi_instagram(jsonb), mkt.ig_numbers(uuid, mkt.period_window, boolean), mkt.ig_covered(uuid);
--   drop view mkt.v_ig_media_latest;
--   drop function ingest.replace_placement_day(uuid, text, date, jsonb),
--     private.ingest_ad_placement_daily(jsonb, text, text, uuid);
--   drop table mkt.ad_placement_daily;
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_instagram('{"brand": "cs", "period": "this_month"}');
--   select api.kpi_overview('{"period": "this_month"}') -> 'instagram_reach_sum';

-- ---------- Gasto da Meta por plataforma de veiculação ----------

create table if not exists mkt.ad_placement_daily (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null,
  brand_id uuid not null,
  platform mkt.platform not null,
  metric_on date not null,
  publisher_platform text not null check (publisher_platform in ('instagram', 'facebook', 'audience_network',
                                                                 'messenger', 'threads', 'whatsapp', 'other')),
  spend_cents bigint not null check (spend_cents >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  fetched_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  unique (ad_account_id, metric_on, publisher_platform),
  foreign key (ad_account_id, brand_id, platform) references mkt.ad_accounts (id, brand_id, platform)
);
alter table mkt.ad_placement_daily enable row level security;
create index if not exists ad_placement_daily_brand_day on mkt.ad_placement_daily (brand_id, metric_on);

create or replace trigger ad_placement_daily_updated_at before update on mkt.ad_placement_daily
  for each row execute function private.set_updated_at();

drop policy if exists ad_placement_daily_read on mkt.ad_placement_daily;
create policy ad_placement_daily_read on mkt.ad_placement_daily
  for select to authenticated using ((select authz.can('view_numbers')));
drop policy if exists ad_placement_daily_worker_read on mkt.ad_placement_daily;
create policy ad_placement_daily_worker_read on mkt.ad_placement_daily
  for select to mkt_worker using (true);
grant select on mkt.ad_placement_daily to mkt_worker;

-- Uma linha: conta cadastrada da Meta, dia e plataforma de veiculação.
create or replace function private.ingest_ad_placement_daily(p_row jsonb, p_connector text, p_job text,
                                                             p_brand_id uuid, out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  x jsonb := coalesce(p_row -> 'values', '{}'::jsonb);
  v_account mkt.ad_accounts;
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'ad_placement_daily',
            array['account_external_id', 'metric_on', 'publisher_platform'],
            array['spend_cents', 'impressions', 'clicks'],
            array['key.account_external_id', 'key.metric_on', 'key.publisher_platform', 'values.spend_cents']);
  if code is not null then
    return;
  end if;
  select a.* into v_account from mkt.ad_accounts a
   where a.source = 'meta_ads' and a.external_id = p_row #>> '{key,account_external_id}';
  if not found then
    code := 'NOT_REGISTERED';
    return;
  end if;
  insert into mkt.ad_placement_daily as d (ad_account_id, brand_id, platform, metric_on, publisher_platform,
                                           spend_cents, impressions, clicks, fetched_at)
  values (v_account.id, v_account.brand_id, v_account.platform, (p_row #>> '{key,metric_on}')::date,
          p_row #>> '{key,publisher_platform}', (x ->> 'spend_cents')::bigint,
          coalesce((x ->> 'impressions')::bigint, 0), coalesce((x ->> 'clicks')::bigint, 0),
          coalesce((p_row ->> 'fetched_at')::timestamptz, now()))
  on conflict (ad_account_id, metric_on, publisher_platform) do update
     set spend_cents = excluded.spend_cents, impressions = excluded.impressions, clicks = excluded.clicks,
         fetched_at = excluded.fetched_at;
end $$;

-- A releitura troca o dia inteiro da conta (decisão 0035): grava as linhas lidas e apaga as plataformas do mesmo dia e
-- da mesma conta que não vieram. Só a rodada da Meta em andamento; linha de outro dia ou de outra conta recusa o lote.
create or replace function ingest.replace_placement_day(p_run_id uuid, p_account_external_id text, p_metric_on date,
                                                        p_rows jsonb)
returns table (item integer, code text, is_refused boolean)
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_connector text;
  v_job text;
  v_scope uuid;
  v_deleted integer := 0;
begin
  if session_user::text <> 'mkt_worker' then
    raise sqlstate 'PT403' using message = 'ING-403';
  end if;
  select k.code, s.job into v_connector, v_job
    from mkt.sync_runs s join mkt.connectors k on k.id = s.connector_id
   where s.id = p_run_id and s.status = 'running';
  if not found then
    raise sqlstate 'PT422' using message = 'ING-422', detail = 'run';
  end if;
  if v_connector <> 'meta' or v_job = 'csv_import' then
    raise sqlstate 'PT422' using message = 'ING-422', detail = 'connector';
  end if;
  if p_metric_on is null or p_account_external_id is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise sqlstate 'PT422' using message = 'ING-422', detail = 'rows';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) e
              where jsonb_typeof(e.value) <> 'object'
                 or (e.value #>> '{key,metric_on}') is distinct from to_char(p_metric_on, 'YYYY-MM-DD')
                 or (e.value #>> '{key,account_external_id}') is distinct from p_account_external_id) then
    raise sqlstate 'PT422' using message = 'ING-422', detail = 'scope';
  end if;
  select a.id into v_scope from mkt.ad_accounts a
   where a.source = 'meta_ads' and a.external_id = p_account_external_id;

  return query select * from private.ingest_batch(p_run_id, p_rows, array['meta'],
                                                  'private.ingest_ad_placement_daily');
  delete from mkt.ad_placement_daily d
   where d.ad_account_id = v_scope and d.metric_on = p_metric_on
     and not exists (select 1 from jsonb_array_elements(p_rows) e
                      where e.value #>> '{key,publisher_platform}' = d.publisher_platform);
  get diagnostics v_deleted = row_count;
  if v_deleted > 0 then
    update mkt.sync_runs s set rows_deleted = s.rows_deleted + v_deleted where s.id = p_run_id;
  end if;
end $$;

revoke all on function private.ingest_ad_placement_daily(jsonb, text, text, uuid) from public, anon, authenticated;
revoke all on function ingest.replace_placement_day(uuid, text, date, jsonb) from public, anon, authenticated;
grant execute on function ingest.replace_placement_day(uuid, text, date, jsonb) to mkt_worker;

-- ---------- Instagram: o retrato mais recente de cada post (metricas.md, seção 4.8) ----------

-- Base do Instagram (metricas.md, seção 2.3): o conector já trouxe dado e o perfil ativo da marca já foi lido.
create or replace function mkt.ig_covered(p_brand_id uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select mkt.source_covered('instagram')
     and exists (select 1 from mkt.ig_accounts a
                  where a.is_active and a.first_read_at is not null
                    and (p_brand_id is null or a.brand_id = p_brand_id))
$$;

create or replace view mkt.v_ig_media_latest with (security_invoker = true) as
select distinct on (d.ig_media_id)
       m.id as ig_media_id, m.ig_account_id, m.brand_id, m.external_id, m.media_type, m.published_at,
       m.caption_excerpt, m.permalink, d.captured_on, d.reach, d.views, d.likes, d.comments, d.saves, d.shares,
       d.total_interactions
  from mkt.ig_media m
  join mkt.ig_media_daily d on d.ig_media_id = m.id
 order by d.ig_media_id, d.captured_on desc;

-- Os números de um perfil (ou dos perfis de "As duas") numa janela, seção 4.8: seguidores = o último não nulo; saldo =
-- ele − o último não nulo antes da janela (ou o primeiro dela); alcance, visualizações e interações = soma dos dias
-- (0 com base e sem linha, N4); salvos e posts dos posts publicados na janela.
create or replace function mkt.ig_numbers(p_brand_id uuid, w mkt.period_window, p_compare boolean) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  with
  dia as materialized (
    select d.metric_on, sum(d.followers_count) as followers, sum(d.reach) as reach, sum(d.views) as views,
           sum(d.total_interactions) as interactions
      from mkt.ig_account_daily d
      join mkt.ig_accounts a on a.id = d.ig_account_id and a.is_active
     where (p_brand_id is null or d.brand_id = p_brand_id)
       and d.metric_on < upper(w.current_window)
     group by d.metric_on
  ),
  janelas as (
    select 'cur' as k, w.current_window as r
    union all select 'cc', w.comparable_current
    union all select 'cp', w.comparable_previous
  ),
  somas as (
    select j.k,
           case when j.r is null then null else coalesce(sum(x.reach), 0) end as reach,
           case when j.r is null then null else coalesce(sum(x.views), 0) end as views,
           case when j.r is null then null else coalesce(sum(x.interactions), 0) end as interactions,
           (select f.followers from dia f where f.followers is not null and f.metric_on <@ j.r
             order by f.metric_on desc limit 1) as followers_last,
           coalesce((select f.followers from dia f where f.followers is not null and f.metric_on < lower(j.r)
                      order by f.metric_on desc limit 1),
                    (select f.followers from dia f where f.followers is not null and f.metric_on <@ j.r
                      order by f.metric_on limit 1)) as followers_base,
           case when j.r is null then null else
             (select coalesce(sum(p.saves), 0) from mkt.v_ig_media_latest p
                join mkt.ig_accounts a on a.id = p.ig_account_id and a.is_active
               where (p_brand_id is null or p.brand_id = p_brand_id)
                 and (p.published_at at time zone 'America/Sao_Paulo')::date <@ j.r) end as saves,
           case when j.r is null then null else
             (select count(*) from mkt.ig_media p
                join mkt.ig_accounts a on a.id = p.ig_account_id and a.is_active
               where (p_brand_id is null or p.brand_id = p_brand_id)
                 and (p.published_at at time zone 'America/Sao_Paulo')::date <@ j.r) end as posts
      from janelas j
      left join dia x on j.r is not null and x.metric_on <@ j.r
     group by j.k, j.r
  ),
  s as (
    select max(reach) filter (where k = 'cur') as reach_cur, max(reach) filter (where k = 'cc') as reach_cc,
           max(reach) filter (where k = 'cp') as reach_cp,
           max(views) filter (where k = 'cur') as views_cur, max(views) filter (where k = 'cc') as views_cc,
           max(views) filter (where k = 'cp') as views_cp,
           max(interactions) filter (where k = 'cur') as int_cur, max(interactions) filter (where k = 'cc') as int_cc,
           max(interactions) filter (where k = 'cp') as int_cp,
           max(followers_last) filter (where k = 'cur') as followers,
           max(followers_last - followers_base) filter (where k = 'cur') as change_cur,
           max(followers_last - followers_base) filter (where k = 'cc') as change_cc,
           max(followers_last - followers_base) filter (where k = 'cp') as change_cp,
           max(saves) filter (where k = 'cur') as saves_cur, max(saves) filter (where k = 'cc') as saves_cc,
           max(saves) filter (where k = 'cp') as saves_cp,
           max(posts) filter (where k = 'cur') as posts
      from somas
  )
  select jsonb_build_object(
    'followers', s.followers,
    'followers_change', mkt.metric(s.change_cur, s.change_cc, s.change_cp, p_compare),
    'reach_sum', mkt.metric(s.reach_cur, s.reach_cc, s.reach_cp, p_compare),
    'views', mkt.metric(s.views_cur, s.views_cc, s.views_cp, p_compare),
    'interactions', mkt.metric(s.int_cur, s.int_cc, s.int_cp, p_compare),
    'interaction_rate', mkt.metric(mkt.ratio(s.int_cur, s.reach_cur), mkt.ratio(s.int_cc, s.reach_cc),
                                   mkt.ratio(s.int_cp, s.reach_cp), p_compare, 'fraction'),
    'saves', mkt.metric(s.saves_cur, s.saves_cc, s.saves_cp, p_compare),
    'posts_count', s.posts)
    from s
$$;

-- ---------- Tela Instagram: api.kpi_instagram (metricas.md, seção 6.6) ----------

-- Um perfil por marca do recorte ("As duas" traz as duas; a sem perfil lido vem com covered falso e números nulos),
-- seguidores e alcance por dia, os posts do período (até 200) e, no bloco ads, o investimento da Meta no período por
-- plataforma de veiculação (decisão 0048), com a comparação nos dias completos da Meta.
create or replace function api.kpi_instagram(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f         mkt.kpi_filters;
  w         mkt.period_window;
  wa        mkt.period_window;
  v_ig      boolean;
  v_ads     boolean;
  v_nulo    jsonb;
  v_profiles jsonb;
  v_daily   jsonb;
  v_posts   jsonb;
  v_total   integer;
  v_ads_j   jsonb;
begin
  -- Permissão antes de tudo: quem não pode recebe KPI-403, nunca KPI-400 nem um 0 da RLS.
  if not (authz.can('view_numbers') and authz.can('view_connectors')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  f := mkt.parse_filters(p_filters);
  w := mkt.period_window(f.period, mkt.complete_through('instagram'));
  wa := mkt.period_window(f.period, mkt.complete_through('meta'));
  v_ig := mkt.ig_covered(f.brand_id);
  v_ads := mkt.ads_covered(f.brand_id, 'meta')
           and exists (select 1 from mkt.ad_placement_daily p
                        where p.platform = 'meta' and (f.brand_id is null or p.brand_id = f.brand_id));
  v_nulo := mkt.metric(null, null, null, f.compare);

  -- IG1 a IG7: um perfil por marca.
  select coalesce(jsonb_agg(
           jsonb_build_object('brand', b.code, 'covered', mkt.ig_covered(b.id),
                              'username', (select string_agg(a.username, ', ' order by a.username)
                                             from mkt.ig_accounts a where a.brand_id = b.id and a.is_active))
           || case when mkt.ig_covered(b.id) then mkt.ig_numbers(b.id, w, f.compare)
                   else jsonb_build_object('followers', null, 'followers_change', v_nulo, 'reach_sum', v_nulo,
                                           'views', v_nulo, 'interactions', v_nulo,
                                           'interaction_rate', mkt.metric(null, null, null, f.compare, 'fraction'),
                                           'saves', v_nulo, 'posts_count', null) end
           order by b.code collate "C"), '[]')
    into v_profiles
    from mkt.brands b
   where f.brand_id is null or b.id = f.brand_id;

  -- IG8 e IG9: o valor do dia, nulo sem linha (retrato, N13).
  select coalesce(jsonb_agg(jsonb_build_object('brand', b.code, 'metric_on', d::date,
                                               'followers', x.followers, 'reach', x.reach)
                            order by b.code collate "C", d), '[]')
    into v_daily
    from mkt.brands b
    cross join generate_series(lower(w.current_window), upper(w.current_window) - 1, interval '1 day') d
    left join lateral (
      select sum(i.followers_count) as followers, sum(i.reach) as reach
        from mkt.ig_account_daily i join mkt.ig_accounts a on a.id = i.ig_account_id and a.is_active
       where i.brand_id = b.id and i.metric_on = d::date
      having count(*) > 0) x on true
   where (f.brand_id is null or b.id = f.brand_id) and mkt.ig_covered(b.id);

  -- IG10: os posts do período, do maior alcance para o menor, até 200.
  select count(*)::integer,
         coalesce(jsonb_agg(p.j order by p.reach desc nulls last, p.published_at desc)
                    filter (where p.n <= 200), '[]')
    into v_total, v_posts
    from (select l.reach, l.published_at,
                 row_number() over (order by l.reach desc nulls last, l.published_at desc) as n,
                 jsonb_build_object(
                   'brand', b.code, 'external_id', l.external_id, 'media_type', l.media_type,
                   'published_at', l.published_at, 'caption_excerpt', l.caption_excerpt, 'permalink', l.permalink,
                   'reach', l.reach, 'views', l.views, 'likes', l.likes, 'comments', l.comments, 'saves', l.saves,
                   'shares', l.shares, 'interactions', l.total_interactions,
                   'interaction_rate', mkt.round_as(mkt.ratio(l.total_interactions, l.reach), 'fraction')) as j
            from mkt.v_ig_media_latest l
            join mkt.ig_accounts a on a.id = l.ig_account_id and a.is_active
            join mkt.brands b on b.id = l.brand_id
           where (f.brand_id is null or l.brand_id = f.brand_id) and mkt.ig_covered(l.brand_id)
             and (l.published_at at time zone 'America/Sao_Paulo')::date <@ w.current_window) p;

  -- Anúncios: o gasto da Meta por plataforma de veiculação, no período (decisão 0048).
  if v_ads then
    with
    g as materialized (
      select p.metric_on, p.publisher_platform, p.spend_cents, p.impressions, p.clicks
        from mkt.ad_placement_daily p
       where p.platform = 'meta' and (f.brand_id is null or p.brand_id = f.brand_id)
         and p.metric_on between lower(wa.previous_window) and upper(wa.current_window) - 1
    ),
    tot as (
      select coalesce(sum(spend_cents) filter (where metric_on <@ wa.current_window), 0) as cur,
             case when wa.comparable_current is not null
                  then coalesce(sum(spend_cents) filter (where metric_on <@ wa.comparable_current), 0) end as cc,
             case when wa.comparable_previous is not null
                  then coalesce(sum(spend_cents) filter (where metric_on <@ wa.comparable_previous), 0) end as cp
        from g
    ),
    por as (
      select l.pp,
             coalesce(sum(g.spend_cents) filter (where g.metric_on <@ wa.current_window), 0) as cur,
             case when wa.comparable_current is not null
                  then coalesce(sum(g.spend_cents) filter (where g.metric_on <@ wa.comparable_current), 0) end as cc,
             case when wa.comparable_previous is not null
                  then coalesce(sum(g.spend_cents) filter (where g.metric_on <@ wa.comparable_previous), 0) end as cp,
             coalesce(sum(g.impressions) filter (where g.metric_on <@ wa.current_window), 0) as impressions,
             coalesce(sum(g.clicks) filter (where g.metric_on <@ wa.current_window), 0) as clicks
        from (select distinct publisher_platform as pp from g
              union select 'instagram' union select 'facebook') l
        left join g on g.publisher_platform = l.pp
       group by l.pp
    )
    select jsonb_build_object(
      'covered', true,
      'investment', mkt.metric(t.cur, t.cc, t.cp, f.compare, 'money'),
      'instagram_investment', (select mkt.metric(p.cur, p.cc, p.cp, f.compare, 'money')
                                 from por p where p.pp = 'instagram'),
      'instagram_share', (select mkt.round_as(mkt.ratio(p.cur, t.cur), 'fraction') from por p where p.pp = 'instagram'),
      'by_placement', (select coalesce(jsonb_agg(jsonb_build_object(
                                'publisher_platform', p.pp,
                                'investment', mkt.metric(p.cur, p.cc, p.cp, f.compare, 'money'),
                                'impressions', p.impressions, 'clicks', p.clicks,
                                'share', mkt.round_as(mkt.ratio(p.cur, t.cur), 'fraction'))
                              order by p.cur desc, p.pp collate "C"), '[]')
                         from por p where p.cur > 0 or p.pp in ('instagram', 'facebook')),
      'complete_through_on', mkt.complete_through('meta'))
      into v_ads_j
      from tot t;
  else
    v_ads_j := jsonb_build_object('covered', false,
                                  'investment', mkt.metric(null, null, null, f.compare, 'money'),
                                  'instagram_investment', mkt.metric(null, null, null, f.compare, 'money'),
                                  'instagram_share', null, 'by_placement', '[]'::jsonb,
                                  'complete_through_on', null);
  end if;

  return jsonb_build_object(
    'period', mkt.period_json(w),
    'coverage', jsonb_build_object('instagram', v_ig, 'ads', v_ads),
    'has_data', v_ig or v_ads,
    'profiles', v_profiles,
    'daily', v_daily,
    'posts', v_posts,
    'posts_total', coalesce(v_total, 0),
    'ads', v_ads_j,
    'source', (
      select jsonb_build_object('last_success_at', c.last_success_at,
                                'complete_through_on', mkt.complete_through('instagram'),
                                'covered', v_ig,
                                'status', case
                                  when c.setup_state = 'disabled' then 'disabled'
                                  when c.last_success_at is null then 'not_connected'
                                  when c.last_success_at < mkt.now() - make_interval(
                                         mins => c.expected_every_minutes + c.late_tolerance_minutes) then 'late'
                                  else 'ok' end)
        from mkt.connectors c where c.code = 'instagram'));
end $$;

-- ---------- Visão geral: o alcance do Instagram (VG9) ----------

-- A api.kpi_overview de antes vira mkt.kpi_overview_base, sem mudar uma linha; a nova chama a base (que confere a
-- permissão e os filtros) e acrescenta instagram_reach_sum: o alcance somado dos dias dos perfis lidos, com os dias
-- completos do Instagram. Sem perfil lido, nulo ("Sem dados"). A Visão geral também tem dado só com o Instagram.
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'mkt' and p.proname = 'kpi_overview_base') then
    alter function api.kpi_overview(jsonb) set schema mkt;
    alter function mkt.kpi_overview(jsonb) rename to kpi_overview_base;
  end if;
end $$;

create or replace function api.kpi_overview(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_r  jsonb := mkt.kpi_overview_base(p_filters);
  f    mkt.kpi_filters := mkt.parse_filters(p_filters);
  w    mkt.period_window := mkt.period_window(f.period, mkt.complete_through('instagram'));
  v_ig boolean := mkt.ig_covered(f.brand_id);
begin
  return v_r || jsonb_build_object(
    'instagram_reach_sum', case when v_ig then mkt.ig_numbers(f.brand_id, w, f.compare) -> 'reach_sum'
                                else mkt.metric(null, null, null, f.compare) end,
    'coverage', coalesce(v_r -> 'coverage', '{}'::jsonb) || jsonb_build_object('instagram', v_ig),
    'has_data', coalesce((v_r ->> 'has_data')::boolean, false) or v_ig);
end $$;

-- ---------- Quem executa ----------

revoke all on mkt.v_ig_media_latest from public, anon;
grant select on mkt.v_ig_media_latest to authenticated;
revoke all on function mkt.ig_numbers(uuid, mkt.period_window, boolean), mkt.kpi_overview_base(jsonb),
  api.kpi_instagram(jsonb), api.kpi_overview(jsonb) from public, anon;
grant execute on function mkt.ig_numbers(uuid, mkt.period_window, boolean), mkt.kpi_overview_base(jsonb),
  api.kpi_instagram(jsonb), api.kpi_overview(jsonb) to authenticated;
grant execute on function mkt.ig_covered(uuid) to authenticated, mkt_worker, mkt_executor;
