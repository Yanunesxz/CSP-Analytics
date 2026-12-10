# 0084 — Várias notas num PDF só viram uma conta com a soma

Data: 10/12/2026 · Pedido do Yan ("tem a nota de facção que entra como boleto, que tem 3 páginas, e a soma delas é o
valor; aí o pagamento é para as 3")

## Decisão

- PDF com mais de uma página e sem linha digitável (nota, fatura, romaneio) vai inteiro para a IA (até 2,5 MB), que
  lê todas as páginas e devolve o valor de cada nota (`valores_das_notas`).
- Com duas notas ou mais, a conta entra com a soma como valor e a observação "3 notas somadas: R$ a + R$ b + R$ c =
  R$ total" (`somaDasNotas`, com teste: a soma é feita no código, não confiada à IA). Ela sempre passa pela
  conferência de quem envia.
- O comprovante do pagamento único, com o total, liga a essa conta pelas regras de sempre.
- Sem migração.

## Como reverter

Tirar `variasPaginas` e `somaDasNotas` de `lerUmBoleto` (EnviarBoleto.tsx).
