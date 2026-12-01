-- Migração · Dia a dia no Resumo (decisão 0053): quantos leads chegaram em cada um dos últimos 14 dias e com quem estão
--
-- O que faz: cria api.kpi_days(p_filters), a função do card "Dia a dia" do Resumo. Um item por dia, de hoje para trás,
--   com os leads do dia (mkt.v_leads, pelo dia de chegada em São Paulo), quantos estão com uma vendedora interna, com
--   um representante ou sem vendedor, de onde vieram, quem os tem, os clientes novos (1º pedido enviado), os pedidos
--   enviados e o gasto em anúncio do dia.
--   "Com vendedora interna" é o responsável ATUAL do negócio no CRM (negocios_responsavel), pelo tipo da decisão 0046
--   (login no CRM e papel que não é representante). O CRM não manda a hora do atendimento nem a etapa: o número diz
--   "está com uma interna", não "foi atendido" (decisão 0053). O lead do SDR não tem responsável: vale o do negócio da
--   conversão ("SDR WhatsApp", o mesmo que mkt.v_leads liga a ele); sem conversão, fica "sem vendedor".
-- Risco: baixo. Só leitura; função nova, nenhuma tabela muda.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_days(jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_days('{}') #> '{days,0}';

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
    select mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) as sent_on, o.total_cents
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
  vendedor as (
    select t.created_on, t.rep_id, t.kind, count(*) as leads
      from ld_tipo t where t.rep_id is not null
     group by t.created_on, t.rep_id, t.kind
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
             'by_seller', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'nickname', n.nickname,
                                                                        'name', r.display_name, 'kind', v.kind,
                                                                        'leads', v.leads)
                                                     order by v.kind <> 'internal_seller', v.leads desc, r.code), '[]')
                             from vendedor v
                             join mkt.sales_reps r on r.id = v.rep_id
                             left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
                            where v.created_on = x.dia))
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
