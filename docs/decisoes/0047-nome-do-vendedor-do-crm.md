# 0047 — Nome do vendedor vindo do CRM

- **Data:** 2026-11-30
- **Status:** aceita em 2026-11-30 (o dono pediu: "ao inves do numero consegue colocar o nome do representante??")

## Contexto

O top vendedores do Resumo mostrava o código (`REP-0003`) ou o apelido que o dono dava em Configurações (decisão
0046). Dar apelido a cada código é trabalho manual e o dono quer ver o nome sem cadastrar nada.

## Decisão

- A réplica traz o nome da pessoa da equipe do CSP 360 (`usuarios.nome` → `mkt.sales_reps.display_name`, migração
  `20261130210000`). Só o nome: e-mail, telefone e documento da equipe continuam fora.
- A tela mostra o **apelido** do dono, senão o **nome do CRM**, senão o **código**. O apelido vira opcional: serve
  para um nome mais curto ou para o representante que só aparece pelo login do app, sem pessoa no CRM.
- Quem vê os números vê o nome de quem vendeu (`api.kpi_months`, `api.list_sellers`). É dado pessoal da equipe, não
  de cliente, com a finalidade de acompanhar as vendas por pessoa.
- O nome nunca entra no contexto do Claude do Tráfego com IA (decisão 0020).

Substitui a 0025 na parte do vendedor: o código continua sendo a chave; a tela mostra o nome. O lead e o cliente
continuam sem nome.

## Alternativas consideradas

- **Só o apelido do dono (0046):** sem dado pessoal novo na réplica, mas o dono precisa nomear cada código à mão.

## Consequências

- Representante sem pessoa no CRM aparece pelo código até o dono dar um apelido ou o CRM ligar o login.
- Trocar o nome no CRM troca na tela na próxima leitura (5 min).
