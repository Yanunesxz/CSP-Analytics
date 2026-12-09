-- Migração · Papel Sócio (pedido do dono em 09/12/2026, para o Wesley: "so o resumo geral e so pra enviar os boletos")
--
-- O que faz: cria o papel "partner" (Sócio): vê o Resumo simples como o Visualizador (as mesmas permissões de
--   leitura que a api.kpi_months pede) e usa o Contas a Pagar inteiro, como o dono (enviar boleto e comprovante,
--   ver pendentes e pagos, ligar comprovante à mão). Não vê as outras telas nem mexe em usuários, tráfego ou
--   conectores. A troca do Wesley de dono para sócio é um update no SQL Editor, feito pelo dono (abaixo).
-- Risco: baixo. Um valor novo na lista de papéis e as permissões dele; nenhum perfil muda sozinho.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   update mkt.profiles set role = 'owner' where role = 'partner';
--   delete from mkt.role_permissions where role = 'partner';
--   alter domain mkt.role drop constraint role_check;
--   alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager', 'viewer', 'finance'));
-- Conferir (como o dono, no SQL Editor):
--   select role, string_agg(action, ', ' order by action) from mkt.role_permissions group by role order by role;
-- Trocar uma pessoa para sócio (o dono, no SQL Editor):
--   update mkt.profiles set role = 'partner' where id = (select id from auth.users where lower(email) = '...');

alter domain mkt.role drop constraint role_check;
alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager', 'viewer', 'finance',
  'partner'));

insert into mkt.role_permissions (role, action)
select 'partner', unnest(array['view_numbers', 'view_leads', 'view_traffic', 'view_connectors', 'edit_settings',
                               'view_payables', 'edit_payables', 'review_payables'])
on conflict (role, action) do nothing;
