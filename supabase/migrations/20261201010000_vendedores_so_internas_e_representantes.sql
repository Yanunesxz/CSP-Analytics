-- Migração · Só vendedoras internas e representantes na lista de vendedores (o dono: "tem que ser só o login dos
--   representantes")
--
-- O que faz: a 20261130230000 pôs com zero todo login ativo do CRM, e gestor, supervisor e atendimento apareciam em
--   "Quem mais vendeu" e em Configurações. Agora o zero vale só para quem tem o papel de vendedora interna ou de
--   representante no CRM; os outros logins (e o login de app sem pessoa no CRM) aparecem só quando venderam. Reaplica
--   api.kpi_months e api.list_sellers (esta, só com quem vendeu em 90 dias além das internas e dos representantes).
--   O Resumo mês a mês também passa a começar em agosto de 2026, quando começam os pedidos do grupo: os meses de
--   antes apareciam só com o gasto dos anúncios.
-- Risco: baixo. Só leitura.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.list_sellers de 20261130220000_tipo_e_nome_do_vendedor.sql;
--   reaplicar api.kpi_months de 20261201000000_kpi_months_faturado.sql;
-- Conferir (como o dono, no SQL Editor):
--   select kind, count(*) from api.list_sellers() group by 1;

create or replace function api.list_sellers()
returns table (code text, kind text, nickname text, name text, orders_90d bigint, orders_90d_cents bigint)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not authz.can('view_numbers') then
    raise sqlstate 'PT403' using message = 'REP-403';
  end if;
  return query
    select r.code, mkt.sales_rep_kind(r.external_id, r.crm_role), n.nickname, r.display_name,
           count(o.id), coalesce(sum(o.total_cents), 0)::bigint
      from mkt.sales_reps r
      left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
      left join mkt.crm_orders o on o.sales_rep_id = r.id and o.status = 'sent'
                                 and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) > mkt.today() - 90
     where (r.is_active and r.crm_role::text in ('internal_seller', 'field_rep')) or o.id is not null
     group by r.id, r.code, r.external_id, r.crm_role, n.nickname, r.display_name
     order by coalesce(sum(o.total_cents), 0) desc, n.nickname is null, r.code;
end $$;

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
  v_invoiced  boolean;  -- só os pedidos faturados (p_filters.order_kind = 'invoiced')
begin
  -- Permissão antes de tudo, como a Visão geral: quem não pode recebe KPI-403.
  if not (authz.can('view_numbers') and authz.can('view_leads') and authz.can('view_traffic')
          and authz.can('view_connectors')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  -- Enviado (padrão) ou faturado: só esta tela tem o seletor, então a chave sai antes do filtro comum.
  if coalesce(p_filters->>'order_kind', 'sent') not in ('sent', 'invoiced') then
    raise sqlstate 'PT400' using message = 'KPI-400';
  end if;
  v_invoiced := coalesce(p_filters->>'order_kind', 'sent') = 'invoiced';
  f := mkt.parse_filters(coalesce(p_filters, '{}') - 'order_kind');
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
                      (date_trunc('month', v_today) - interval '11 months')::date,
                      -- Os pedidos do grupo só existem desde agosto de 2026: antes disso, só gasto solto.
                      date '2026-08-01');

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
    select n.scope, n.first_order_on, n.brand_id, k.brand_id as camp_brand_id, n.origin::text as origin,
           n.first_order_id
      from mkt.v_new_customers n
      left join mkt.campaigns k on k.id = n.attributed_campaign_id
     where v_crm and n.first_order_on >= v_first and (f.brand_id is null or n.brand_id = f.brand_id)
  ),
  ped as materialized (
    select mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) as sent_on, o.total_cents, o.brand_id, o.id,
           o.customer_id, o.sales_rep_id
      from mkt.crm_orders o
     where v_crm and o.status = 'sent' and (not v_invoiced or o.is_invoiced)
       and (f.brand_id is null or o.brand_id = f.brand_id)
       and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) >= v_first
  ),
  -- A origem de cada cliente: a do primeiro contato, a mesma que dá o crédito do cliente novo (decisão 0031).
  cli_origem as materialized (
    select distinct on (n.customer_id) n.customer_id, n.origin::text as origin
      from mkt.v_new_customers n
     where v_crm and n.scope = v_scope and n.origin is not null
       and (f.brand_id is null or n.brand_id = f.brand_id)
     order by n.customer_id, n.first_order_at
  ),
  ped_origem as materialized (
    select p.sent_on, p.total_cents, co.origin
      from ped p join cli_origem co on co.customer_id = p.customer_id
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
               where d.platform = o.origin and d.metric_on between m.inicio and m.fim) end as inv,
           (select count(*) from ped_origem po where po.origin = o.origin
               and po.sent_on between m.inicio and m.fim) as pedidos,
           (select coalesce(sum(po.total_cents), 0) from ped_origem po where po.origin = o.origin
               and po.sent_on between m.inicio and m.fim) as pedidos_cents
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
             'cost_per_new_customer_cents', round(mkt.ratio(o.inv, o.novos_campanha)),
             'orders', o.pedidos, 'orders_total_cents', o.pedidos_cents,
             'return_on_ad_spend', round(mkt.ratio(o.pedidos_cents, o.inv), 2))
             order by o.pedidos_cents desc, o.novos desc, o.leads desc, o.origin)
             filter (where o.leads > 0 or o.novos > 0 or o.pedidos > 0 or coalesce(o.inv, 0) > 0), '[]') as linhas,
           -- Os anúncios somados (Meta, TikTok e Google); sem base de mídia no mês, nulo.
           case when bool_or(o.inv is not null) then jsonb_build_object(
             'investment_cents', sum(o.inv),
             'orders', sum(o.pedidos) filter (where o.origin in ('meta', 'tiktok', 'google')),
             'orders_total_cents', sum(o.pedidos_cents) filter (where o.origin in ('meta', 'tiktok', 'google')),
             'new_customers', sum(o.novos) filter (where o.origin in ('meta', 'tiktok', 'google')),
             'return_on_ad_spend', round(mkt.ratio(sum(o.pedidos_cents) filter (where o.origin in ('meta', 'tiktok',
                                                   'google')), sum(o.inv)), 2)) end as anuncios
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
  -- Quem vendeu: os pedidos enviados do mês por vendedor do app, separados em vendedora interna (pelo papel no CRM) e
  -- representante (o resto), todos por valor e, à parte, os pedidos sem vendedor. O 1º pedido de cliente novo segue o recorte do total (grupo em "As duas").
  vendedor as (
    select m.inicio, p.sales_rep_id, count(*) as pedidos, sum(p.total_cents) as pedidos_cents,
           count(*) filter (where exists (select 1 from nc where nc.scope = v_scope and nc.first_order_id = p.id))
             as novos_pedidos
      from meses m join ped p on p.sent_on between m.inicio and m.fim
     where m.fim >= v_crm_since
     group by m.inicio, p.sales_rep_id
  ),
  -- Toda vendedora interna e todo representante ativos (pelo papel no CRM) aparecem, com zero no mês sem pedido; os
  -- outros logins (gestor, supervisor, atendimento, login de app sem pessoa no CRM) só quando venderam no mês.
  vendedor_todos as (
    select * from vendedor
    union all
    select m.inicio, r.id, 0::bigint, 0::bigint, 0::bigint
      from meses m cross join mkt.sales_reps r
     where v_crm and m.fim >= v_crm_since and r.is_active
       and r.crm_role::text in ('internal_seller', 'field_rep')
       and not exists (select 1 from vendedor v where v.inicio = m.inicio and v.sales_rep_id = r.id)
  ),
  vendedor_rank as (
    select v.*, r.code, n.nickname, r.display_name,
           mkt.sales_rep_kind(r.external_id, r.crm_role) as kind
      from vendedor_todos v
      join mkt.sales_reps r on r.id = v.sales_rep_id
      left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
  ),
  vendedor_mes as (
    select m.inicio,
           (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'nickname', x.nickname, 'name', x.display_name, 'kind', x.kind,
                                                         'orders', x.pedidos, 'orders_total_cents', x.pedidos_cents,
                                                         'new_customer_orders', x.novos_pedidos)
                                      order by x.pedidos_cents desc, x.code), '[]')
              from vendedor_rank x where x.inicio = m.inicio) as linhas,
           (select jsonb_build_object('code', null, 'nickname', null, 'name', null, 'kind', 'none', 'orders', v.pedidos,
                                      'orders_total_cents', v.pedidos_cents, 'new_customer_orders', v.novos_pedidos)
              from vendedor v where v.inicio = m.inicio and v.sales_rep_id is null) as sem
      from meses m
     where v_crm and m.fim >= v_crm_since
  ),
  -- O que mais saiu: os itens dos pedidos enviados do mês, por produto, os 10 maiores por valor.
  produto_mes as (
    select m.inicio,
           (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'name', x.name, 'quantity', x.qtd,
                                                         'orders', x.pedidos, 'total_cents', x.total)
                                      order by x.total desc, x.code), '[]')
              from (select pr.code, pr.name, sum(i.quantity) as qtd, count(distinct p.id) as pedidos,
                           sum(i.total_cents) as total
                      from ped p
                      join mkt.crm_order_items i on i.order_id = p.id
                      join mkt.crm_products pr on pr.id = i.product_id
                     where p.sent_on between m.inicio and m.fim
                     group by pr.id, pr.code, pr.name
                     order by sum(i.total_cents) desc, pr.code limit 10) x) as linhas
      from meses m
     where v_crm and m.fim >= v_crm_since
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
                 and (k.brand_id is null or ped.brand_id = k.brand_id)) end as pedidos_cents,
           -- O 1º pedido de quem virou cliente novo no mês (no recorte da linha: o grupo em "As duas", a marca na marca).
           case when v_crm and m.fim >= v_crm_since then
             (select count(*) from ped
               where ped.sent_on between m.inicio and m.fim
                 and (k.brand_id is null or ped.brand_id = k.brand_id)
                 and exists (select 1 from nc where nc.scope = k.n_scope and nc.first_order_id = ped.id)) end
             as novos_pedidos,
           case when v_crm and m.fim >= v_crm_since then
             (select coalesce(sum(ped.total_cents), 0) from ped
               where ped.sent_on between m.inicio and m.fim
                 and (k.brand_id is null or ped.brand_id = k.brand_id)
                 and exists (select 1 from nc where nc.scope = k.n_scope and nc.first_order_id = ped.id)) end
             as novos_pedidos_cents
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
             'orders_total_cents', c.pedidos_cents,
             'new_customer_orders', c.novos_pedidos,
             'new_customer_orders_cents', c.novos_pedidos_cents,
             'returning_orders', c.pedidos - c.novos_pedidos,
             'returning_orders_cents', c.pedidos_cents - c.novos_pedidos_cents) as numeros,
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
                                 'ads', (select om.anuncios from origem_mes om where om.inicio = t.inicio),
                                 'site', (select sm.site from site_mes sm where sm.inicio = t.inicio),
                                 'by_seller', (select vm.linhas || case when vm.sem is null then '[]'::jsonb
                                                                        else jsonb_build_array(vm.sem) end
                                                 from vendedor_mes vm where vm.inicio = t.inicio),
                                 'by_product', (select pm.linhas from produto_mes pm where pm.inicio = t.inicio),
                                 'funnel', jsonb_build_object(
                                   'lead_rate', round(mkt.ratio(
                                     (t.numeros ->> 'leads')::numeric,
                                     (select (sm.site ->> 'sessions')::numeric from site_mes sm
                                       where sm.inicio = t.inicio)), 4),
                                   'new_customer_rate', round(mkt.ratio((t.numeros ->> 'new_customers')::numeric,
                                                                         (t.numeros ->> 'leads')::numeric), 4)))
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
