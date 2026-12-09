# 0070 — Contas a Pagar: lançar o boleto repetido mesmo assim e a Lixeira

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "e quando eu quiser lançar já tiver e eu quiser lançar mesmo
  assim tem que poder e coloca ngc da lixeira")
- **Muda:** a decisão [0058](0058-contas-repetido-edicao-massa-e-modelo.md), em que o boleto com a mesma linha nunca entrava.

## Decisão

- O código de barras deixa de ser único. No aviso "Este boleto já foi enviado", a caixa "Lançar mesmo assim" libera o
  Salvar; o banco só aceita com `allow_duplicate` e anota "Lançado mesmo repetido de CAP-XXXX" na observação. Os dois
  boletos aparecem em "Com pendência" como parecidos. Sem a caixa, continua recusando (CAP-409).
- No envio em massa, o repetido vai para "Conferir" (antes era descartado sozinho): lá dá para lançar mesmo assim ou
  descartar.
- Aba "Lixeira" (dono e sócio): boletos, Pix e comprovantes excluídos nos últimos 90 dias, com quem excluiu e
  "Restaurar" (`api.ap_trash`, `api.ap_restore`). O boleto volta como estava (as fotos a mais não voltam); o
  comprovante volta sem boleto ligado, para ligar de novo. Se já existe um igual, não restaura (CAP-409 exists).
- Comprovante repetido continua bloqueado (mesmo arquivo, Pix ou linha); fica para outro pedido se o dono quiser.
- Migração `20261209250000_contas_repetido_e_lixeira.sql`.
