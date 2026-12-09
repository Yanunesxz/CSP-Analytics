# 0063 — Contas a Pagar: o nome do beneficiário que já existe

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedido do dono: "ja tem nomes padroes em alguns boletos mas ta puxando uns nomes
  nada ve mesmo que seja o mesmo modelo de boleto"; "Fransci... nao termina de escrever o nome todo completo")
- **Complementa:** as decisões [0057](0057-contas-foto-lote-e-ia-de-reserva.md) e [0058](0058-contas-repetido-edicao-massa-e-modelo.md).

## Decisão

- `api.ap_payees()` devolve os beneficiários já gravados, um por CNPJ (ou pelo nome, sem CNPJ), com a grafia mais
  usada. O sócio de uma empresa só ([0062](0062-socio-de-uma-empresa-so.md)) vê só os da empresa dele.
- Ao ler um boleto (texto do PDF, foto ou IA), o nome lido é trocado pelo nome que já existe:
  1. pelo mesmo CNPJ do beneficiário, mesmo com o nome lido errado;
  2. sem CNPJ, pelo nome igual (sem acento, LTDA, ME, SA), cortado ("Fransci" → "Francisco...") ou quase igual
     (80% parecido);
  3. outro CNPJ nunca casa; dois nomes empatados, ou nada parecido, deixa o nome lido.
- O campo Beneficiário completa enquanto a pessoa digita, com a lista dos nomes já usados; escolher um nome preenche
  o CNPJ dele, se estiver vazio.
- A regra fica no front (`nomeConhecido`, com teste), porque só escolhe o texto que a pessoa confere antes de salvar;
  o banco segue gravando o que vier.
- Migração `20261209180000_contas_nomes_conhecidos.sql`.
