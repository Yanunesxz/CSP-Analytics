-- Migração · Nome do representante só de app, pelo nome que o app grava no pedido do CSP 360
--
-- O que faz: ingest.upsert_sales_rep_app_logins passa a aceitar o campo "name" (opcional) no login sem pessoa do CRM.
--   O worker manda, para cada login de app que vendeu, o nome do usuário do app do pedido mais novo
--   (csp_mkt.pedidos.vendedor_nome). O nome vai para mkt.sales_reps.display_name só do representante só de app (sem
--   external_id): quem o CRM ligou a uma pessoa de usuarios fica com o nome de lá. Sem espaço nas pontas, até 150
--   letras; vazio não apaga o que havia.
-- Risco: baixo. Troca uma função de gravação do worker; o campo novo é opcional e nada mais muda.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar private.ingest_sales_rep_app_login de 20261103160900_ingestao.sql; -- do "create or replace" ao "end $$;"
-- Conferir (como o dono, no SQL Editor, depois de uma passada do CSP 360):
--   select code, external_id is not null as do_crm, display_name from mkt.sales_reps order by code;

create or replace function private.ingest_sales_rep_app_login(p_row jsonb, p_connector text, p_job text,
                                                              p_brand_id uuid, out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_brand_id uuid;
  v_rep uuid;
  v_name text := left(nullif(btrim(p_row #>> '{values,name}'), ''), 150);
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'sales_rep_app_login', array['app_login_key'],
                                     array['sales_rep_external_id', 'name'], array['brand', 'key.app_login_key']);
  if code is not null then
    return;
  end if;
  select b.id into v_brand_id from mkt.brands b where b.code = p_row ->> 'brand';
  if v_brand_id is null then
    code := 'UNKNOWN_BRAND';
    return;
  end if;
  if p_row #>> '{values,sales_rep_external_id}' is null then
    v_rep := private.rep_for_login(v_brand_id, p_row #>> '{key,app_login_key}');
    if v_name is not null then
      update mkt.sales_reps r set display_name = v_name
       where r.id = v_rep and r.external_id is null and r.display_name is distinct from v_name;
    end if;
    return;
  end if;
  select s.id into v_rep from mkt.sales_reps s
   where s.source = 'csp360' and s.external_id = p_row #>> '{values,sales_rep_external_id}';
  if v_rep is null then
    code := 'UNKNOWN_SALES_REP';
    return;
  end if;
  insert into mkt.sales_rep_app_logins as l (sales_rep_id, brand_id, app_login_key)
  values (v_rep, v_brand_id, p_row #>> '{key,app_login_key}')
  on conflict (brand_id, app_login_key) do update set sales_rep_id = excluded.sales_rep_id;
end $$;
