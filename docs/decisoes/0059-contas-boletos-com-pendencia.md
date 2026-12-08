# 0059 — Contas a Pagar: boletos com pendência

- **Data:** 2026-12-08
- **Status:** aceita em 2026-12-08 (pedido do dono: "crie aba boletos com pendencias e tbm coloque para opção de
  mandar msm com pendencia")
- **Muda:** a decisão [0058](0058-contas-repetido-edicao-massa-e-modelo.md) (o boleto parecido com outro e a linha
  que não fecha travavam o envio).

## Decisão

- **Pendência é calculada, não gravada:** `mkt.ap_bill_issues(b)` diz na hora o que falta ou está em dúvida
  (sem beneficiário, sem valor, sem vencimento, sem linha digitável nem código de barras, parecido com outro boleto
  pela regra do repetido). Quem completa em Editar tira o boleto da lista sem outro passo.
- **Aba "Com pendência"** (`api.ap_list` com `tab = 'issues'`): os em aberto com alguma pendência. Em "Pendentes"
  cada boleto ganha a coluna Pendência, com uma etiqueta de atenção por item, para o Wesley não pagar sem ver.
- **Mandar mesmo com pendência:** no formulário, quando falta dado o botão vira "Salvar com pendência"; quando a
  linha não fecha, o valor não se entende ou o boleto parece repetido, aparece "Salvar mesmo com pendência". A linha
  que não fecha não vai ao banco: fica nas Observações. No lote, "Salvar todos com pendência" salva os que ficaram
  para conferir. A empresa continua obrigatória, e o boleto com a mesma linha continua bloqueado.

- **Aba "Enviar comprovantes"** (pedido do dono: "melhore a aba de comprovantes tanto quanto a outra de enviar
  boleto"): o envio de comprovantes sai da janela e ganha aba própria, com a área grande, foto, vários e `.zip`.
  "Comprovantes a conferir" mostra só os que não ligaram sozinhos a um boleto, para ligar à mão.

- **Excluir boleto** (pedido do dono: "deixe opçao de exluir boleto tbm"): em Editar, com confirmação, para quem
  envia ou confere; só boleto em aberto e sem comprovante (pago é histórico do caixa). Antes de apagar, a linha
  inteira vai para `mkt.ap_deleted_bills`; o arquivo fica no bucket.

## Por quê

A Paola não pode travar na foto ruim: manda e alguém completa depois, com a lista do que falta à vista.
