-- Migração · Contas a Pagar por empresa, meses anteriores e "quanto entrou e quanto saiu" (decisão 0088, pedido do
-- dono em 14/12/2026: "separe melhor por fábrica", "coloque os meses anteriores", "no resumo geral, lá no final,
-- quanto entrou e quanto saiu")
--
-- O que faz:
--   - mkt.ap_category ganha commission (comissão), sewing (facção), printing (estamparia) e payroll (salários): as
--     planilhas de 2026 separam essas saídas.
--   - mkt.ap_history: as saídas dos meses anteriores, das planilhas do Financeiro (uma linha por pagamento: mês,
--     empresa, categoria, para quem, valor, de onde veio). Só leitura pela API; quem grava é o dono, pelo SQL Editor,
--     com o arquivo gerado a partir das planilhas. needs_review marca a linha que a importação achou estranha.
--   - api.ap_overview(p_filters): o Resumo do mês por empresa. Para cada empresa: pago no mês (contas do sistema +
--     planilhas), em aberto até o fim do mês, vencidas, a vencer nos próximos 7 dias, as categorias do mês e os
--     últimos 12 meses pagos. Sócio de uma empresa só vê a dele.
--   - api.ap_in_out(p_filters): para o Resumo simples, mês a mês: quanto entrou (o faturado, pela mesma regra da
--     api.kpi_months: a lista do Control no mês lançado, senão o status do app) e quanto saiu (contas pagas +
--     planilhas), com a diferença. Marca filtrada = a empresa de mesmo nome; "as duas" = todas as empresas.
-- Risco: baixo. Valores novos na lista, uma tabela nova vazia e duas funções de leitura.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_in_out(jsonb);
--   drop function api.ap_overview(jsonb);
--   drop function private.ap_paid_lines(date, date, text);
--   drop table mkt.ap_history;
--   alter domain mkt.ap_category drop constraint ap_category_check;
--   alter domain mkt.ap_category add constraint ap_category_check check (value in ('water', 'electricity',
--     'phone_internet', 'rent', 'software', 'suppliers', 'trims', 'freight', 'taxes', 'services', 'other'));
--   (o check antigo só volta se nenhuma conta usar commission, sewing, printing ou payroll)
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_overview('{}') -> 'companies';
--   select api.ap_in_out('{}') #> '{months,0}';

-- mkt.ap_category é um domínio (text com check): troca o check pela lista nova.
do $$
declare v_con text;
begin
  for v_con in select conname from pg_constraint where contypid = 'mkt.ap_category'::regtype loop
    execute format('alter domain mkt.ap_category drop constraint %I', v_con);
  end loop;
  alter domain mkt.ap_category add constraint ap_category_check check (value in (
    'water','electricity','phone_internet','rent','software','suppliers','trims','freight',
    'taxes','services','other','commission','sewing','printing','payroll'));
end $$;

create table if not exists mkt.ap_history (
  id uuid primary key default gen_random_uuid(),
  month date not null check (month = date_trunc('month', month)::date),
  company mkt.ap_company not null,
  category mkt.ap_category not null,
  payee text not null check (length(payee) between 1 and 120),
  amount_cents bigint not null check (amount_cents <> 0),
  paid_on date,
  source text not null check (length(source) between 1 and 60),
  source_ref text check (source_ref is null or length(source_ref) <= 60),
  needs_review boolean not null default false,
  notes text check (notes is null or length(notes) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  unique (source, source_ref)
);
alter table mkt.ap_history enable row level security;
create index if not exists ap_history_month on mkt.ap_history (month, company);

create or replace trigger ap_history_updated_at before update on mkt.ap_history
  for each row execute function private.set_updated_at();

drop policy if exists ap_history_read on mkt.ap_history;
create policy ap_history_read on mkt.ap_history
  for select to authenticated
  using ((select authz.can('view_payables'))
         and ((select authz.only_brand()) is null or company::text = (select authz.only_brand())::text));
revoke insert, update, delete on mkt.ap_history from authenticated;
grant select on mkt.ap_history to authenticated;

-- Pago num mês, por empresa e categoria: contas do sistema (pela data paga) + planilhas (pelo mês da planilha).
create or replace function private.ap_paid_lines(p_from date, p_to date, p_company text)
returns table (month date, company text, category text, cents bigint, bills integer, from_history boolean)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select date_trunc('month', b.paid_on)::date, b.company::text, coalesce(b.category::text, 'other'),
         sum(b.paid_cents)::bigint, count(*)::int, false
    from mkt.ap_bills b
   where b.payment_status = 'paid' and b.paid_on between p_from and p_to
     and (p_company is null or b.company::text = p_company)
   group by 1, 2, 3
  union all
  select h.month, h.company::text, h.category::text, sum(h.amount_cents)::bigint, count(*)::int, true
    from mkt.ap_history h
   where h.month between date_trunc('month', p_from)::date and p_to
     and (p_company is null or h.company::text = p_company)
   group by 1, 2, 3
$$;
revoke all on function private.ap_paid_lines(date, date, text) from public, anon, authenticated;

create or replace function api.ap_overview(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_company text := nullif(p_filters->>'company', '');
  v_month date;
  v_end date;
  v_today date := mkt.today();
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  if authz.only_brand() is not null then
    v_company := authz.only_brand()::text;
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', v_today)::date);
  v_end := (v_month + interval '1 month')::date - 1;

  return (
    with empresas as (
      select e.c as company from (values ('cs'),('plumene'),('alune'),('corpo_natural')) e(c)
       where v_company is null or e.c = v_company
    ),
    pagos as (
      select * from private.ap_paid_lines((v_month - interval '11 months')::date, v_end, v_company)
    ),
    abertos as (
      select b.company::text as company, b.due_on, coalesce(b.amount_cents - coalesce(b.discount_cents, 0), 0) as cents,
             b.scheduled_at is not null as agendado
        from mkt.ap_bills b
       where b.payment_status <> 'paid' and (v_company is null or b.company::text = v_company)
    )
    select jsonb_build_object(
      'month', to_char(v_month, 'YYYY-MM'),
      'companies', coalesce(jsonb_agg(jsonb_build_object(
        'company', e.company,
        'paid_cents', (select coalesce(sum(p.cents), 0)::bigint from pagos p
                        where p.company = e.company and p.month = v_month),
        'paid_bills', (select coalesce(sum(p.bills) filter (where not p.from_history), 0)::int from pagos p
                        where p.company = e.company and p.month = v_month),
        'history_cents', (select coalesce(sum(p.cents) filter (where p.from_history), 0)::bigint from pagos p
                           where p.company = e.company and p.month = v_month),
        'open_cents', (select coalesce(sum(a.cents), 0)::bigint from abertos a
                        where a.company = e.company and (a.due_on is null or a.due_on <= v_end)),
        'open_bills', (select count(*)::int from abertos a
                        where a.company = e.company and (a.due_on is null or a.due_on <= v_end)),
        'overdue_cents', (select coalesce(sum(a.cents), 0)::bigint from abertos a
                           where a.company = e.company and a.due_on < v_today and not a.agendado),
        'overdue_bills', (select count(*)::int from abertos a
                           where a.company = e.company and a.due_on < v_today and not a.agendado),
        'next_7_cents', (select coalesce(sum(a.cents), 0)::bigint from abertos a
                          where a.company = e.company and a.due_on between v_today and v_today + 7),
        'next_7_bills', (select count(*)::int from abertos a
                          where a.company = e.company and a.due_on between v_today and v_today + 7),
        'scheduled_bills', (select count(*)::int from abertos a where a.company = e.company and a.agendado),
        'by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', c.category, 'paid_cents', c.cents,
                                                                    'paid_bills', c.n) order by c.cents desc), '[]')
                          from (select p.category, sum(p.cents)::bigint as cents, sum(p.bills)::int as n
                                  from pagos p where p.company = e.company and p.month = v_month
                                 group by 1) c),
        'months', (select jsonb_agg(jsonb_build_object(
                            'month', to_char(m, 'YYYY-MM'),
                            'paid_cents', (select coalesce(sum(p.cents), 0)::bigint from pagos p
                                            where p.company = e.company and p.month = m)) order by m desc)
                     from generate_series(v_month - interval '11 months', v_month, interval '1 month') m)
      ) order by e.company = 'plumene' desc, e.company), '[]')
    ) from empresas e
  );
end $$;
revoke all on function api.ap_overview(jsonb) from public, anon;
grant execute on function api.ap_overview(jsonb) to authenticated;

create or replace function api.ap_in_out(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_base jsonb := coalesce(p_filters, '{}'::jsonb) - 'order_kind';
  v_company text := nullif(p_filters->>'brand', '');
  v_in jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if authz.only_brand() is not null then
    v_company := authz.only_brand()::text;
  end if;
  -- A api.kpi_months confere as permissões dos números (KPI-403) e os filtros (KPI-400).
  v_in := api.kpi_months(v_base || '{"order_kind": "invoiced"}');
  return jsonb_build_object(
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', x.month,
               'is_partial', x.is_partial,
               'in_cents', x.in_cents,
               'out_cents', x.out_cents,
               'out_by_company', x.by_company,
               'balance_cents', x.in_cents - x.out_cents)
             order by x.month desc), '[]'::jsonb)
        from (
          select e ->> 'month' as month, (e ->> 'is_partial')::boolean as is_partial,
                 coalesce((e ->> 'orders_total_cents')::bigint, 0) as in_cents,
                 coalesce((select sum(p.cents) from private.ap_paid_lines(
                             to_date(e ->> 'month' || '-01', 'YYYY-MM-DD'),
                             (to_date(e ->> 'month' || '-01', 'YYYY-MM-DD') + interval '1 month')::date - 1,
                             v_company) p), 0)::bigint as out_cents,
                 (select coalesce(jsonb_agg(jsonb_build_object('company', c.company, 'out_cents', c.cents)
                                            order by c.cents desc), '[]')
                    from (select p.company, sum(p.cents)::bigint as cents
                            from private.ap_paid_lines(
                                   to_date(e ->> 'month' || '-01', 'YYYY-MM-DD'),
                                   (to_date(e ->> 'month' || '-01', 'YYYY-MM-DD') + interval '1 month')::date - 1,
                                   v_company) p
                           group by 1) c) as by_company
            from jsonb_array_elements(v_in -> 'months') e
        ) x),
    'has_data', (v_in ->> 'has_data')::boolean,
    'updated_at', v_in -> 'updated_at');
end $$;
revoke all on function api.ap_in_out(jsonb) from public, anon;
grant execute on function api.ap_in_out(jsonb) to authenticated;
