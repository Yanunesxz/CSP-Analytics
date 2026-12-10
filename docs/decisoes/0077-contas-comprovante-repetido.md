# 0077 — Contas a Pagar: comprovante repetido analisado por inteiro e "Enviar mesmo assim"

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedido do dono: "o comprovante deixe no padrão ordem de sku"; "quero colocar pra
  se eu quiser mandar mesmo comprovante"; "analisar a data, o valor"; "mesmo valor mas data diferente use a regra de
  análise; na dúvida me fale")

## Decisão

- **Repetido certo** (bloqueia): o mesmo arquivo; ou o mesmo código de pagamento (linha ou Pix, entre comprovantes do
  mesmo tipo) com a mesma data e o mesmo valor (ou um deles faltando).
- **Dúvida** (pergunta): o mesmo código com outra data ou outro valor. O banco devolve CAP-409 `doubt:<código>` e a
  tela mostra "Parece o COMP-x..." para quem enviou decidir.
- **Enviar mesmo assim:** nos dois casos, botão na linha do arquivo; o comprovante entra com a nota "Enviado mesmo
  repetido de COMP-x" (sem o hash do arquivo e o Pix, que são únicos na tabela).
- Mesmo valor, dia e recebedor sem código igual continua entrando (decisão 0061: são pagamentos legítimos).
- A ligação ao boleto não muda: código > valor + nome, nunca só pelo valor (decisão 0071).
- Lista de "Comprovantes a conferir" em ordem de código (COMP-0001, COMP-0002...), pelo número.
- Migração `20261210130000_contas_comprovante_repetido.sql` (só `api.ap_add_receipt`).
