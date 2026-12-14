# 0088 · Contas por empresa, meses anteriores e "quanto entrou e quanto saiu"

- **Data:** 2026-12-14
- **Pedido do dono:** "melhore pro Wesley ter uma visão da Plumene, tipo pra ele meio que vigiar as contas"; "separe melhor por fábrica, melhore a visualização"; "coloque os meses anteriores"; "no resumo geral, lá no final, coloque quanto entrou e quanto saiu"; "no resumo simples, quanto foi faturado pelo Control ... e quanto ele pagou de contas".

## Decisão

- **Resumo do Contas a Pagar por empresa** (`api.ap_overview`): um card por empresa, a Plumene primeiro, com pago no mês, em aberto até o fim do mês, vencidas sem agendamento, a vencer nos próximos 7 dias, agendadas, as categorias do mês em barras e os últimos 12 meses. "Ver só a <empresa>" filtra a tela toda (`?empresa=`). Sócio de uma empresa só recebe a dele do banco (decisão 0062).
- "Fábrica" lida como **empresa** (Corpo Sensual, Plumene, Alune, Corpo Natural). É suposição: se for fornecedor (facção, estamparia), a categoria já separa.
- **Meses anteriores** em `mkt.ap_history`: uma linha por pagamento das planilhas do Financeiro (mês, empresa, categoria, para quem, valor, de onde veio). Entram no pago do mês e nos 12 meses, nunca na lista de contas. Só leitura pela API; carga pelo SQL Editor, depois de o dono conferir a planilha de revisão.
- Categorias novas, das planilhas: Comissão, Facção, Estamparia e Salários.
- **Quanto entrou e quanto saiu** no fim do Resumo simples (`api.ap_in_out`), só para quem vê as contas (dono e sócio): entrou = o faturado do mês pela mesma regra do Resumo (decisão 0054); saiu = contas pagas + planilhas; diferença "Sobrou"/"Faltou". Marca filtrada = a empresa de mesmo nome; "as duas" = todas as empresas.

## Como reverter

Migração `20261214140000_contas_por_empresa_e_entrou_saiu.sql` (instruções no cabeçalho), tirar `PorEmpresa` do Resumo do Contas a Pagar e `EntrouESaiu` do Resumo simples.

## Ajuste (14/12, à tarde)

- As tabelas antigas do Resumo ("Pago por empresa e categoria" e "Pago nos últimos 6 meses") só viam as contas do sistema e mostravam os meses anteriores zerados. Saíram; no lugar, "Pago por empresa e categoria" e "Pago nos últimos 12 meses, por empresa" (uma coluna por empresa), as duas de `api.ap_overview`, com as planilhas.
