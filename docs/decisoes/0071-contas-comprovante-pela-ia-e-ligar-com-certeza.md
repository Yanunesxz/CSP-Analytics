# 0071 — Contas a Pagar: comprovante lido pela IA em qualquer formato e ligação nunca só pelo valor

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "mandou um monde de arquivo pdf la e nao leu nenhum de
  pagamento", "coloca pra ler o valor la tbm se for print, pdf ou qlq outro modelo", "nao pode ligar so pelo valor" e
  "primeiro o codigo de pagamento / depois valor / depois nome tem que conferir o maximo que da")
- **Muda:** as decisões [0061](0061-contas-copiar-repetido-e-agendado.md) (agendamento ligava com um único boleto do
  mesmo valor) e [0065](0065-contas-reler-todas-e-ligar-em-massa.md) ("Ligar todos" aceitava só o valor).

## Decisão

- Leitura do comprovante: o texto do PDF continua grátis quando traz valor e data. Se falta um dos dois, ou a leitura
  do texto falha, o arquivo vai para a IA: o PDF inteiro (até 2,5 MB, como documento), senão a imagem da 1ª página;
  foto e print vão como imagem. Antes, uma falha na leitura do texto gravava o comprovante vazio sem chamar a IA.
- Botão "Reler os sem valor (N)" em Comprovantes (quem edita): baixa cada comprovante sem valor ou sem data, lê de
  novo pelo mesmo caminho e preenche só o que faltava (`api.ap_update_receipt`), o que já tenta ligar sozinho.
- Ligação, na ordem: 1) código de pagamento (linha digitável/Pix igual, um só boleto); 2) valor **e** nome batendo
  juntos, um só boleto (empate pelo vencimento mais perto; empate de novo fica para conferir). Só o valor, ou só o
  nome, nunca liga: fica em "A conferir". Vale no banco (`mkt.ap_auto_link`, também para agendamento) e no "Ligar
  todos".
- Ações da linha em Pendentes mais compactas no computador: Copiar código, Anexar e o comprovante com texto; Boleto,
  Fotos, Agendado, Desconto e Editar só com ícone (com nome ao passar o mouse e para leitor de tela).
- Migração `20261209260000_contas_ligar_nunca_so_pelo_valor.sql`.
