# 0090 — O visual do padrão é servido daqui

- **Data:** 2026-12-28
- **Status:** proposta em 2026-12-28. Vale quando o dono juntar o PR

## Contexto

O dono não quer mais o repositório do padrão aberto. O app carregava `tokens.css`, `componentes.css` e `diagnostico.js` de
lá, pelo jsDelivr. O jsDelivr diz que guarda as versões que já serviu, mas não garante, e o visual do app não pode
depender disso.

## Decisão

- Os três arquivos ficam em `apps/web/public/padrao/0.4.0/`, cópia exata da tag `v0.4.0`, conferida byte a byte com o que
  o jsDelivr servia. O `index.html` e a aba Diagnóstico apontam para essa pasta.
- Isto vale no lugar da seção 5 do padrão, que manda importar pelo jsDelivr.
- Ninguém edita os arquivos. Versão nova do padrão entra em pasta nova, com o número dela, e o endereço muda junto.

## Consequências

- O app não depende mais de endereço de fora para o visual, só da fonte.
- A versão do padrão continua a 0.4.0: a tela não muda.

## Como reverter

Reverter o PR. O app volta a depender da cópia guardada no jsDelivr.
