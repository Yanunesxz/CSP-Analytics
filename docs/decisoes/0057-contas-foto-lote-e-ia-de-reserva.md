# 0057 — Contas a Pagar: foto, comprovantes em lote e IA como reserva

- **Data:** 2026-12-08
- **Status:** aceita em 2026-12-08 (pedidos do dono: "tem que colocar também a opção da pessoa mandar foto do boleto e
  print do comprovante"; "uma aba de botar boleto de forma maior aonde a Paola só vai mandar o boleto"; "o pagamento
  só mediante print"; "ele pode ir lançando vários de uma vez, pq ele paga só em papel"; "categoria tem que ser
  automática... isso tudo tem que ser automático, só deixa obs"; "eu tenho créditos de API no claude, vamos usar eles")
- **Muda:** a decisão [0056](0056-csp-contas-a-pagar.md) (leitura sem IA; só PDF; "Pago sem comprovante").

## Decisão

- **Foto e print entram** (JPG, PNG, WEBP, HEIC), além do PDF, no bucket privado; o original fica como veio.
- **Leitura em três degraus, do grátis ao pago:** (1) texto do PDF (pdf.js); (2) OCR no navegador (tesseract.js,
  servido do próprio site em `/ocr/`, sem chave) para foto e PDF escaneado; (3) **IA como reserva**, só quando os
  dois primeiros não acharam linha digitável, valor ou vencimento (ou, no comprovante, valor ou data), e para a
  categoria que nada mais sabe. A linha digitável que a IA lê só vale se os dígitos verificadores fecharem, e então
  o valor e o vencimento saem dela, não da IA (`juntarBoletoDaIa`, `juntarComprovanteDaIa` em `packages/shared`).
- **Onde a IA roda:** função da Vercel `apps/web/api/ler-documento.ts`, modelo Claude Haiku (o mais barato que lê
  imagem; trocável pela variável `ANTHROPIC_MODEL`), saída em JSON com esquema fechado. A chave
  `ANTHROPIC_API_KEY` fica só nas variáveis da Vercel, num workspace da Anthropic com limite de gasto mensal; nunca
  `VITE_`, nunca no navegador. Exceção registrada à regra "Claude API só no worker" (0001): é leitura sob demanda
  de quem está na tela, sem servidor próprio para isso.
- **Quem pode e quanto:** a função manda o login da pessoa para `api.ap_ai_ticket`, que confere o papel
  (`edit_payables` ou `review_payables`) e o teto de 300 leituras por dia (fuso de São Paulo), anotando em
  `mkt.ap_ai_reads` só quem, o tipo e quando. Sem chave, sem licença ou com falha, a tela segue sem IA.
- **Dado pessoal:** vai para a IA só a imagem ou o texto do boleto ou comprovante da empresa (fornecedor, CNPJ,
  valores). Nada do documento vai para log. A API da Anthropic não treina com esses dados.
- **Tela da Paola:** aba "Enviar boleto" (primeira; padrão de quem só envia), área grande de tocar (no celular abre
  câmera, galeria ou arquivos). À vista só Empresa e Observações; beneficiário, valor, vencimento, competência (mês
  do vencimento), categoria e descrição saem sozinhos, e se corrigem em "Corrigir dados".
- **Categoria automática:** a que o dono já deu a esse beneficiário (pelo CNPJ, senão pelo nome, `api.ap_suggest`),
  senão o segmento da conta de consumo, senão a da IA, senão a palavra do nome. **Empresa automática** pelo CNPJ do
  pagador, que o banco aprende em `mkt.ap_payer_docs` a cada boleto salvo.
- **Pago só com comprovante:** sai o botão "Pago sem comprovante" e o número dele no Resumo. Dois caminhos:
  "Enviar comprovantes" em lote (o banco liga sozinho só sem dúvida; senão "A conferir", onde quem envia completa
  valor e data com `api.ap_update_receipt` e o sistema procura de novo) e "Anexar comprovante" no boleto pendente
  (só o dono; `api.ap_attach_receipt` liga na hora como "Conferido").

## Consequências

- Custo da IA: centavos por mês no volume do grupo (centenas de boletos), porque só a parte que o grátis não lê vai
  para ela; a trava de verdade é o limite do workspace na Anthropic.
- HEIC fora do Safari não abre no navegador: sem OCR e sem IA, a pessoa digita em "Corrigir dados".
