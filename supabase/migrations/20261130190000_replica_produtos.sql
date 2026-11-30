-- Migração · Réplica dos produtos e dos itens dos pedidos do CSP 360 (produtos mais vendidos no Resumo)
--
-- O que faz: cria mkt.crm_products (o cadastro de produtos do CRM: marca, código e nome, lidos da view
--   csp_mkt.produtos) e mkt.crm_order_items (os itens de cada pedido: produto, quantidade, preço unitário e total, em
--   centavos, lidos de csp_mkt.pedido_itens), as funções do worker que gravam nelas (ingest.upsert_crm_products e
--   ingest.replace_crm_order_items) e a leitura por papel. Os itens de um pedido são trocados inteiros a cada leitura
--   do pedido; o item sem produto no cadastro (digitado à mão, ou de produto que a réplica ainda não leu) entra com
--   product_id nulo. Produto que some do CRM fica na réplica: o cadastro só cresce, e o item aponta para ele.
-- Risco: baixo. Só cria tabelas e funções novas; nada que já existe muda.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function ingest.replace_crm_order_items(uuid, jsonb), ingest.upsert_crm_products(uuid, jsonb),
--     private.ingest_crm_order_items(jsonb, text, text, uuid), private.ingest_crm_product(jsonb, text, text, uuid);
--   drop table mkt.crm_order_items, mkt.crm_products;
-- Conferir (como o dono, no SQL Editor, depois de uma passada completa do CSP 360):
--   select count(*) from mkt.crm_products;
--   select count(*), count(product_id) from mkt.crm_order_items;

create table if not exists mkt.crm_products (
  id uuid primary key default gen_random_uuid(),
  source mkt.data_source not null default 'csp360',
  external_id text not null,
  brand_id uuid not null references mkt.brands(id),
  code text not null check (length(code) between 1 and 64),
  name text not null check (length(name) between 1 and 150),
  last_seen_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now()),
  unique (source, external_id)
);
alter table mkt.crm_products enable row level security;
create index if not exists crm_products_brand on mkt.crm_products (brand_id);

create table if not exists mkt.crm_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references mkt.crm_orders(id) on delete cascade,
  product_id uuid references mkt.crm_products(id) on delete set null,
  quantity numeric(14, 3) not null check (quantity >= 0),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default date_trunc('milliseconds', now())
);
alter table mkt.crm_order_items enable row level security;
create index if not exists crm_order_items_order on mkt.crm_order_items (order_id);
create index if not exists crm_order_items_product on mkt.crm_order_items (product_id);

create or replace trigger crm_products_updated_at before update on mkt.crm_products
  for each row execute function private.set_updated_at();
create or replace trigger crm_order_items_updated_at before update on mkt.crm_order_items
  for each row execute function private.set_updated_at();

-- Leitura: como a dos pedidos (view_numbers) e o worker, que grava pelas funções ingest.*.
drop policy if exists crm_products_read on mkt.crm_products;
create policy crm_products_read on mkt.crm_products
  for select to authenticated using ((select authz.can('view_numbers')));
drop policy if exists crm_products_worker_read on mkt.crm_products;
create policy crm_products_worker_read on mkt.crm_products
  for select to mkt_worker using (true);

drop policy if exists crm_order_items_read on mkt.crm_order_items;
create policy crm_order_items_read on mkt.crm_order_items
  for select to authenticated using ((select authz.can('view_numbers')));
drop policy if exists crm_order_items_worker_read on mkt.crm_order_items;
create policy crm_order_items_worker_read on mkt.crm_order_items
  for select to mkt_worker using (true);

grant select on mkt.crm_products, mkt.crm_order_items to mkt_worker;

-- Produto (produtos): marca, código e nome. A marca vem pela sigla convertida, como no pedido.
create or replace function private.ingest_crm_product(p_row jsonb, p_connector text, p_job text, p_brand_id uuid,
                                                      out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_brand_id uuid;
  v_code text := left(btrim(p_row #>> '{values,code}'), 64);
  v_name text := left(btrim(p_row #>> '{values,name}'), 150);
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'crm_product', array['external_id'], array['code', 'name'],
                                     array['brand', 'key.external_id', 'values.code', 'values.name']);
  if code is not null then
    return;
  end if;
  if v_code = '' or v_name = '' then
    code := 'NOT_NULL';
    return;
  end if;
  select b.id into v_brand_id from mkt.brands b where b.code = p_row ->> 'brand';
  if v_brand_id is null then
    code := 'UNKNOWN_BRAND';
    return;
  end if;
  insert into mkt.crm_products as p (external_id, brand_id, code, name, last_seen_at)
  values (p_row #>> '{key,external_id}', v_brand_id, v_code, v_name, now())
  on conflict (source, external_id) do update
     set brand_id = excluded.brand_id, code = excluded.code, name = excluded.name,
         last_seen_at = excluded.last_seen_at;
end $$;

-- Itens de um pedido (pedido_itens): a lista inteira troca a que estava. Cada item: product_external_id (ou nulo),
-- quantity e unit_price_cents. O total é a conta no banco, arredondada ao centavo. Pedido que a réplica não tem
-- (fora da marca ou do status lido) é recusado com UNKNOWN_ORDER, sem gravar nada.
create or replace function private.ingest_crm_order_items(p_row jsonb, p_connector text, p_job text, p_brand_id uuid,
                                                          out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_order uuid;
  v_items jsonb := p_row #> '{values,items}';
  v_item jsonb;
  v_name text;
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'crm_order_items', array['order_external_id'], array['items'],
                                     array['key.order_external_id', 'values.items']);
  if code is not null then
    return;
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 500 then
    code := 'ROW';
    return;
  end if;
  for v_item in select e from jsonb_array_elements(v_items) e loop
    if jsonb_typeof(v_item) <> 'object' then
      code := 'ROW';
      return;
    end if;
    for v_name in select jsonb_object_keys(v_item) loop
      if v_name not in ('product_external_id', 'quantity', 'unit_price_cents') then
        code := 'UNKNOWN_FIELD';
        return;
      end if;
    end loop;
    if v_item ->> 'quantity' is null or v_item ->> 'unit_price_cents' is null then
      code := 'NOT_NULL';
      return;
    end if;
  end loop;
  select o.id into v_order from mkt.crm_orders o
   where o.source = 'csp360' and o.external_id = p_row #>> '{key,order_external_id}';
  if v_order is null then
    code := 'UNKNOWN_ORDER';
    return;
  end if;

  delete from mkt.crm_order_items i where i.order_id = v_order;
  insert into mkt.crm_order_items (order_id, product_id, quantity, unit_price_cents, total_cents)
  select v_order,
         (select p.id from mkt.crm_products p
           where p.source = 'csp360' and p.external_id = e ->> 'product_external_id'),
         (e ->> 'quantity')::numeric,
         (e ->> 'unit_price_cents')::bigint,
         round((e ->> 'quantity')::numeric * (e ->> 'unit_price_cents')::bigint)::bigint
    from jsonb_array_elements(v_items) e;
end $$;

create or replace function ingest.upsert_crm_products(p_run_id uuid, p_rows jsonb)
returns table (item integer, code text, is_refused boolean)
language sql security definer set search_path = pg_catalog, pg_temp as $$
  select * from private.ingest_batch(p_run_id, p_rows, array['csp360'], 'private.ingest_crm_product')
$$;

create or replace function ingest.replace_crm_order_items(p_run_id uuid, p_rows jsonb)
returns table (item integer, code text, is_refused boolean)
language sql security definer set search_path = pg_catalog, pg_temp as $$
  select * from private.ingest_batch(p_run_id, p_rows, array['csp360'], 'private.ingest_crm_order_items')
$$;

revoke all on function private.ingest_crm_product(jsonb, text, text, uuid),
  private.ingest_crm_order_items(jsonb, text, text, uuid)
  from public, anon, authenticated;
revoke all on function ingest.upsert_crm_products(uuid, jsonb), ingest.replace_crm_order_items(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function ingest.upsert_crm_products(uuid, jsonb), ingest.replace_crm_order_items(uuid, jsonb)
  to mkt_worker;
