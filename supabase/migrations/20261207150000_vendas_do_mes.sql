-- Migração · Vendas do mês: todos os pedidos de um mês, um por linha (pedido do dono em 07/12/2026)
--
-- O que faz: cria api.kpi_month_sales, a lista da tela "Vendas do mês" (/vendas). Recebe a marca (o filtro comum), o mês
--   (month = 'AAAA-MM', o corrente por padrão, de agosto de 2026 até hoje) e o tipo de pedido (order_kind: 'sent',
--   o padrão, ou 'invoiced'), e devolve os totais do mês e cada pedido: dia, marca, código do cliente (nunca nome,
--   documento ou telefone: réplica mínima, decisão 0006), se é o 1º pedido de cliente novo (o grupo em "As duas",
--   a marca na marca, como na api.kpi_months), a origem do cliente, quem vendeu (código, apelido, nome do CRM e
--   tipo, decisões 0046 e 0047), o valor, as peças e se já está faturado.
--   No faturado, a mesma regra da api.kpi_months (decisão 0054): o mês da marca com a lista do Control traz as notas
--   dela (número do pedido no ERP, dia da nota, valor e peças; sem cliente nem vendedor), e o mês sem lista traz os
--   pedidos que o app marcou como faturados, no dia do envio. Os totais saem daqui: a tela não soma (decisão 0034).
-- Risco: baixo. Só leitura; função nova, com as permissões da api.kpi_days (view_numbers e view_leads).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_month_sales(jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_month_sales('{"month": "2026-11"}') -> 'totals';

create or replace function api.kpi_month_sales(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  f          mkt.kpi_filters;
  v_today    date;
  v_first    date := date '2026-08-01';   -- os pedidos do grupo começam em agosto de 2026
  v_month    date;
  v_end      date;
  v_crm      boolean;
  v_scope    text;
  v_invoiced boolean;
  v_rows     jsonb;
  v_totals   jsonb;
  v_months   jsonb;
begin
  -- Permissão antes de tudo, como o Dia a dia: número de venda e lead. Quem não pode recebe KPI-403.
  if not (authz.can('view_numbers') and authz.can('view_leads')) then
    raise sqlstate 'PT403' using message = 'KPI-403';
  end if;
  if coalesce(p_filters->>'order_kind', 'sent') not in ('sent', 'invoiced')
     or (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$') then
    raise sqlstate 'PT400' using message = 'KPI-400';
  end if;
  v_invoiced := coalesce(p_filters->>'order_kind', 'sent') = 'invoiced';
  f := mkt.parse_filters(coalesce(p_filters, '{}') - 'order_kind' - 'month');
  v_today := mkt.today();
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', v_today)::date);
  if v_month < v_first or v_month > date_trunc('month', v_today)::date then
    raise sqlstate 'PT400' using message = 'KPI-400';
  end if;
  v_end := least((v_month + interval '1 month')::date - 1, v_today);
  v_crm := mkt.source_covered('csp360');
  v_scope := case when f.brand_id is null then 'group' else 'brand' end;

  select coalesce(jsonb_agg(to_char(m, 'YYYY-MM') order by m desc), '[]') into v_months
    from generate_series(v_first, date_trunc('month', v_today)::date, interval '1 month') m;

  with
  nc as materialized (
    select n.first_order_id
      from mkt.v_new_customers n
     where v_crm and n.scope = v_scope and n.first_order_on between v_month and v_end
       and (f.brand_id is null or n.brand_id = f.brand_id)
  ),
  -- A origem do cliente: a do primeiro contato, a mesma que dá o crédito do cliente novo (decisão 0031).
  cli_origem as materialized (
    select distinct on (n.customer_id) n.customer_id, n.origin::text as origin
      from mkt.v_new_customers n
     where v_crm and n.scope = v_scope and n.origin is not null
       and (f.brand_id is null or n.brand_id = f.brand_id)
     order by n.customer_id, n.first_order_at
  ),
  -- Os pedidos do app: no enviado, todos os enviados do mês; no faturado, os que o app marcou como faturados, só na
  -- marca que não tem a lista do Control no mês.
  app as materialized (
    select o.id, mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) as dia, o.brand_id, o.customer_id,
           o.sales_rep_id, o.total_cents, o.is_invoiced, coalesce(o.sent_at, o.source_created_at) as em
      from mkt.crm_orders o
     where v_crm and o.status = 'sent'
       and (f.brand_id is null or o.brand_id = f.brand_id)
       and mkt.sp_day(coalesce(o.sent_at, o.source_created_at)) between v_month and v_end
       and (not v_invoiced
            or (o.is_invoiced
                and not exists (select 1 from mkt.erp_invoice_months im
                                 where im.brand_id = o.brand_id and im.month = v_month)))
  ),
  linhas as (
    select a.dia, a.em, 'app'::text as fonte, null::text as numero, b.code::text as marca, c.code as cliente,
           exists (select 1 from nc where nc.first_order_id = a.id) as novo, co.origin,
           r.code as vend_code, sn.nickname as vend_apelido, r.display_name as vend_nome,
           case when r.id is not null then mkt.sales_rep_kind(r.external_id, r.crm_role)::text end as vend_tipo,
           a.total_cents,
           (select sum(i.quantity) from mkt.crm_order_items i where i.order_id = a.id) as pecas,
           a.is_invoiced
      from app a
      join mkt.brands b on b.id = a.brand_id
      left join mkt.crm_customers c on c.id = a.customer_id
      left join cli_origem co on co.customer_id = a.customer_id
      left join mkt.sales_reps r on r.id = a.sales_rep_id
      left join mkt.sales_rep_nicknames sn on sn.sales_rep_id = r.id
    union all
    -- As notas da lista do Control (decisão 0054): sem cliente nem vendedor.
    select e.invoiced_on, e.invoiced_on::timestamptz, 'control', e.order_number, b.code::text, null, null, null,
           null, null, null, null, e.total_cents, e.pieces::numeric, true
      from mkt.erp_invoiced_orders e
      join mkt.brands b on b.id = e.brand_id
     where v_invoiced and v_crm and e.month = v_month and e.invoiced_on <= v_end
       and (f.brand_id is null or e.brand_id = f.brand_id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', l.dia, 'source', l.fonte, 'order_number', l.numero, 'brand', l.marca, 'customer_code', l.cliente,
           -- Na nota do Control não se sabe o cliente: nulo ("—"), nunca "não".
           'is_new_customer', case when l.fonte = 'app' then l.novo end,
           'origin', l.origin,
           'seller', case when l.vend_code is not null then jsonb_build_object(
                       'code', l.vend_code, 'nickname', l.vend_apelido, 'name', l.vend_nome, 'kind', l.vend_tipo) end,
           'total_cents', l.total_cents, 'pieces', l.pecas, 'is_invoiced', l.is_invoiced)
           order by l.dia desc, l.em desc, l.total_cents desc, l.numero, l.cliente), '[]'),
         jsonb_build_object(
           'orders', count(*),
           'total_cents', coalesce(sum(l.total_cents), 0),
           -- Com nota do Control no mês, "de clientes novos" fica "Sem dados" (a nota não diz o cliente).
           'new_customer_orders', case when bool_and(l.fonte = 'app') is not false then count(*) filter (where l.novo) end,
           'new_customer_total_cents', case when bool_and(l.fonte = 'app') is not false
                                            then coalesce(sum(l.total_cents) filter (where l.novo), 0) end,
           'invoiced_orders', count(*) filter (where l.is_invoiced),
           'invoiced_total_cents', coalesce(sum(l.total_cents) filter (where l.is_invoiced), 0))
    into v_rows, v_totals
    from linhas l;

  return jsonb_build_object(
    'month', to_char(v_month, 'YYYY-MM'),
    'months', v_months,
    'today', v_today,
    'is_partial', v_end < (v_month + interval '1 month')::date - 1,
    'order_kind', case when v_invoiced then 'invoiced' else 'sent' end,
    'has_data', v_crm,
    'coverage', jsonb_build_object('csp360', v_crm),
    -- As marcas cujo faturado do mês veio da lista do Control.
    'control_brands', case when v_invoiced then
                        (select coalesce(jsonb_agg(b.code::text order by b.code), '[]')
                           from mkt.erp_invoice_months im join mkt.brands b on b.id = im.brand_id
                          where im.month = v_month and (f.brand_id is null or im.brand_id = f.brand_id))
                      else '[]'::jsonb end,
    'totals', case when v_crm then v_totals end,
    'orders', case when v_crm then v_rows end,
    'crm_read_at', (select c.last_success_at from mkt.connectors c where c.code = 'csp360'),
    'updated_at', (select c.last_success_at from mkt.connectors c where c.code = 'csp360'));
end $$;

revoke all on function api.kpi_month_sales(jsonb) from public, anon;
grant execute on function api.kpi_month_sales(jsonb) to authenticated;
