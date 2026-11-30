-- Migração · Nome do vendedor vindo do CSP 360 (top vendedores do Resumo com o nome de quem vendeu)
--
-- O que faz: põe mkt.sales_reps.display_name, o nome da pessoa da equipe como o CRM tem em usuarios.nome (lido da
--   view csp_mkt.usuarios), e faz ingest.upsert_sales_reps gravar esse nome. Nulo quando o CRM não tem: o
--   representante que só aparece pelo login do app, sem pessoa ligada no CRM. Sem espaço nas pontas, até 150 letras;
--   vazio vira nulo. Só o nome: e-mail, telefone e documento da pessoa continuam fora. O apelido que o dono dá
--   (mkt.sales_rep_nicknames) continua valendo antes deste nome nas telas.
-- Risco: baixo. Coluna nova que aceita nulo; a função do worker passa a aceitar o campo "name" (opcional) e o grava.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar private.ingest_sales_rep de 20261103160900_ingestao.sql; -- do "create or replace" ao "end $$;"
--   alter table mkt.sales_reps drop column display_name;
-- Conferir (como o dono, no SQL Editor, depois de uma passada do CSP 360):
--   select code, crm_role, display_name from mkt.sales_reps order by code;

alter table mkt.sales_reps add column if not exists display_name text
  check (display_name is null or (display_name = btrim(display_name) and length(display_name) between 1 and 150));

comment on column mkt.sales_reps.display_name is
  'Nome da pessoa da equipe no CSP 360 (usuarios.nome). Nulo no representante só de app, sem pessoa no CRM.';

-- Representante do CRM (usuarios): papel, se está ativo e o nome. O papel fora da lista mkt.rep_crm_role entra nulo,
-- sem recusar a linha (decisão 0041, item 8). O código REP- vem do gatilho e não anda na releitura.
create or replace function private.ingest_sales_rep(p_row jsonb, p_connector text, p_job text, p_brand_id uuid,
                                                    out code text, out dropped integer)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_role text := p_row #>> '{values,crm_role}';
  v_name text := left(nullif(btrim(p_row #>> '{values,name}'), ''), 150);
begin
  dropped := 0;
  code := private.ingest_row_problem(p_row, 'sales_rep', array['external_id'], array['crm_role', 'is_active', 'name'],
                                     array['key.external_id']);
  if code is not null then
    return;
  end if;
  if not coalesce(v_role = any (private.domain_codes('mkt.rep_crm_role')), false) then
    v_role := null;
  end if;
  insert into mkt.sales_reps as s (external_id, crm_role, is_active, display_name, last_seen_at)
  values (p_row #>> '{key,external_id}', v_role, coalesce((p_row #>> '{values,is_active}')::boolean, true), v_name,
          now())
  on conflict (source, external_id) do update
     set crm_role = excluded.crm_role, is_active = excluded.is_active, display_name = excluded.display_name,
         last_seen_at = excluded.last_seen_at;
end $$;

revoke all on function private.ingest_sales_rep(jsonb, text, text, uuid) from public, anon, authenticated;
