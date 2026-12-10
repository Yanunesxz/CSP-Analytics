# 0079 — Contas a Pagar: pesquisa em todas as contas e tudo na ordem do código

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedidos do dono: "use função pesquisar, deixe pra pesquisar todos de todos os
  boletos, até dos pagos e não pagos"; "coloque para sempre aparecerem em ordem")

## Decisão

- Campo "Pesquisar em todas" no topo do Contas a Pagar (`?busca=`, a partir de 2 letras). Procura em todas as contas,
  pagas e em aberto, de qualquer mês, sem olhar a aba nem os filtros dela; a empresa escolhida continua valendo.
- Acha pelo código, nome (sem acento), descrição, observação, Pix, nome do arquivo, linha digitável ou CNPJ (4
  dígitos ou mais), valor (1.234,56, também o pago e o com desconto) e código do comprovante ligado.
- No resultado, a conta paga mostra "Pago em" e o valor pago; Copiar, Agendar e Desconto só nas em aberto.
- Contas e comprovantes saem sempre na ordem do número do código (CAP-0001, CAP-0002...), no banco e na tela. Antes,
  as pendentes saíam pelo vencimento e as pagas pela data do pagamento. A ordenação por coluna da tabela continua.
- Migração `20261210150000_contas_pesquisa_e_ordem.sql` (só `api.ap_list`).
