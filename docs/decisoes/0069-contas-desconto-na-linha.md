# 0069 — Contas a Pagar: "Adicionar desconto" na linha e "Descartar" na leitura

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "nos boletos que a gente tem ter a opção de tipo 'adicionar
  desconto'", "e colocar observação se quiser" e "quando eu leio o boleto ele não entende, não tenho opção de excluir,
  só lançar mesmo com erro")
- **Complementa:** a decisão [0067](0067-contas-desconto.md).

## Decisão

- Botão "Adicionar desconto" (ou "Desconto", quando já tem) em cada conta em aberto, para quem edita contas. Abre uma
  janela com o valor e uma observação opcional (`mkt.ap_bills.discount_note`, até 500 letras). Em branco tira o
  desconto; sem desconto, a observação some. A lista mostra a observação junto do desconto.
- Na conferência da leitura do boleto, botão "Descartar": nada é gravado, o arquivo sai da tela e, se houver fila, vem
  o próximo.
- Migração `20261209240000_contas_desconto_observacao.sql` (`api.ap_set_discount` aceita `discount_note`;
  `api.ap_list` devolve).
- Desconto em % (pedido do dono em 09/12: "desconto tem que fazer cálculo por % também"): na janela "Adicionar
  desconto", a escolha "Em R$ · Em %"; no Editar e no Lançar Pix, basta escrever "5%". A tela calcula sobre o valor da
  conta, arredonda ao centavo e grava em centavos (o banco não muda). Sem valor na conta, a % não é aceita.
