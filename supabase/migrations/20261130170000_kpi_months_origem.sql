-- Migração 17 · Mês a mês com a origem e o site: de onde vieram os interessados e os clientes novos de cada mês, e as
--   visitas do site pelo GA4 (docs/dados/metricas.md, seções 3.4 a 3.6, 5 e 6.1)
--
-- O que faz: troca a api.kpi_months. Cada mês ganha:
--   - by_origin: uma linha por origem (Meta Ads, que é Instagram e Facebook, TikTok, Google, site, busca orgânica,
--     assistente de IA, SDR, indicação, direto) com interessados, clientes novos, clientes novos de campanha e, nas
--     origens pagas, o gasto da plataforma e o custo por cliente novo dela. Só as origens com algum número no mês.
--     Nulo antes do primeiro dado do CSP 360 ("Sem dados").
--   - site: as visitas do site no mês (sessões do GA4) e por canal, das marcas com propriedade do GA4 lida. Nulo sem
--     GA4 ou antes do primeiro dia lido.
--   O resto do item é o mesmo da migração anterior.
-- Risco: baixo. Só troca uma função de leitura (security invoker: a RLS das tabelas vale); nada grava.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.kpi_months de 20261130150000_kpi_months.sql; -- do "create or replace" ao "end $$;"
-- Conferir (como o dono, no SQL Editor):
--   select jsonb_pretty(api.kpi_months('{}') -> 'months' -> 0);

create or replace function api.kpi_months(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f           mkt.kpi_filters;
  v_today     date;
  v_ads       boolean;
  v_crm       boolean;
  v_ads_since date;   -- primeiro dia com gasto lido no recorte
  v_crm_since date;   -- primeiro dia com lead ou 1º pedido na réplica
  v_first     date;   -- primeiro mês devolvido
  v_scope     text;
  v_site      boolean;
  v_site_since date;  -- primeiro dia com visita do GA4 lida no recorte
  v_r         jsonb;
begin
  -- Permissão antes de tudo, como a Visão geral: quem não pode recebe KPI-403.
  if not (authz.can('view_numbers') and authz.can('view_leads') and authz.can('view_traffic')
          and authz.can('view_connectors')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  f := mkt.parse_filters(p_filters);
  v_today := mkt.today();
  v_ads := mkt.ads_covered(f.brand_id, null);
  v_crm := mkt.source_covered('csp360');
  v_scope := case when f.brand_id is null then 'group' else 'brand' end;
  v_site := mkt.web_covered(f.brand_id, 'ga4_property');

  if v_ads then
    select min(d.metric_on) into v_ads_since
      from mkt.ad_campaign_daily d join mkt.campaigns c on c.id = d.campaign_id
     where f.brand_id is null or c.brand_id = f.brand_id;
  end if;
  if v_crm then
    select least((select min(l.created_on) from mkt.v_leads l
                   where f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null),
                 (select min(n.first_order_on) from mkt.v_new_customers n
                   where n.scope = v_scope and (f.brand_id is null or n.brand_id = f.brand_id)))
      into v_crm_since;
  end if;

  if v_site then
    select min(t.metric_on) into v_site_since
      from mkt.ga4_traffic_daily t
      join mkt.web_properties p on p.id = t.web_property_id and p.is_active
     where (f.brand_id is null or t.brand_id = f.brand_id) and mkt.web_covered(t.brand_id, 'ga4_property');
  end if;

  v_first := greatest(date_trunc('month', least(coalesce(v_ads_since, v_today), coalesce(v_crm_since, v_today),
                                                  coalesce(v_site_since, v_today)))::date,
                      (date_trunc('month', v_today) - interval '11 months')::date);

  with
  meses as (
    select m::date as inicio, least((m + interval '1 month')::date - 1, v_today) as fim,
           ((m + interval '1 month')::date - 1) > v_today as parcial
      from generate_series(v_first, date_trunc('month', v_today)::date, interval '1 month') m
  ),
  -- As linhas de cada mês: o total e, em "As duas", uma por marca.
  -- A marca sem conta de anúncio lida fica sem investimento ("Sem dados"), como na Visão geral.
  chaves(chave, brand_id, n_scope, ads_base) as (
    select null::text, f.brand_id, v_scope, v_ads
    union all
    select b.code::text, b.id, 'brand', mkt.ads_covered(b.id, null) from mkt.brands b where f.brand_id is null
  ),
  d as materialized (
    select d.metric_on, d.spend_cents, c.brand_id, c.platform::text as platform
      from mkt.ad_campaign_daily d join mkt.campaigns c on c.id = d.campaign_id
     where v_ads and d.metric_on >= v_first and (f.brand_id is null or c.brand_id = f.brand_id)
  ),
  ld as materialized (
    select l.created_on, l.brand_id, l.attributed_campaign_id, l.origin::text as origin
      from mkt.v_leads l
     where v_crm and l.created_on >= v_first
       and (f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null)
  ),
  nc as materialized (
    select n.scope, n.first_order_on, n.brand_id, k.brand_id as camp_brand_id, n.origin::text as origin
      from mkt.v_new_customers n
      left join mkt.campaigns k on k.id = n.attributed_campaign_id
     where v_crm and n.first_order_on >= v_first and (f.brand_id is null or n.brand_id = f.brand_id)
  ),
  ped as materialized (
    select mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) as sent_on, o.total_cents, o.brand_id
      from mkt.crm_orders o
     where v_crm and o.status = 'sent' and (f.brand_id is null or o.brand_id = f.brand_id)
       and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) >= v_first
  ),
  -- As visitas do site, das marcas com GA4 lido (as outras ficam fora, como no SEO e GEO).
  site as materialized (
    select c.metric_on, c.channel::text as channel, c.sessions
      from mkt.v_ga4_channel_daily c
      join mkt.web_properties p on p.id = c.web_property_id and p.is_active
     where v_site and c.metric_on >= v_first
       and (f.brand_id is null or c.brand_id = f.brand_id) and mkt.web_covered(c.brand_id, 'ga4_property')
  ),
  -- De onde vieram, só na linha do total (o recorte da marca já vale nela).
  origem as (
    select m.inicio, o.origin,
           (select count(*) from ld where ld.origin = o.origin and ld.created_on between m.inicio and m.fim) as leads,
           (select count(*) from nc where nc.scope = v_scope and nc.origin = o.origin
               and nc.first_order_on between m.inicio and m.fim) as novos,
           (select count(*) from nc where nc.scope = v_scope and nc.origin = o.origin and nc.camp_brand_id is not null
               and nc.first_order_on between m.inicio and m.fim) as novos_campanha,
           case when o.origin in ('meta', 'tiktok', 'google') and v_ads and m.fim >= v_ads_since then
             (select coalesce(sum(d.spend_cents), 0) from d
               where d.platform = o.origin and d.metric_on between m.inicio and m.fim) end as inv
      from meses m
      cross join unnest(array['meta', 'tiktok', 'google', 'site', 'organic', 'ai_assistant', 'sdr', 'referral',
                              'direct']) as o(origin)
     where v_crm and m.fim >= v_crm_since
  ),
  origem_mes as (
    select o.inicio,
           coalesce(jsonb_agg(jsonb_build_object(
             'origin', o.origin, 'leads', o.leads, 'new_customers', o.novos,
             'attributed_new_customers', o.novos_campanha, 'investment_cents', o.inv,
             'cost_per_new_customer_cents', round(mkt.ratio(o.inv, o.novos_campanha)))
             order by o.novos desc, o.leads desc, o.origin)
             filter (where o.leads > 0 or o.novos > 0 or coalesce(o.inv, 0) > 0), '[]') as linhas
      from origem o group by o.inicio
  ),
  site_mes as (
    select m.inicio,
           jsonb_build_object(
             'sessions', (select coalesce(sum(s.sessions), 0) from site s where s.metric_on between m.inicio and m.fim),
             'by_channel', (select coalesce(jsonb_agg(jsonb_build_object('channel', x.channel, 'sessions', x.sessions)
                                                      order by x.sessions desc, x.channel), '[]')
                              from (select s.channel, sum(s.sessions) as sessions from site s
                                     where s.metric_on between m.inicio and m.fim
                                     group by s.channel having sum(s.sessions) > 0) x)) as site
      from meses m
     where v_site and m.fim >= v_site_since
  ),
  conta as (
    select m.inicio, m.fim, m.parcial, k.chave,
           -- Sem base no mês inteiro: nulo ("Sem dados"); com base, 0 quando não houve nada.
           case when k.ads_base and m.fim >= v_ads_since then
             (select coalesce(sum(d.spend_cents), 0) from d
               where d.metric_on between m.inicio and m.fim
                 and (k.brand_id is null or d.brand_id = k.brand_id)) end as inv,
           case when v_crm and m.fim >= v_crm_since then
             (select count(*) from ld
               where ld.created_on between m.inicio and m.fim
                 and (k.brand_id is null or ld.brand_id = k.brand_id or ld.brand_id is null)) end as leads,
           case when v_crm and m.fim >= v_crm_since then
             (select count(*) from nc
               where nc.scope = k.n_scope and nc.first_order_on between m.inicio and m.fim
                 and (k.brand_id is null or nc.brand_id = k.brand_id)) end as novos,
           case when v_crm and m.fim >= v_crm_since then
             (select count(*) from nc
               where nc.scope = k.n_scope and nc.first_order_on between m.inicio and m.fim
                 and nc.camp_brand_id is not null
                 and (k.brand_id is null or nc.camp_brand_id = k.brand_id)) end as novos_campanha,
           case when v_crm and m.fim >= v_crm_since then
             (select count(*) from ped
               where ped.sent_on between m.inicio and m.fim
                 and (k.brand_id is null or ped.brand_id = k.brand_id)) end as pedidos,
           case when v_crm and m.fim >= v_crm_since then
             (select coalesce(sum(ped.total_cents), 0) from ped
               where ped.sent_on between m.inicio and m.fim
                 and (k.brand_id is null or ped.brand_id = k.brand_id)) end as pedidos_cents
      from meses m cross join chaves k
  ),
  item as (
    select c.inicio, c.chave,
           jsonb_build_object(
             'investment_cents', c.inv,
             'leads', c.leads,
             'new_customers', c.novos,
             'attributed_new_customers', c.novos_campanha,
             'cost_per_new_customer_cents', round(mkt.ratio(c.inv, c.novos_campanha)),
             'orders', c.pedidos,
             'orders_total_cents', c.pedidos_cents) as numeros,
           c.fim, c.parcial
      from conta c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'month', to_char(t.inicio, 'YYYY-MM'),
           'from', t.inicio,
           'to', t.fim,
           'is_partial', t.parcial)
           || t.numeros
           || jsonb_build_object('by_origin', (select om.linhas from origem_mes om where om.inicio = t.inicio),
                                 'site', (select sm.site from site_mes sm where sm.inicio = t.inicio))
           || jsonb_build_object('by_brand', (
                select coalesce(jsonb_agg(jsonb_build_object('brand', b.chave) || b.numeros
                                          order by b.chave collate "C"), '[]')
                  from item b where b.inicio = t.inicio and b.chave is not null))
         order by t.inicio desc), '[]')
    into v_r
    from item t where t.chave is null;

  return jsonb_build_object(
    'months', v_r,
    'coverage', jsonb_build_object('ads', v_ads, 'csp360', v_crm, 'ga4', v_site, 'ads_since', v_ads_since,
                                   'csp360_since', v_crm_since, 'ga4_since', v_site_since),
    'has_data', v_ads or v_crm or v_site,
    'updated_at', (select min(c.last_success_at) from mkt.connectors c
                    where c.code in ('meta', 'tiktok', 'google_ads', 'csp360') and c.first_success_at is not null));
end $$;

revoke all on function api.kpi_months(jsonb) from public, anon;
grant execute on function api.kpi_months(jsonb) to authenticated;
