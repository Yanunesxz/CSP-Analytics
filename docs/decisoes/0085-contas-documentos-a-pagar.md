# 0085 · "Documentos a pagar" como nome geral das contas

- **Data:** 2026-12-10
- **Pedido do dono:** "que nome poderiam botar em boletos e contas gerais" → "Documentos a pagar".

## Decisão

O que a tela chama de forma geral (boleto, nota de facção, fatura, Pix lançado) passa a se chamar **documento a pagar**:

- aba e botão "Enviar boleto" viram "Enviar documentos"; o título da tela, "Enviar documentos a pagar";
- textos de vazio, contagens ("documentos em aberto", "documentos pagos") e "Comprovante sem documento";
- descrição dos papéis em Usuários ("envia documentos a pagar e comprovantes").

Continua "Boleto" onde é o tipo de pagamento: o filtro Boletos · Pix · Todos, "Pago em boleto" e o botão do arquivo do boleto. Código, tabelas e rotas não mudam (`ap_bills`, `?aba=enviar`).

## Como reverter

Voltar os textos; não há dado nem migração.
