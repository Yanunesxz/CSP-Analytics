# 0067 — Contas a Pagar: desconto na conta

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "Faça função desconto tbm pq boletos, algumas coisas podem ser que
  tenha desconto então no valor final não tem que mudar")
- **Complementa:** as decisões [0056](0056-csp-contas-a-pagar.md) e [0066](0066-contas-lancar-pix.md).

## Decisão

- Desconto à parte (`mkt.ap_bills.discount_cents`, padrão 0, nunca maior que o valor): o **valor do documento não
  muda**; a pagar = valor − desconto. Campo "Desconto" no Editar e no Lançar Pix (`api.ap_set_discount`).
- A lista mostra o valor a pagar e, embaixo, "valor com X de desconto".
- A ligação do comprovante (sozinha e "Ligar todos") aceita o valor cheio ou o valor já descontado.
- Juros e multa ficam de fora: o comprovante maior que o valor cai na regra de sempre (nome e até 20% de diferença).
- Migração `20261209220000_contas_desconto.sql`. O "reaplicar" do teste das migrações passa a aceitar função
  `language sql` (vai até o `$$;` que fecha o corpo).
