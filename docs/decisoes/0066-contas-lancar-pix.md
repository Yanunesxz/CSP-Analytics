# 0066 — Contas a Pagar: lançar Pix à mão, com observação e mais de uma foto

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "Coloca opção de lançar pix e junto com pix outra foto e escrito
  uma observação"; "Vai ser um lançamento agora de pix para linha"; "Aí tem que ser pix observação e etc")
- **Complementa:** a decisão [0064](0064-contas-area-de-pix.md).

## Decisão

- Botão **"Lançar Pix"** no topo do Contas a Pagar, para quem envia (inclusive na tela de enviar boleto): empresa,
  para quem, chave Pix ou copia e cola, valor, pagar até, categoria, observação e até 5 fotos ou PDFs (o print do
  Pix, a nota, o pedido), todas opcionais. Obrigatórios: empresa, para quem e valor. Entra como Pix
  (`api.ap_create_pix`).
- `mkt.ap_bills.file_path` passa a ser opcional (Pix sem foto). A primeira foto vira o arquivo da conta; as outras
  ficam em `mkt.ap_bill_files`.
- Botão **"Fotos"** em toda conta da lista: mostra o arquivo e as fotos a mais (`api.ap_bill_files`) e, para quem
  envia, "Adicionar foto" (`api.ap_add_bill_file`, até 10 a mais). Num Pix sem foto, a primeira vira o arquivo dele.
- Conta sem foto não vira comprovante na releitura (não há arquivo; o banco já recusa, CAP-422).
- Migração `20261209210000_contas_lancar_pix.sql`.

## Consequências

- O sócio de uma empresa só abre a foto a mais que ele mesmo subiu (a regra do bucket olha o arquivo da conta e os
  comprovantes; não foi mudada aqui).
