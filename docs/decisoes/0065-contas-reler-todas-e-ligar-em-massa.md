# 0065 — Contas a Pagar: reler todas as contas, comprovante no lugar certo e ligar em massa

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "preciso analisar TODOS dnv"; "todos print fotos e tudo que vc
  separe"; "oq é pix vai pro pix oq é boleto vai pro boleto e oq é comprovante vai pro comprovante"; "temq ue ter botao
  pra atrelar os comprovantes em massa"; "e nao so pelo valor, tbm olhar o nome se nao for nome fazer pelo valor se nao
  for valor oq tiver")
- **Complementa:** as decisões [0063](0063-contas-nome-do-beneficiario-conhecido.md) e
  [0064](0064-contas-area-de-pix.md).

## Decisão

- **Comprovante enviado como boleto vai para os comprovantes.** A leitura reconhece o comprovante pelo texto
  (`pareceComprovante`: "comprovante" com id do Pix, "pagamento/transferência realizada", "valor pago" ou "data do
  pagamento"; boleto com "Pagável em qualquer banco" ou "Ficha de compensação" nunca é) ou pela IA (`tipo_documento`).
  No envio, um ou em massa, ele é gravado como comprovante e o banco tenta ligar ao boleto.
- **Reler todas as contas** (card no Resumo, só quem confere): baixa o arquivo de cada conta (até 500) e lê de novo com
  a leitura de hoje. Troca o nome (o conhecido ou o da IA) e o CNPJ; o resto só preenche o que está em branco, para
  não desfazer o que alguém digitou. A linha achada faz a conta virar boleto (regra da 0064); conta Pix ganha o código
  Pix. Conta em aberto e sem comprovante que era comprovante vira comprovante (`api.ap_bill_to_receipt`: cópia em
  `mkt.ap_deleted_bills`, mesmo arquivo, nota no comprovante, liga sozinho quando não há dúvida). Roda em segundo
  plano e mostra o que mudou. Usa leituras da IA, dentro do teto do dia.
- **Ligar todos** (aba Comprovantes, só quem confere): para cada comprovante solto, o boleto em aberto pelo nome e
  valor juntos; senão, só pelo nome (o de valor mais perto, até 20%); senão, só pelo valor; senão, o único candidato
  do banco. Mesmo valor em dois boletos: o de vencimento mais perto da data do pagamento. Empate fica para escolher à
  mão. Um boleto não vai para dois comprovantes na mesma rodada.
- Migração `20261209200000_contas_boleto_vira_comprovante.sql`.

## Por quê

Contas antigas foram lidas antes do nome conhecido, da IA no nome e da área de Pix, e parte delas era comprovante.
Reler à mão uma por uma não escala; ligar comprovante por comprovante também não.

## Consequências

- Reler gasta uma leitura de IA por foto e por nome que não bate: com muitas contas, pode bater o teto do dia; o que
  não leu fica "Sem mudança" e dá para rodar de novo no dia seguinte.
- O nome passa a ser trocado pela releitura, mesmo se alguém tinha corrigido à mão para um nome que a leitura não
  reconhece. Quem confere vê a lista do que mudou.
