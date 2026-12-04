# 0055 — Visualizador vê só o Resumo simples

- **Data:** 2026-12-04
- **Status:** aceita em 2026-12-04 (o dono escolheu "Visualizador = só Resumo", valendo para o João; pedido para o login do Fabian: "ele tem que ver leads", "a tela de
  resumo apenas que aparece pra ele")

## Contexto

O papel Visualizador (decisão 0045) tinha `view_numbers`, `view_traffic`, `view_connectors` e `edit_settings`, sem
`view_leads`. O Resumo simples lê `api.kpi_months` e `api.kpi_days`, que pedem `view_leads` e rodam com a RLS de
quem chama: o Visualizador recebia "sem acesso" (KPI-403) e não via o Resumo, que é justamente a tela que ele
precisa. E o menu dele abria todas as outras telas de números, o Tráfego com IA e os Conectores.

## Decisão

- No banco, o Visualizador ganha `view_leads` (migração `20261204120000_visualizador_so_resumo.sql`). Ele passa a
  ver as contagens de leads do Resumo. A réplica de leads não tem nome, telefone nem e-mail (decisão 0006).
- Na tela, o Visualizador só abre o **Resumo simples** e as **Configurações**. Uma ação de tela nova, `ver_painel`
  (dono e gestor de tráfego), protege Visão geral, Chegada de clientes, Base de clientes, Canais, Instagram e SEO e
  GEO; Leads, Tráfego com IA e Conectores continuam pedindo `ver_leads`, `ver_trafego_ia` e `ver_conectores`, que o
  Visualizador não tem no `rules.ts`. Quem é Visualizador e abre o início vai direto para o Resumo.
- Vale para todo Visualizador (João e Fabian).

## Consequências

- `ver_painel` é só da tela: no banco o Visualizador continua com `view_numbers`, `view_traffic` e
  `view_connectors`, que a `api.kpi_months` pede. Pela API ele ainda consegue ler os números das outras telas e a
  lista de leads sem dado pessoal. É o mesmo alcance de dado do Resumo, só sem a tela; travar no banco pediria
  reescrever as funções do Resumo com `security definer`.
- Os avisos que o banco manda ao Visualizador não mudam (conector parado, gasto perto do limite, custo por lead alto
  e o resumo da semana).
- O `PERMISSOES` do `rules.ts` deixa de ser o espelho exato de `role_permissions` para o Visualizador; a diferença
  está anotada no próprio arquivo.
