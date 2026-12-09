# 0068 — Contas a Pagar: o escritório também liga comprovante ao boleto

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "Coloca botão de ligar pra Paola")
- **Muda:** a decisão [0056](0056-csp-contas-a-pagar.md), onde só o dono ligava comprovante à mão.

## Decisão

- Ação nova `link_payables` (na tela, `ligar_contas`) para dono, sócio e Financeiro (`finance`, a Paola).
- Com ela: "Ligar a X" e "Ligar todos" na aba Comprovantes e "Anexar comprovante" na linha do boleto
  (`api.ap_link_receipt` e `api.ap_attach_receipt` passam a conferir `link_payables`).
- Excluir comprovante, ler a IA e as demais conferências seguem com `review_payables` (dono e sócio).
- Migração `20261209230000_contas_financeiro_liga.sql`.
