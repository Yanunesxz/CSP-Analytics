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
