# 0048 — Venda do lead feita direto no ERP

- **Data:** 2026-11-30
- **Status:** aceita em 2026-11-30 (o dono: "teve venda de lead que veio daqueles links, corrija direito os dados")

## Contexto

O "Comparar canais" mostrava site, SEO e GEO sem venda. Pelo CRM, de agosto a novembro, 351 negócios vieram do site,
do ChatGPT e do Google, todos com cadastro de cliente. Nenhum tem pedido no CRM, nem no mesmo cadastro nem em outro
com o mesmo documento, telefone ou e-mail. O CRM não duplica: o lead do site e o pedido do app procuram o mesmo
`clientes.id`. Três desses clientes têm compra no retrato do ERP e nenhum pedido no app: compraram direto no ERP,
e a regra do cliente novo (decisão 0012, 1º pedido enviado no CRM) não via essa venda.

## Decisão

- Em `api.kpi_months`, cada origem de `by_origin` ganha `erp_buyers`, `erp_new_customers` e `erp_total_cents`. Conta
  o cliente com lead daquela origem, sem pedido enviado no CRM na marca, cujo retrato do ERP
  (`crm_customer_brands.erp_last_purchase_on`) mostra compra da marca no dia do lead ou depois.
- O mês é o da última compra do retrato, porque o retrato não traz a primeira (decisão 0042).
- É cliente novo quando a compra do ERP mais antiga já vista (`erp_earliest_purchase_on`) é do dia do lead ou depois.
  Só então o total do retrato conta como venda do lead. Para quem já comprava, o total mistura compras de antes do
  lead e fica de fora: o cliente conta como comprador, sem valor.
- A origem é a do primeiro lead do cliente antes da compra, como na decisão 0031.
- Em "As duas", o lead de uma marca vale para a compra de qualquer marca, como o cliente novo do grupo (decisão
  0030): o lead do ChatGPT na Corpo Sensual que comprou Plumene conta. Com a marca escolhida, só o lead sem marca ou
  da mesma marca (migração `20261201130000`).
- O "Comparar canais" soma esses clientes novos e esse valor em "Clientes novos" e "Vendas", e diz quantos
  compraram direto no ERP.
- Os outros números do Resumo (clientes novos do mês, pedidos) não mudam: continuam pelo pedido do CRM.

## Alternativas consideradas

- **Chave pseudônima de documento ou telefone para juntar cadastros:** recusada. O CRM já deduplica com o dado
  completo, e um hash com sal fixo continua sendo dado pessoal (decisão 0006).
- **Repartir as vendas do site entre SEO, GEO e direto pela proporção de visitas do GA4:** recusada. O CRM já separa
  a origem (o ChatGPT chega com `utm_source=chatgpt.com` e o Google com UTM), então não há venda do site a repartir.

## Consequências

- O valor do ERP é um total de cerca de 24 meses, então pode passar do que foi comprado no mês. Para um cliente novo
  depois do lead, esse total é tudo o que ele comprou desde o lead.
- Quando a compra passar pelo app, o pedido do CRM vale e o ERP deixa de contar para aquele cliente e marca.
