# 0080 — Confirmar antes de ligar comprovante a boleto

Data: 10/12/2026 · Pedido do Yan

## Decisão

Em "Comprovantes a conferir", o botão "Ligar a CAP-x" não grava direto: abre uma janela que mostra, item por item, o comprovante ao lado do boleto (código de pagamento, valor, nome, data paga × vencimento), em cor:

- verde: bate;
- amarelo: não bate (valor a mais ou a menos, nome diferente, pago depois do vencimento);
- neutro: não dá para comparar (falta o dado de um lado).

Só "Ligar e dar baixa" (ou "Ligar e marcar agendado") grava. Sem migração: a regra de comparação é só de tela (`conferenciaDaLigacao`, com teste); a ligação continua a mesma função do banco.

## Como reverter

Voltar o botão "Ligar a" para chamar `ligar` direto em `modules/contas-a-pagar/index.tsx`.
