-- Migração · Chegada de clientes no banco: api.kpi_acquisition (docs/dados/metricas.md, seção 6.2)
--
-- O que faz: cria a api.kpi_acquisition, a função da tela Chegada de clientes, sobre as views do lead e do cliente novo
--   (mkt.v_leads, mkt.v_new_customers) e a Visão geral (mkt.kpi_overview_base):
--   - CH1, CH2 e CH4: leads, clientes novos e custo por cliente novo, as mesmas contas da Visão geral (chama a base);
--   - CH3: leads do período que já viraram cliente ÷ leads do período, por lead, sem comparação (decisão 0029);
--   - CH5: a matriz marca × canal do custo, com "As duas" e "Todos os canais" (uma chamada da base por linha);
--   - CH7, CH8 e CH10: o funil acumulado pela ordem da lista lead_stage (comparação só em "Leads"), os dias do lead ao
--     1º pedido e os leads sem marca;
--   - CH11 a CH15: por origem, por marca (só em "As duas"), a coorte dos 4 meses, por representante e as opções.
--   O custo com origem paga vira o canal dela; com origem sem mídia ou com representante, "Não se aplica" (decisão 0032).
--   Humano × Claude (CH6) e os dias entre as outras etapas (CH9) ficam nulos: a primeira vem da api.kpi_operators, que
--   ainda não existe, e a segunda espera o CRM datar as etapas.
-- Risco: baixo. Só cria uma função de leitura (security invoker: a RLS das tabelas vale); nada grava, nenhuma tabela muda.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_acquisition(jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_acquisition('{"period": "this_month"}');

create or replace function api.kpi_acquisition(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f          mkt.kpi_filters;
  w          mkt.period_window;
  v_crm      boolean;
  v_paid     boolean;   -- a origem do filtro é um canal pago
  v_motivo   text;      -- por que o custo não se aplica: 'origin' ou 'sales_rep'
  v_custo    jsonb;     -- os filtros do custo: origem paga vira canal (decisão 0032)
  v_base     jsonb;     -- a Visão geral com os filtros da tela
  v_cbase    jsonb;     -- a Visão geral com os filtros do custo
  v_matriz   jsonb;
  v_r        jsonb;
  v_coorte_fim date;
begin
  -- Permissão antes de tudo, como as outras funções de tela: quem não pode recebe KPI-403.
  if not (authz.can('view_numbers') and authz.can('view_leads') and authz.can('view_connectors')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  f := mkt.parse_filters(p_filters);
  w := mkt.period_window(f.period, mkt.complete_through('meta'));
  v_crm := mkt.source_covered('csp360');
  v_base := mkt.kpi_overview_base(p_filters);

  -- Custo: representante ou origem sem mídia não dividem investimento; origem paga vira o canal dela. Canal e origem
  -- pagos diferentes não têm lead em comum: a origem fica, para o custo ficar sem base.
  v_paid := f.origin is not null and f.origin::text in ('meta', 'tiktok', 'google');
  v_motivo := case when f.sales_rep_id is not null then 'sales_rep'
                   when f.origin is not null and not v_paid then 'origin' end;
  if v_motivo is null then
    v_custo := coalesce(p_filters, '{}');
    if v_paid then
      v_custo := v_custo - 'origin' - 'platform'
                 || jsonb_build_object('platform', coalesce(p_filters->>'platform', p_filters->>'origin'));
      if p_filters->>'platform' is not null and p_filters->>'platform' <> p_filters->>'origin' then
        v_custo := v_custo || jsonb_build_object('origin', p_filters->>'origin');
      end if;
    end if;
    v_cbase := case when v_custo = coalesce(p_filters, '{}') then v_base else mkt.kpi_overview_base(v_custo) end;

    -- A matriz: uma linha por marca e, sem marca no filtro, "As duas" (null) por último. Cada linha traz o custo de cada
    -- canal e, com mais de um canal, o de "Todos os canais" (null) por último.
    with linhas as (
      select b.code::text as brand, b.code::text as ord,
             mkt.kpi_overview_base(v_custo - 'brand' || jsonb_build_object('brand', b.code)) as r
        from mkt.brands b
       where f.brand_id is null or b.id = f.brand_id
      union all
      select null, 'zz', v_cbase where f.brand_id is null
    ),
    celulas as (
      select l.brand, l.ord, p.value->>'platform' as platform, mkt.list_rank('lead_origin', p.value->>'platform') as pr,
             p.value as c
        from linhas l cross join jsonb_array_elements(l.r->'by_platform') p
      union all
      select l.brand, l.ord, null, 99, l.r
        from linhas l
       where jsonb_array_length(l.r->'by_platform') > 1
    )
    select jsonb_build_object(
             'platforms', (select coalesce(jsonb_agg(x.platform order by x.pr), '[]')
                             from (select distinct c.platform, c.pr from celulas c) x),
             'rows', (select coalesce(jsonb_agg(jsonb_build_object('brand', y.brand, 'cells', y.cells) order by y.ord),
                                      '[]')
                        from (select c.brand, c.ord,
                                     jsonb_agg(jsonb_build_object(
                                       'platform', c.platform,
                                       'investment', c.c->'investment', 'leads', c.c->'leads',
                                       'cost_per_lead', c.c->'cost_per_lead', 'new_customers', c.c->'new_customers',
                                       'cost_per_new_customer', c.c->'cost_per_new_customer') order by c.pr) as cells
                                from celulas c group by c.brand, c.ord) y))
      into v_matriz;
  end if;

  -- A coorte: os 4 meses que terminam no mês do fim do período.
  v_coorte_fim := (date_trunc('month', upper(w.current_window) - 1) + interval '1 month')::date;

  with
  -- Os leads do recorte, sem o período (a coorte usa outros meses); o sem marca entra em toda marca (decisão 0014).
  ls as materialized (
    select l.id, l.created_on, l.brand_id, l.origin, l.stage, l.assigned_rep_id, l.first_order_on,
           l.attributed_campaign_id,
           mkt.list_rank('lead_stage', l.stage::text) as stage_rank
      from mkt.v_leads l
      left join mkt.campaigns c on c.id = l.attributed_campaign_id
     where v_crm
       and (f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null)
       and (f.origin is null or l.origin = f.origin)
       and (f.platform is null or l.origin::text = f.platform::text)
       and (f.operator is null or c.managed_by = f.operator)
       and (f.campaign_ids is null or l.attributed_campaign_id = any (f.campaign_ids))
       and (f.sales_rep_id is null or l.assigned_rep_id = f.sales_rep_id)
  ),
  atual as (select * from ls where ls.created_on <@ w.current_window),
  anterior as (select * from ls where w.previous_window is not null and ls.created_on <@ w.previous_window),
  etapas as (
    select s.stage, s.i,
           (select count(*) from atual a where a.stage_rank >= s.i) as total,
           (select count(*) from anterior a where a.stage_rank >= s.i) as total_prev
      from unnest(array['lead', 'prospect', 'registered', 'first_order', 'invoiced']) with ordinality as s(stage, i)
  ),
  funil as (
    select e.stage, e.i, e.total, e.total_prev,
           lag(e.total) over (order by e.i) as anterior_total,
           first_value(e.total) over (order by e.i) as primeiro
      from etapas e
  ),
  origens as (
    select a.origin, count(*) as leads, count(a.first_order_on) as viraram
      from atual a group by a.origin
  ),
  marcas as (
    select b.code::text as brand, count(a.id) as leads, count(a.first_order_on) as viraram,
           avg(a.first_order_on - a.created_on) filter (where a.first_order_on is not null) as dias
      from mkt.brands b
      left join atual a on a.brand_id = b.id or a.brand_id is null
     where f.brand_id is null
     group by b.code
  ),
  meses as (
    select m::date as mes from generate_series(v_coorte_fim - interval '4 months', v_coorte_fim - interval '1 month',
                                               interval '1 month') m
  ),
  coorte as (
    select m.mes, count(l.id) as leads, count(l.first_order_on) as viraram
      from meses m
      left join ls l on l.created_on >= m.mes and l.created_on < (m.mes + interval '1 month')::date
     group by m.mes
  ),
  reps as (
    select r.code, coalesce(n.nickname, r.display_name, r.code) as rotulo,
           count(*) as leads, count(a.first_order_on) as viraram,
           avg(a.first_order_on - a.created_on) filter (where a.first_order_on is not null) as dias
      from atual a
      join mkt.sales_reps r on r.id = a.assigned_rep_id
      left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
     group by r.code, n.nickname, r.display_name
  )
  select jsonb_build_object(
    'leads', v_base->'leads',
    'new_customers', v_base->'new_customers',
    'cost_per_new_customer', case when v_motivo is null then v_cbase->'cost_per_new_customer'
                                  else mkt.metric(null, null, null, f.compare, 'money') end,
    'cost_not_applicable', v_motivo,
    'lead_to_customer_rate', case when v_crm then
      mkt.metric(mkt.ratio((select count(a.first_order_on) from atual a), (select count(*) from atual)), null, null, false,
                 'fraction')
      else mkt.metric(null, null, null, false, 'fraction') end,
    'converted_leads', case when v_crm then (select count(a.first_order_on) from atual a) end,
    'matrix', v_matriz,
    'funnel', case when v_crm then (
      select jsonb_agg(jsonb_build_object(
               'stage', x.stage,
               -- comparação só na primeira etapa ("Leads"); as outras etapas o CRM não data no tempo
               'total', case when x.i = 1 then mkt.metric(x.total, x.total, x.total_prev,
                                                          f.compare and w.previous_window is not null)
                             else mkt.metric(x.total, null, null, false) end,
               'from_previous', case when x.i > 1 then round(mkt.ratio(x.total, x.anterior_total), 4) end,
               'from_total', round(mkt.ratio(x.total, x.primeiro), 4))
             order by x.i)
        from funil x) else '[]'::jsonb end,
    'days_to_first_order', case when v_crm then
      (select round(avg(a.first_order_on - a.created_on), 1) from atual a where a.first_order_on is not null) end,
    'days_between_other_stages', null,
    'leads_without_brand', case when v_crm then (select count(*) from atual a where a.brand_id is null) end,
    'by_origin', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'origin', o.origin, 'leads', o.leads, 'converted', o.viraram,
               'rate', round(mkt.ratio(o.viraram, o.leads), 4))
             order by o.leads desc, mkt.list_rank('lead_origin', o.origin::text)), '[]')
        from origens o),
    'by_brand', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'brand', m.brand, 'leads', m.leads, 'converted', m.viraram,
               'rate', round(mkt.ratio(m.viraram, m.leads), 4), 'days', round(m.dias, 1))
             order by m.brand collate "C"), '[]')
        from marcas m where v_crm),
    'cohort', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', to_char(c.mes, 'YYYY-MM'), 'leads', c.leads, 'converted', c.viraram,
               'rate', round(mkt.ratio(c.viraram, c.leads), 4))
             order by c.mes), '[]')
        from coorte c where v_crm),
    'by_sales_rep', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'sales_rep', r.code, 'name', r.rotulo, 'leads', r.leads, 'converted', r.viraram,
               'rate', round(mkt.ratio(r.viraram, r.leads), 4), 'days', round(r.dias, 1))
             order by r.viraram desc, r.leads desc, r.code collate "C"), '[]')
        from reps r),
    'leads_without_sales_rep', case when v_crm then
      (select count(*) from atual a where a.assigned_rep_id is null) end,
    'options', jsonb_build_object(
      'campaigns', (
        select coalesce(jsonb_agg(jsonb_build_object('value', x.id, 'label', x.name) order by x.name), '[]')
          from (select c.id, c.name from mkt.campaigns c
                 where (f.brand_id is null or c.brand_id = f.brand_id)
                   and (f.platform is null or c.platform = f.platform)
                 order by c.name limit 200) x),
      'sales_reps', (
        select coalesce(jsonb_agg(jsonb_build_object('value', x.code, 'label', x.rotulo) order by x.rotulo), '[]')
          from (select distinct r.code, coalesce(n.nickname, r.display_name, r.code) as rotulo
                  from mkt.v_leads l
                  join mkt.sales_reps r on r.id = l.assigned_rep_id
                  left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
                 where v_crm and (f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null)) x)),
    'period', v_base->'period',
    'coverage', v_base->'coverage',
    'has_data', v_crm,
    'updated_at', v_base->'updated_at')
    into v_r;
  return v_r;
end $$;

revoke all on function api.kpi_acquisition(jsonb) from public, anon;
grant execute on function api.kpi_acquisition(jsonb) to authenticated;
