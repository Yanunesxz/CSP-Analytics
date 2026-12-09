# 0073 — Contas a Pagar: o desconto impresso no boleto entra sozinho

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "tem que conferir se eles nao tem desconto esses outros boletos
  que ainda estao pendentes")
- **Junto com:** a [0072](0072-contas-valor-pago-liquido.md) (o valor pago é sempre o líquido).

## Decisão

- A leitura do boleto procura o desconto impresso: primeiro o "Valor líquido" menor que o valor (na mesma linha ou o
  último número da linha de baixo, como na tabela da fatura Braspress: 1.021,42 com líquido 854,32 = desconto
  167,10); depois "Desconto", "Abatimento" ou "(-) Desconto/Abatimento" com valor. A IA também devolve
  `desconto_centavos`. Juros e multa nunca contam; desconto zero ou maior que o valor é ignorado.
- Na conferência do boleto lido aparece "Desconto no boleto", já preenchido; ao salvar, vai para o desconto da conta
  (observação "Desconto impresso no boleto"). O valor do documento continua o mesmo.
- O card "Reler todas as contas" ganhou "Reler só as pendentes"; nas duas, a conta em aberto e sem desconto ganha o
  desconto que a releitura achar.
- Sem migração: usa `api.ap_set_discount`.
