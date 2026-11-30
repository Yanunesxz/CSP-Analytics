-- Migração 16 · Mês a mês (Resumo simples no banco): investimento, leads, clientes novos, custo por cliente novo e
--   pedidos enviados de cada mês, por marca (docs/dados/metricas.md, seções 3.4 a 3.6, 4.3 e 6.1)
--
-- O que faz: cria api.kpi_months(p_filters), a função de tela do Resumo simples no modo Supabase. Devolve um item por
--   mês, do mais novo para o mais antigo, desde o primeiro mês com dado de mídia ou do CSP 360 (no máximo 12 meses),
--   com as mesmas contas da api.kpi_overview (mesmas views, mesmo custo por cliente novo: investimento ÷ clientes
--   novos que vieram de campanha) e, em "As duas", a linha de cada marca. O mês corrente vem marcado como parcial.
--   Mês inteiro antes do primeiro dado de uma fonte devolve nulo nessa fonte ("Sem dados", nunca 0).
-- Filtros: só a marca recorta; os outros filtros da tela são aceitos e não mudam a conta (o Resumo não tem canal,
--   campanha nem período: o período é o mês).
-- Risco: baixo. Só cria uma função de leitura (security invoker: a RLS das tabelas vale); nada grava.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_months(jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_months('{}');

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

  v_first := greatest(date_trunc('month', least(coalesce(v_ads_since, v_today), coalesce(v_crm_since, v_today)))::date,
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
    select d.metric_on, d.spend_cents, c.brand_id
      from mkt.ad_campaign_daily d join mkt.campaigns c on c.id = d.campaign_id
     where v_ads and d.metric_on >= v_first and (f.brand_id is null or c.brand_id = f.brand_id)
  ),
  ld as materialized (
    select l.created_on, l.brand_id, l.attributed_campaign_id
      from mkt.v_leads l
     where v_crm and l.created_on >= v_first
       and (f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null)
  ),
  nc as materialized (
    select n.scope, n.first_order_on, n.brand_id, k.brand_id as camp_brand_id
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
           || jsonb_build_object('by_brand', (
                select coalesce(jsonb_agg(jsonb_build_object('brand', b.chave) || b.numeros
                                          order by b.chave collate "C"), '[]')
                  from item b where b.inicio = t.inicio and b.chave is not null))
         order by t.inicio desc), '[]')
    into v_r
    from item t where t.chave is null;

  return jsonb_build_object(
    'months', v_r,
    'coverage', jsonb_build_object('ads', v_ads, 'csp360', v_crm, 'ads_since', v_ads_since,
                                   'csp360_since', v_crm_since),
    'has_data', v_ads or v_crm,
    'updated_at', (select min(c.last_success_at) from mkt.connectors c
                    where c.code in ('meta', 'tiktok', 'google_ads', 'csp360') and c.first_success_at is not null));
end $$;

revoke all on function api.kpi_months(jsonb) from public, anon;
grant execute on function api.kpi_months(jsonb) to authenticated;
