# 0072 — Contas a Pagar: o valor pago é sempre o líquido que saiu da conta

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "a IA tem que pegar e colocar o valor liquido correto" e "deixar
  isso como sempre prioridade nas analises")
- **Muda:** a [0071](0071-contas-comprovante-pela-ia-e-ligar-com-certeza.md) na leitura do valor do comprovante.

## Decisão

- No comprovante, o valor é o que saiu da conta: "Valor a pagar", "Valor pago", "Valor líquido", "Total pago" ou
  "Valor debitado", já com desconto, abatimento, juros e multa. O valor do título ou do documento só vale quando não
  há outro. Vale na leitura grátis do texto e nas instruções da IA. Ex.: Sicredi com título R$ 1.021,42, abatimento
  R$ 167,10 e valor a pagar R$ 854,32 grava R$ 854,32.
- Conta paga com valor pago menor que o do documento e sem desconto lançado: a diferença vira o desconto, com a
  observação "Abatimento no pagamento" (gatilho em `mkt.ap_bills`). O Resumo já soma o valor pago.
- Comprovante já ligado também pode ser corrigido (`api.ap_update_receipt`: valor, data, recebedor e linha); a conta
  paga segue o comprovante. Botão "Reler valores pagos" na aba Pagos relê os comprovantes do mês
  (`api.ap_paid_receipts`) e corrige o que estiver no valor do título.
- "Editar" em conta paga mostra "Valor pago (líquido)" (`api.ap_set_paid`) e não tenta mais mudar a forma de pagamento
  (o banco recusava, e a edição inteira falhava).
- Migração `20261209270000_contas_valor_pago_liquido.sql`.
