# 0054 — Faturado pela nota do Control, lançado pelo dono

- **Data:** 2026-12-03
- **Status:** aceita em 2026-12-03 (o dono escolheu "só corrigir novembro agora" e pediu "da forma certa", pela data
  da nota, mesmo com pedido de outubro faturado em novembro)

## Contexto

O faturado do Resumo vinha do status "faturado" que o app dos representantes passa ao CRM, contado no dia do envio
do pedido (o CRM não guarda a data do faturamento). Em novembro de 2026 isso dava bem menos da metade do valor do
relatório "Listagem dos pedidos · Por Faturamento" do Control. Dois motivos: o pedido de setembro ou outubro faturado
em novembro caía no mês antigo, e só parte dos pedidos estava marcada como faturada no app. O valor também difere: o
CRM soma os itens do pedido; o Control traz o valor da nota.

## Decisão

- O dono lança o mês de faturados do Control, por marca: `mkt.erp_invoice_months` (o mês, com o total do relatório) e
  `mkt.erp_invoiced_orders` (número do pedido no ERP, dia da nota, valor e peças). Nada de cliente nem representante.
- No faturado (`order_kind = 'invoiced'` da `api.kpi_months`), o mês da marca que tem lista conta os pedidos e o valor
  dela, pelo dia da nota. O mês sem lista segue o status do app, no dia do envio, como antes.
- A lista não diz o cliente. No mês que veio dela, "de clientes novos" e "de quem já comprava" ficam "Sem dados", e
  origem, produto e "Quem mais vendeu" mostram só o que o app sabe. A tela diz isso (`invoiced_control_brands`).
- Enviado, clientes novos, custo por cliente e retorno dos anúncios não mudam.
- Como entra: `scripts/faturados-do-control.py` lê o PDF, confere a contagem e a soma com o total do relatório e gera
  o SQL; o dono cola no SQL Editor. O SQL gerado é dado da empresa e não vai para o repositório. Ninguém grava essas
  tabelas pela API.
- O fluxo da decisão 0004 continua: o CSP-MKT não fala com o Control. É o dono que traz o relatório.

## Depois

- Tela para o dono subir o PDF todo mês, sem SQL (ele deixou para depois).
- Para o faturado do Control ter cliente, vendedor, origem e produto, o CSP 360 precisa expor o número do pedido no
  ERP em `csp_mkt.pedidos`; aí cada nota casa com o pedido do app.
- Dia a dia e Visão geral seguem com pedido enviado.
