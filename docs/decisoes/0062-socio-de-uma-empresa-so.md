# 0062 — Sócio de uma empresa só

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "acesso do junin eu quero que ele veja APENAS o da Plumene";
  "do Alvaro tbm só contas a pagar e resumo mas o dele so da plumene")
- **Muda:** a decisão [0060](0060-papel-socio.md) (o Sócio pode ter uma empresa só).

## Decisão

- `mkt.profiles.only_brand` (marca, que também é a empresa do Contas a Pagar: `cs` ou `plumene`). Vazio = vê todas,
  como todo perfil de hoje. Só o dono põe, no SQL Editor.
- A trava fica no banco, não na tela:
  - `mkt.parse_filters`, o filtro de toda função `kpi_*`, troca a marca pedida pela dele;
  - `api.ap_list` e `api.ap_summary` trocam a empresa pedida pela dele; dos comprovantes sem boleto, ele só vê os que
    enviou;
  - um gatilho em `mkt.ap_bills` recusa (CAP-403) criar, mudar ou apagar boleto de outra empresa, venha de qualquer
    função; o comprovante que ele sobe só liga sozinho a boleto da empresa dele;
  - a leitura dos arquivos do bucket só abre boleto da empresa dele e comprovante dele ou ligado a boleto dele.
- A tela lê `api.my_only_brand()`, some com o seletor de marca, fixa a marca e deixa só a empresa dele nos seletores.
- Migração `20261209170000_socio_so_plumene.sql`.
