-- Migração · Dia a dia por vendedor (decisão 0053, pedido do dono em 01/12): quem atendeu e quem vendeu no dia
--
-- O que faz: reaplica api.kpi_days. Cada vendedor do by_seller passa a trazer, além dos leads do dia que estão com
--   ele ("atendeu", decisão 0053), os pedidos enviados por ele no dia (orders e orders_total_cents, pelo vendedor do
--   app no pedido, como em "Quem mais vendeu"). Toda vendedora interna ativa aparece, com zero no dia sem lead nem
--   pedido; representante e outros logins, só quando têm lead ou pedido no dia.
-- Risco: baixo. Só leitura; muda só o by_seller.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.kpi_days de 20261201150000_kpi_days.sql;
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_days('{}') #> '{days,0,by_seller}';

create or replace function api.kpi_days(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f        mkt.kpi_filters;
  v_today  date;
  v_first  date;
  v_crm    boolean;
  v_ads    boolean;
  v_scope  text;
  v_r      jsonb;
begin
  -- Permissão antes de tudo: lead e número de venda. Quem não pode recebe KPI-403.
  if not (authz.can('view_numbers') and authz.can('view_leads')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  -- Só a marca recorta: o período é sempre os últimos 14 dias.
  f := mkt.parse_filters(coalesce(p_filters, '{}'));
  v_today := mkt.today();
  v_first := v_today - 13;
  v_crm := mkt.source_covered('csp360');
  v_ads := mkt.ads_covered(f.brand_id, null);
  v_scope := case when f.brand_id is null then 'group' else 'brand' end;

  with
  dias as (
    select d::date as dia from generate_series(v_first, v_today, interval '1 day') d
  ),
  ld as materialized (
    select l.created_on, l.origin::text as origin,
           coalesce(l.assigned_rep_id,
                    case when l.kind = 'sdr' then
                      (select d.assigned_rep_id from mkt.crm_leads d
                        where d.kind = 'deal' and d.crm_origin_raw = 'sdr whatsapp'
                          and d.customer_id = l.customer_id and d.assigned_rep_id is not null
                          and d.source_created_at >= l.created_at - interval '1 day'
                        order by d.source_created_at, d.code limit 1)
                    end) as rep_id
      from mkt.v_leads l
     where v_crm and l.created_on between v_first and v_today
       and (f.brand_id is null or l.brand_id = f.brand_id or l.brand_id is null)
  ),
  ld_tipo as materialized (
    select ld.created_on, ld.origin, ld.rep_id,
           case when r.id is null then 'none' else mkt.sales_rep_kind(r.external_id, r.crm_role) end as kind
      from ld left join mkt.sales_reps r on r.id = ld.rep_id
  ),
  nc as materialized (
    select n.first_order_on
      from mkt.v_new_customers n
     where v_crm and n.scope = v_scope and n.first_order_on between v_first and v_today
       and (f.brand_id is null or n.brand_id = f.brand_id)
  ),
  ped as materialized (
    select mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) as sent_on, o.total_cents, o.sales_rep_id
      from mkt.crm_orders o
     where v_crm and o.status = 'sent'
       and (f.brand_id is null or o.brand_id = f.brand_id)
       and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) between v_first and v_today
  ),
  gasto as materialized (
    select d.metric_on, sum(d.spend_cents) as cents
      from mkt.ad_campaign_daily d join mkt.campaigns c on c.id = d.campaign_id
     where v_ads and d.metric_on between v_first and v_today
       and (f.brand_id is null or c.brand_id = f.brand_id)
     group by d.metric_on
  ),
  -- Por vendedor no dia: os leads que estão com ele (o "atendeu" da decisão 0053) e os pedidos enviados por ele.
  -- Toda vendedora interna ativa aparece, com zero; representante e outros logins, só com lead ou pedido no dia.
  vendedor_dia as (
    select t.created_on as dia, t.rep_id, count(*) as leads, 0::bigint as pedidos, 0::bigint as pedidos_cents
      from ld_tipo t where t.rep_id is not null
     group by t.created_on, t.rep_id
    union all
    select p.sent_on, p.sales_rep_id, 0, count(*), sum(p.total_cents)
      from ped p where p.sales_rep_id is not null
     group by p.sent_on, p.sales_rep_id
    union all
    select x.dia, r.id, 0, 0, 0
      from dias x cross join mkt.sales_reps r
     where v_crm and r.is_active and r.crm_role::text = 'internal_seller'
  ),
  vendedor as (
    select v.dia, v.rep_id, sum(v.leads)::bigint as leads, sum(v.pedidos)::bigint as pedidos,
           sum(v.pedidos_cents)::bigint as pedidos_cents
      from vendedor_dia v group by v.dia, v.rep_id
  ),
  item as (
    select x.dia,
           case when v_crm then jsonb_build_object(
             'leads', (select count(*) from ld_tipo t where t.created_on = x.dia),
             'leads_internal_seller', (select count(*) from ld_tipo t where t.created_on = x.dia
                                                                       and t.kind = 'internal_seller'),
             'leads_field_rep', (select count(*) from ld_tipo t where t.created_on = x.dia and t.kind = 'field_rep'),
             'leads_unassigned', (select count(*) from ld_tipo t where t.created_on = x.dia and t.kind = 'none'),
             'new_customers', (select count(*) from nc where nc.first_order_on = x.dia),
             'orders', (select count(*) from ped where ped.sent_on = x.dia),
             'orders_total_cents', (select coalesce(sum(ped.total_cents), 0) from ped where ped.sent_on = x.dia),
             'by_origin', (select coalesce(jsonb_agg(jsonb_build_object('origin', o.origin, 'leads', o.leads)
                                                     order by o.leads desc, o.origin), '[]')
                             from (select t.origin, count(*) as leads from ld_tipo t
                                    where t.created_on = x.dia group by t.origin) o),
             'by_seller', (select coalesce(jsonb_agg(jsonb_build_object(
                                     'code', r.code, 'nickname', n.nickname, 'name', r.display_name,
                                     'kind', mkt.sales_rep_kind(r.external_id, r.crm_role), 'leads', v.leads,
                                     'orders', v.pedidos, 'orders_total_cents', v.pedidos_cents)
                                     order by mkt.sales_rep_kind(r.external_id, r.crm_role) <> 'internal_seller',
                                              v.pedidos_cents desc, v.leads desc, r.code), '[]')
                             from vendedor v
                             join mkt.sales_reps r on r.id = v.rep_id
                             left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
                            where v.dia = x.dia))
           else jsonb_build_object('leads', null, 'leads_internal_seller', null, 'leads_field_rep', null,
                                   'leads_unassigned', null, 'new_customers', null, 'orders', null,
                                   'orders_total_cents', null, 'by_origin', null, 'by_seller', null)
           end
           || jsonb_build_object('investment_cents',
                                 case when v_ads then coalesce((select g.cents from gasto g where g.metric_on = x.dia), 0)
                                 end) as numeros
      from dias x
  )
  select coalesce(jsonb_agg(jsonb_build_object('day', i.dia, 'is_today', i.dia = v_today) || i.numeros
                            order by i.dia desc), '[]')
    into v_r
    from item i;

  return jsonb_build_object(
    'days', v_r,
    'today', v_today,
    'coverage', jsonb_build_object('csp360', v_crm, 'ads', v_ads),
    'has_data', v_crm or v_ads,
    -- A leitura do CRM decide se "hoje" já está na tela: a tela avisa quando ela é de antes de hoje.
    'crm_read_at', (select c.last_success_at from mkt.connectors c where c.code = 'csp360'),
    'updated_at', (select min(c.last_success_at) from mkt.connectors c
                    where c.code in ('meta', 'tiktok', 'google_ads', 'csp360') and c.first_success_at is not null));
end $$;

revoke all on function api.kpi_days(jsonb) from public, anon;
grant execute on function api.kpi_days(jsonb) to authenticated;
