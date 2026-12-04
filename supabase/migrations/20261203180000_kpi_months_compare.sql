-- Migração · Enviado × faturado, com a diferença (pedido do dono em 03/12/2026)
--
-- O que faz:
--   - Cria api.kpi_months_compare(p_filters): para cada mês da api.kpi_months, o enviado (pedidos e valor), o faturado
--     (pedidos e valor, pela lista do Control no mês lançado, decisão 0054) e a diferença faturado − enviado, em
--     pedidos e em centavos. A conta fica no banco (decisão 0034): a tela só escreve. Lê a própria api.kpi_months duas
--     vezes, então as permissões, o filtro de marca e a regra do faturado são as mesmas.
-- Risco: baixo. Só uma função nova, de leitura; nada muda nas tabelas nem na api.kpi_months.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.kpi_months_compare(jsonb);
-- Conferir (como o dono, no SQL Editor):
--   select api.kpi_months_compare('{}') #> '{months,0}';

create or replace function api.kpi_months_compare(p_filters jsonb) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_base     jsonb := coalesce(p_filters, '{}'::jsonb) - 'order_kind';
  v_sent     jsonb;
  v_invoiced jsonb;
begin
  -- A api.kpi_months confere as permissões (KPI-403) e os filtros (KPI-400).
  v_sent := api.kpi_months(v_base || '{"order_kind": "sent"}');
  v_invoiced := api.kpi_months(v_base || '{"order_kind": "invoiced"}');
  return jsonb_build_object(
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', e ->> 'month',
               'is_partial', (e ->> 'is_partial')::boolean,
               'to', e ->> 'to',
               'sent_orders', (e ->> 'orders')::integer,
               'sent_total_cents', (e ->> 'orders_total_cents')::bigint,
               'invoiced_orders', (f ->> 'orders')::integer,
               'invoiced_total_cents', (f ->> 'orders_total_cents')::bigint,
               'invoiced_control_brands', coalesce(f -> 'invoiced_control_brands', '[]'::jsonb),
               'difference_orders', (f ->> 'orders')::integer - (e ->> 'orders')::integer,
               'difference_cents', (f ->> 'orders_total_cents')::bigint - (e ->> 'orders_total_cents')::bigint)
             order by e ->> 'month' desc), '[]'::jsonb)
        from jsonb_array_elements(v_sent -> 'months') e
        left join jsonb_array_elements(v_invoiced -> 'months') f on f ->> 'month' = e ->> 'month'),
    'has_data', (v_sent ->> 'has_data')::boolean,
    'updated_at', v_sent -> 'updated_at');
end $$;

revoke all on function api.kpi_months_compare(jsonb) from public, anon;
grant execute on function api.kpi_months_compare(jsonb) to authenticated;
