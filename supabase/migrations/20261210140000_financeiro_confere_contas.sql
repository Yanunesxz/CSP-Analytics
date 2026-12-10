-- Migração · Contas a Pagar (decisão 0078): o Financeiro (a Paola) faz no Contas a Pagar tudo o que o dono faz (pedido
-- do dono em 10/12/2026: "deixe as mesmas funções do meu login APENAS na parte contas a pagar")
--
-- O que faz:
--   - O papel finance ganha review_payables: excluir comprovante e conta, Lixeira e restaurar, reler valores, reler
--     todas as contas, leitura pela IA (modelo e teto) e o resto do conferir. Fora do Contas a Pagar nada muda: ele
--     segue sem número de marketing, leads, tráfego, conectores, usuários e diagnóstico.
-- Risco: baixo. Só amplia o que o Financeiro faz dentro do Contas a Pagar.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   delete from mkt.role_permissions where role = 'finance' and action = 'review_payables';
-- Conferir (como o dono, no SQL Editor):
--   select action from mkt.role_permissions where role = 'finance' order by 1;

insert into mkt.role_permissions (role, action) values ('finance', 'review_payables')
on conflict (role, action) do nothing;
