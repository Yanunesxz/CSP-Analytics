# 0074 — Contas a Pagar: excluir o comprovante já ligado à conta

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedido do dono: "lance o excluir comprovante")
- **Junto com:** a [0070](0070-contas-repetido-mesmo-assim-e-lixeira.md) (Lixeira).

## Decisão

- O "Editar" de uma conta com comprovante mostra "Comprovantes ligados": código, tipo (pagamento ou agendamento),
  valor, data e "Ver" (`api.ap_bill_receipts`).
- Quem confere (dono e sócio) tem "Excluir" em cada um, com confirmação na linha que diz o que acontece com a conta:
  o único pagamento faz a conta voltar a pendente; o único agendamento tira o agendado; havendo outro igual, a conta
  fica como está. A cópia vai para a Lixeira (90 dias), como no "Excluir" da aba Comprovantes
  (`api.ap_delete_receipt`, que já existia).
- O escritório vê a lista, sem excluir.
- Migração `20261210120000_contas_comprovantes_da_conta.sql`.
