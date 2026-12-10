# 0076 — Contas a Pagar: tela do celular

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedido do dono: "melhora experiencia pro celular de alguma forma sem mexer na do PC")

## Decisão

- Tudo só abaixo de 768px (`@media (max-width: 768px)` em `apps/web/src/index.css`): o computador fica igual
  (conferido por comparação de imagem em 1280px, antes e depois, sem nenhum pixel diferente).
- Cada conta vira um card que cabe na tela: rótulo à esquerda, valor à direita sem cortar, listas de escolha
  (Categoria, No sistema) no resto da linha, pendências quebrando.
- As ações ficam numa linha própria no fim do card, quebrando, com 44px de toque; "Copiar código" ocupa a linha inteira.
- Filtros: Empresa e Mês lado a lado, "Enviar comprovantes" embaixo.
- As abas rolam de lado e a aba aberta fica sempre à vista (rolagem só quando não cabem; no computador não muda nada).
- Sem migração.
