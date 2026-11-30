# 0046 — Apelido do vendedor e o tipo pelo login no CRM

- **Data:** 2026-11-30
- **Status:** aceita em 2026-11-30 (o dono escolheu "Apelido dado no CSP-MKT"; o tipo pela regra dele: "hj que tem
  login no crm so vendedoras internas o resto é representante")

## Contexto

O Resumo ganhou o top vendedores do mês. Pela decisão 0025 o vendedor aparece só pelo código (`REP-0003`), o que não
diz nada a quem lê o Resumo no celular. O dono também quer separar as vendedoras internas dos representantes.

## Decisão

- O dono dá um **apelido** a cada código em Configurações (`mkt.sales_rep_nicknames`, gravado só por
  `api.set_sales_rep_nickname`, com a ação nova `name_sales_reps`, só do dono, sem o segundo fator). O nome continua
  fora da réplica do CRM: é o dono quem escreve, até 40 letras, e o banco recusa e-mail, telefone e documento.
- O **tipo** sai de `mkt.sales_rep_kind(external_id, crm_role)`: representante (`field_rep`) é quem tem o papel de
  representante no CRM ou só aparece pelo login do app (sem usuário no CRM); o resto é vendedora interna
  (`internal_seller`). Corrigido em 2026-11-30 (migração `20261130220000`): a primeira versão olhava só se havia
  usuário no CRM, mas o representante também é usuário lá, e as internas apareciam misturadas.
- No top vendedores, o filtro **Internas** mostra toda vendedora interna ativa, com zero quem não vendeu no mês;
  **Todos** mostra só quem vendeu.
- A tela mostra o apelido e, ao lado, o código; sem apelido, só o código.

Substitui em parte a 0025: o código continua sendo a chave, e o apelido é o rótulo que o dono escolheu.

## Alternativas consideradas

- **Nome do vendedor trazido do CRM, só para o dono:** sem cadastro a manter, mas muda a réplica mínima (decisão 0006)
  e pede mudar o CSP 360.
- **Manter só o código:** nada a fazer, mas o top vendedores fica ilegível para o Wesley.

## Consequências

- Vendedor novo aparece em Configurações sem apelido, até o dono dar um.
- Quem vende pelo app com um login que o CRM não liga a nenhum usuário (`usuarios.logins_app`) aparece como
  representante, com um código próprio, até o CRM fazer a ligação. A regra fica só em `mkt.sales_rep_kind`.
