# 0078 — Financeiro faz no Contas a Pagar o mesmo que o dono

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedido do dono: "No da Paola, financeiro, deixe as mesmas funções do meu login
  APENAS na parte contas a pagar")

## Decisão

- O papel `finance` ganha `review_payables` no banco e `conferir_contas` na tela: excluir comprovante e conta,
  Lixeira e restaurar, reler valores e todas as contas, leitura pela IA (modelo e teto) e o resto do conferir.
- Fora do Contas a Pagar nada muda: o Financeiro segue só com o Contas a Pagar e as Configurações, sem número de
  marketing, leads, tráfego, conectores, usuários ou diagnóstico.
- A marca única do sócio (decisão 0062) não vale para o Financeiro: ele vê as quatro empresas, como o dono.
- Migração `20261210140000_financeiro_confere_contas.sql`.
