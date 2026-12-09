# 0061 — Contas a Pagar: copiar código, comprovante repetido e pagamento agendado

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "copiar link para pagamento" nos pendentes, "nao deixar
  compovante repetido" e "quando ja for agendado deixa la assim pagamento ja agendado e da o filtro")
- **Muda:** a decisão [0057](0057-contas-foto-lote-e-ia-de-reserva.md) (envio de comprovante) e a [0059](0059-contas-boletos-com-pendencia.md) (lista).

## Decisão

- **Copiar código:** botão nos Pendentes que copia a linha digitável só com números, pronta para colar no banco.
  Boleto não tem link de pagamento; a linha é o que o app do banco aceita.
- **Comprovante repetido bloqueia:** o navegador manda o SHA-256 do arquivo (`ap_receipts.file_hash`, único);
  o banco recusa com CAP-409 o mesmo arquivo, o mesmo ID do Pix ou a mesma linha digitável já ligada a outro
  comprovante, e diz o código do que já existe. Mesmo valor, dia e beneficiário NÃO bloqueia (dois boletos iguais
  pagos no mesmo dia são legítimos).
- **Pagamento agendado:** `ap_bills.scheduled_at`/`scheduled_by`, marcado e desmarcado por
  `api.ap_mark_scheduled` (quem edita contas; recusa boleto pago). Etiqueta "Pagamento agendado" na linha e filtro
  Todos · A agendar · Pagamento agendado nos Pendentes (`?agendado=sim|nao`). Agendado continua pendente até chegar
  o comprovante.
- Migração `20261209130000_contas_repetido_e_agendado.sql`.

## Complemento de 2026-12-09 (pedido do dono: "os a conferir ja ta certo ... ja deixa eles atrelados e fala que ta com pagamento agendado")

- O **comprovante de agendamento** liga ao boleto como os outros, mas não dá baixa: o boleto fica em aberto com
  "Pagamento agendado". Liga sozinho quando um único boleto em aberto tem a melhor nota (o mesmo valor já basta);
  pagamento continua só com certeza (linha igual, ou valor e nome iguais). Desligar o agendamento tira o agendado.
- A linha e o Pix só contam como repetidos entre comprovantes do mesmo tipo: o comprovante do pagamento de um boleto
  agendado traz a mesma linha do agendamento e precisa entrar.
- Limpeza única dos repetidos já enviados (sem boleto, mesma linha, ou mesmo nome de arquivo e valor, ou mesmo dia,
  valor e recebedor; fica o ligado ou o mais antigo), com cópia em `mkt.ap_deleted_receipts`. Os agendamentos
  parados em "A conferir" passam pela ligação de novo. Migração `20261209150000_contas_agendamento_e_limpeza.sql`.

## Complemento 2 de 2026-12-09 (pedidos do dono: comprovante sem data e valor que não ligava; "comprovante 0001 e 0002 tem o mesmo boleto")

- Ligar à mão o comprovante que a leitura não completou: o valor vem do boleto e a data do dia do envio, com nota no
  comprovante.
- Excluir comprovante (`api.ap_delete_receipt`, quem confere), com cópia em `mkt.ap_deleted_receipts`; o boleto só
  volta a pendente se ficar sem comprovante. Limpeza única: dois comprovantes do mesmo tipo no mesmo boleto, fica o
  mais antigo. Migração `20261209160000_contas_ligar_sem_leitura.sql`.
