# 0083 — Pagar conta com cheque

Data: 10/12/2026 · Pedido do Yan ("lança função pro cheque, porque não tem comprovante, né")

## Decisão

- Em cada conta em aberto, o botão "Pagar com cheque" (ícone de nota) abre a janela com a foto do cheque, número
  (obrigatório), banco, valor (padrão: o valor a pagar, já com desconto), "bom para", categoria e observação.
- A foto entra na análise (pedido do dono: "aí tem a foto do cheque e entra na análise e observação e categoria"): a
  IA lê número, banco, valor e "bom para" (campos `numero_cheque` e `banco_cheque` na leitura de comprovante) e
  preenche a janela para conferir antes de dar baixa.
- O cheque é gravado como comprovante já ligado à conta (`mkt.ap_receipts.payment_kind = 'cheque'`, com
  `check_number` e `check_bank`), e a conta fica paga com a data do "bom para" e o valor do cheque
  (`api.ap_pay_by_check`). Só o cheque pode ficar sem arquivo; documento continua exigindo o arquivo.
- Pode quem liga comprovante: dono, sócio e financeiro (`link_payables`).
- No "Editar", "Comprovantes ligados" mostra "Cheque nº X (banco)"; excluir o cheque volta a conta a pendente.

Suposição a confirmar com o dono: cheque pré-datado conta como pago na data do "bom para", e não no dia em que foi
entregue.

## Como reverter

Ver o cabeçalho da migração `20261210170000_contas_cheque.sql`.
