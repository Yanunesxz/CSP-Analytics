-- Migração · Contatos do CRM e "atendeu" no Dia a dia (decisão 0087, pedido do dono em 14/12/2026)
--
-- O que faz: cria mkt.crm_contacts, a réplica dos contatos que a equipe fez com o cliente no CSP 360, só com dia,
--   horário e quem: o WhatsApp enviado por conversa e por dia (csp_mkt.atendimento_dia, com enviadas > 0 e contato
--   externo; kind = 'whatsapp_day') e a ligação, o WhatsApp, o e-mail, a reunião ou a tentativa de cadência que a
--   vendedora registra no negócio (csp_mkt.negocios_contatos; kind = 'deal_activity'). Nada de texto, telefone ou
--   nome. A função do worker que grava nela (ingest.upsert_crm_contacts) e a leitura por papel. Contato de cliente ou
--   negócio que a réplica não tem é ignorado (NOT_REGISTERED), sem recusar a rodada.
--   Reaplica api.kpi_days: cada dia e cada vendedor passam a trazer leads_contacted (os leads do dia que a equipe
--   procurou depois que ele chegou, por WhatsApp ou atividade registrada, por qualquer pessoa da equipe) e o dia traz
--   first_contact_minutes_median (a mediana do tempo até o 1º contato, só dos leads com hora de chegada). Sem nenhum
--   contato lido ainda, os dois vêm nulos ("Sem dados", nunca 0).
-- Risco: baixo. Tabela e função novas; a api.kpi_days só ganha campos.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.kpi_days de 20261201160000_kpi_days_vendas_do_vendedor.sql;
--   drop function ingest.upsert_crm_contacts(uuid, jsonb), private.ingest_crm_contact(jsonb, text, text, uuid);
--   drop table mkt.crm_contacts;
-- Conferir (como o dono, no SQL Editor, depois de uma leitura do CSP 360):
--   select kind, count(*), max(last_at) from mkt.crm_contacts group by kind;
--   select api.kpi_days('{}') #> '{days,0}';

create table if not exists mkt.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  source mkt.data_source not null default 'csp360',
  kind text not null check (kind in ('whatsapp_day', 'deal_activity')),
  -- whatsapp_day: "<conversa_id>:<AAAA-MM-DD>"; deal_activity: o id da view do CRM.
  external_id text not null check (length(external_id) between 1 and 120),
  -- O WhatsApp é da conversa com o cliente; a atividade, do negócio (o cliente sai do lead).
  customer_id uuid references mkt.crm_customers(id) on delete cascade,
  lead_id uuid references mkt.crm_leads(id) on delete cascade,
  -- WhatsApp: a dona do número; atividade: quem registrou. Nulo = número compartilhado ou nome que não casou.
  sales_rep_id uuid references mkt.sales_reps(id) on delete set null,
  activity_type text check (activity_type is null
                            or activity_type in ('ligacao', 'whatsapp', 'email', 'reuniao', 'cadencia')),
  first_at timestamptz not null,
  last_at timestamptz not null,
  sent integer check (sent is null or sent >= 0),
  last_seen_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  unique (source, kind, external_id),
  check (last_at >= first_at),
  check ((kind = 'whatsapp_day' and customer_id is not null and lead_id is null and activity_type is null)
         or (kind = 'deal_activity' and lead_id is not null and customer_id is null and activity_type is not null))
);
alter table mkt.crm_contacts enable row level security;
create index if not exists crm_contacts_customer on mkt.crm_contacts (customer_id, last_at);
create index if not exists crm_contacts_lead on mkt.crm_contacts (lead_id, last_at);

create or replace trigger crm_contacts_updated_at before update on mkt.crm_contacts
  for each row execute function private.set_updated_at();

-- Leitura: como a dos leads (view_leads) e o worker, que grava pela função ingest.*.
drop policy if exists crm_contacts_read on mkt.crm_contacts;
create policy crm_contacts_read on mkt.crm_contacts
  for select to authenticated using ((select authz.can('view_leads')));
drop policy if exists crm_contacts_worker_read on mkt.crm_contacts;
create policy crm_contacts_worker_read on mkt.crm_contacts
  for select to mkt_worker using (true);

grant select on mkt.crm_contacts to mkt_worker;

-- Um contato: chave (kind + external_id) e valores. WhatsApp: customer_external_id, rep_external_id (a dona do
-- número), first_at, last_at e sent. Atividade: deal_external_id, rep_external_id (quem registrou), activity_type e
-- first_at (= last_at). Cliente ou negócio fora da réplica: ignorado (NOT_REGISTERED).
create or replace function private.ingest_crm_contact(p_row jsonb, p_connector text, p_job text, p_brand_id uuid,
                                                      out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_kind text := p_row #>> '{key,kind}';
  v_customer uuid;
  v_lead uuid;
  v_rep uuid;
  v_first timestamptz;
  v_last timestamptz;
  v_type text := p_row #>> '{values,activity_type}';
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'crm_contact', array['kind', 'external_id'],
                                     array['customer_external_id', 'deal_external_id', 'rep_external_id',
                                           'activity_type', 'first_at', 'last_at', 'sent'],
                                     array['key.kind', 'key.external_id', 'values.first_at']);
  if code is not null then
    return;
  end if;
  if v_kind not in ('whatsapp_day', 'deal_activity') or length(p_row #>> '{key,external_id}') > 120 then
    code := 'ROW';
    return;
  end if;
  begin
    v_first := (p_row #>> '{values,first_at}')::timestamptz;
    v_last := coalesce((p_row #>> '{values,last_at}')::timestamptz, v_first);
  exception when others then
    code := 'ROW';
    return;
  end;
  if v_last < v_first then
    code := 'ROW';
    return;
  end if;

  if v_kind = 'whatsapp_day' then
    if p_row #>> '{values,customer_external_id}' is null or v_type is not null then
      code := 'ROW';
      return;
    end if;
    select c.id into v_customer from mkt.crm_customers c
     where c.source = 'csp360' and c.external_id = p_row #>> '{values,customer_external_id}';
    if v_customer is null then
      code := 'NOT_REGISTERED';
      return;
    end if;
  else
    if p_row #>> '{values,deal_external_id}' is null
       or v_type is null or v_type not in ('ligacao', 'whatsapp', 'email', 'reuniao', 'cadencia') then
      code := 'ROW';
      return;
    end if;
    select l.id into v_lead from mkt.crm_leads l
     where l.source = 'csp360' and l.kind = 'deal' and l.external_id = p_row #>> '{values,deal_external_id}';
    if v_lead is null then
      code := 'NOT_REGISTERED';
      return;
    end if;
  end if;
  select r.id into v_rep from mkt.sales_reps r where r.external_id = p_row #>> '{values,rep_external_id}';

  insert into mkt.crm_contacts as k (kind, external_id, customer_id, lead_id, sales_rep_id, activity_type,
                                     first_at, last_at, sent, last_seen_at)
  values (v_kind, p_row #>> '{key,external_id}', v_customer, v_lead, v_rep,
          case when v_kind = 'deal_activity' then v_type end, v_first, v_last,
          case when v_kind = 'whatsapp_day' then (p_row #>> '{values,sent}')::integer end, now())
  on conflict (source, kind, external_id) do update
     set customer_id = excluded.customer_id, lead_id = excluded.lead_id, sales_rep_id = excluded.sales_rep_id,
         activity_type = excluded.activity_type, first_at = excluded.first_at, last_at = excluded.last_at,
         sent = excluded.sent, last_seen_at = excluded.last_seen_at;
end $$;

create or replace function ingest.upsert_crm_contacts(p_run_id uuid, p_rows jsonb)
returns table (item integer, code text, is_refused boolean)
language sql security definer set search_path = pg_catalog, pg_temp as $$
  select * from private.ingest_batch(p_run_id, p_rows, array['csp360'], 'private.ingest_crm_contact')
$$;

revoke all on function private.ingest_crm_contact(jsonb, text, text, uuid) from public, anon, authenticated;
revoke all on function ingest.upsert_crm_contacts(uuid, jsonb) from public, anon, authenticated;
grant execute on function ingest.upsert_crm_contacts(uuid, jsonb) to mkt_worker;

create or replace function api.kpi_days(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f          mkt.kpi_filters;
  v_today    date;
  v_first    date;
  v_crm      boolean;
  v_ads      boolean;
  v_contacts boolean;
  v_scope    text;
  v_r        jsonb;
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
  -- "Atendeu" só existe depois que algum contato foi lido (decisão 0087): antes disso, "Sem dados".
  v_contacts := v_crm and exists (select 1 from mkt.crm_contacts);
  v_scope := case when f.brand_id is null then 'group' else 'brand' end;

  with
  dias as (
    select d::date as dia from generate_series(v_first, v_today, interval '1 day') d
  ),
  ld as materialized (
    select l.created_on, l.origin::text as origin, l.customer_id,
           -- Negócio com data pura (meia-noite UTC, decisão 0041) chegou "no dia": conta do começo do dia em São Paulo.
           (l.created_at at time zone 'UTC')::time <> time '00:00' as has_time,
           case when (l.created_at at time zone 'UTC')::time = time '00:00'
                then l.created_on::timestamp at time zone 'America/Sao_Paulo'
                else l.created_at end as arrived_at,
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
  -- Os contatos pelo cliente: o WhatsApp já é do cliente; a atividade, do cliente do negócio onde foi registrada.
  contato as materialized (
    select coalesce(k.customer_id, dl.customer_id) as customer_id, k.first_at, k.last_at
      from mkt.crm_contacts k
      left join mkt.crm_leads dl on dl.id = k.lead_id
     where v_contacts and k.last_at >= v_first::timestamp at time zone 'America/Sao_Paulo'
  ),
  -- O 1º contato depois da chegada. No dia do WhatsApp em que a primeira mensagem é de antes do lead, vale a última
  -- do dia: a hora certa fica entre a chegada e ela (o tempo sai para mais, nunca para menos).
  ld_contato as materialized (
    select ld.*,
           (select min(case when k.first_at >= ld.arrived_at then k.first_at else k.last_at end)
              from contato k
             where k.customer_id = ld.customer_id and k.last_at >= ld.arrived_at) as contacted_at
      from ld
  ),
  ld_tipo as materialized (
    select c.created_on, c.origin, c.rep_id, c.has_time, c.arrived_at, c.contacted_at,
           case when r.id is null then 'none' else mkt.sales_rep_kind(r.external_id, r.crm_role) end as kind
      from ld_contato c left join mkt.sales_reps r on r.id = c.rep_id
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
  -- Por vendedor no dia: os leads que estão com ele, quantos a equipe procurou e os pedidos enviados por ele.
  -- Toda vendedora interna ativa aparece, com zero; representante e outros logins, só com lead ou pedido no dia.
  vendedor_dia as (
    select t.created_on as dia, t.rep_id, count(*) as leads, count(t.contacted_at) as contatados,
           0::bigint as pedidos, 0::bigint as pedidos_cents
      from ld_tipo t where t.rep_id is not null
     group by t.created_on, t.rep_id
    union all
    select p.sent_on, p.sales_rep_id, 0, 0, count(*), sum(p.total_cents)
      from ped p where p.sales_rep_id is not null
     group by p.sent_on, p.sales_rep_id
    union all
    select x.dia, r.id, 0, 0, 0, 0
      from dias x cross join mkt.sales_reps r
     where v_crm and r.is_active and r.crm_role::text = 'internal_seller'
  ),
  vendedor as (
    select v.dia, v.rep_id, sum(v.leads)::bigint as leads, sum(v.contatados)::bigint as contatados,
           sum(v.pedidos)::bigint as pedidos, sum(v.pedidos_cents)::bigint as pedidos_cents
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
             'leads_contacted', case when v_contacts then
                                  (select count(t.contacted_at) from ld_tipo t where t.created_on = x.dia) end,
             'first_contact_minutes_median', case when v_contacts then
                                  (select round(percentile_cont(0.5) within group (
                                            order by extract(epoch from t.contacted_at - t.arrived_at) / 60))::integer
                                     from ld_tipo t
                                    where t.created_on = x.dia and t.has_time and t.contacted_at is not null) end,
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
                                     'leads_contacted', case when v_contacts then v.contatados end,
                                     'orders', v.pedidos, 'orders_total_cents', v.pedidos_cents)
                                     order by mkt.sales_rep_kind(r.external_id, r.crm_role) <> 'internal_seller',
                                              v.pedidos_cents desc, v.leads desc, r.code), '[]')
                             from vendedor v
                             join mkt.sales_reps r on r.id = v.rep_id
                             left join mkt.sales_rep_nicknames n on n.sales_rep_id = r.id
                            where v.dia = x.dia))
           else jsonb_build_object('leads', null, 'leads_internal_seller', null, 'leads_field_rep', null,
                                   'leads_unassigned', null, 'leads_contacted', null,
                                   'first_contact_minutes_median', null, 'new_customers', null, 'orders', null,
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
    'coverage', jsonb_build_object('csp360', v_crm, 'ads', v_ads, 'contacts', v_contacts),
    'has_data', v_crm or v_ads,
    -- A leitura do CRM decide se "hoje" já está na tela: a tela avisa quando ela é de antes de hoje.
    'crm_read_at', (select c.last_success_at from mkt.connectors c where c.code = 'csp360'),
    'updated_at', (select min(c.last_success_at) from mkt.connectors c
                    where c.code in ('meta', 'tiktok', 'google_ads', 'csp360') and c.first_success_at is not null));
end $$;

revoke all on function api.kpi_days(jsonb) from public, anon;
grant execute on function api.kpi_days(jsonb) to authenticated;
