# 0082 — "Reler todos com a IA" nos comprovantes a conferir

Data: 10/12/2026 · Pedido do Yan ("pode ler nele então, fazer todos de novo nele e arrumar direito")

## Decisão

Na aba "Comprovantes a conferir", o botão principal passa a ser "Reler todos com a IA": cada comprovante ainda sem
boleto é lido de novo, inteiro, pela IA (Opus, decisão 0081). O valor, a data e quem recebeu que ela leu corrigem o
que estava gravado; o que já bate fica como está. Comprovante já ligado não muda por aqui. "Só os sem valor" continua
para completar só o que falta. O aviso no fim diz quantos foram atualizados, quantos já estavam certos e quantos a IA
não leu (limite no Console, teto do dia ou fora do ar). Sem migração.

## Como reverter

Voltar o botão para `relerTodos('sem-valor')` em `modules/contas-a-pagar/index.tsx`.
