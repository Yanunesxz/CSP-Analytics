-- Migração · Visualizador vê o Resumo simples (decisão 0055)
--
-- O que faz: dá ao papel "viewer" a permissão view_leads. A api.kpi_months (Resumo simples, mês a mês) e a
--   api.kpi_days (Dia a dia) pedem view_numbers e view_leads (a kpi_months também view_traffic e view_connectors, que
--   o viewer já tinha), e as duas rodam com a RLS de quem chama: sem view_leads o Visualizador recebia KPI-403 e o
--   Resumo não abria. A lista de leads continua sem dado pessoal (réplica mínima, decisão 0006); a tela do Visualizador
--   só abre o Resumo simples e as Configurações (packages/shared/src/rules.ts, ROTAS_PROTEGIDAS).
-- Risco: baixo. Só acrescenta uma linha em mkt.role_permissions; nenhuma política nova.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   delete from mkt.role_permissions where role = 'viewer' and action = 'view_leads';
-- Conferir:
--   select role, string_agg(action, ', ' order by action) from mkt.role_permissions group by role order by role;

insert into mkt.role_permissions (role, action) values ('viewer', 'view_leads')
on conflict (role, action) do nothing;
