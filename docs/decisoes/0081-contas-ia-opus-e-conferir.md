# 0081 — Comprovante lido inteiro pelo Opus e a tela "Conferir"

Data: 10/12/2026 · Pedido do Yan ("tem que colocar pra analisar inteiro e com opus todos"; "deixe opus como padrão";
"aba de comparação entre o comprovante indicado e o comprovante, uma aba mais tipo conferir")

## Decisão

- Todo comprovante passa pela IA, com o arquivo inteiro (PDF até 2,5 MB, senão a imagem da 1ª página; foto e print
  como estão). Antes, a IA só entrava quando o texto não achava valor ou data, e um print de "Pix enviado" com o valor
  bem legível (COMP-0163) ficou sem valor.
- O valor, a data e quem recebeu lidos pela IA valem mais que os do texto; a linha digitável e o id do Pix seguem do
  texto, que copia os números exatos. Sem IA (teto, fora do ar, demonstração), fica o texto.
- O Opus 5.5 é o modelo padrão (migração `20261210160000`, e no código da função da Vercel); o comprovante é lido com
  esforço médio. O modelo segue trocável no card "Leitura pela IA".
- "Ligar a CAP-x" vira "Conferir com CAP-x": a janela larga mostra o arquivo do comprovante e o do boleto lado a lado,
  com a comparação em cor (0080), e só grava em "Ligar e dar baixa".

## Custo

O Opus custa mais que o Sonnet e agora lê todo comprovante. O limite em dólar fica no Console da Anthropic
(workspace CSP Contas); o teto de leituras por dia, no card "Leitura pela IA".

## Como reverter

Trocar o modelo no card (ou `update mkt.ap_settings set ai_model = 'claude-sonnet-5-5'`) e voltar o retorno antecipado
em `lerComprovante` (EnviarComprovante.tsx).
