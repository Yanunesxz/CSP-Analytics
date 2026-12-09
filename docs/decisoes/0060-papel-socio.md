# 0060 — Papel Sócio: Resumo simples e Contas a Pagar

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono para o Wesley: "so o resumo geral e so pra enviar os boletos";
  na escolha, "Resumo simples + Contas a Pagar")
- **Muda:** a decisão [0011](0011-papeis-desde-o-primeiro-pr.md) (lista de papéis ganha `partner`).

## Decisão

- Papel novo `partner` (Sócio): vê o Resumo simples como o Visualizador (as mesmas permissões de leitura que
  `api.kpi_months` pede, [0055](0055-visualizador-so-resumo.md)) e usa o Contas a Pagar inteiro, como o dono:
  enviar boleto e comprovante, pendentes, pagos, com pendência e ligar comprovante à mão (`view_payables`,
  `edit_payables`, `review_payables`). Não vê as outras telas, não mexe em usuários, tráfego nem conectores.
- O Wesley passa de dono para sócio por um `update` do dono no SQL Editor (está na migração
  `20261209120000_papel_socio.sql`). Fechar no banco, e não só esconder no menu, porque a tela esconder o botão não
  é segurança.
