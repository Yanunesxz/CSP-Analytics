# 0064 — Contas a Pagar: área de Pix, nome conferido pela IA e lote em segundo plano

- **Data:** 2026-12-09
- **Status:** aceita em 2026-12-09 (pedidos do dono: "oq for boleto vai ser boleto oq nao for entra na area de pix";
  "pode ser pix de qualquer outra coisa"; "isso ai muda a categoria pro wesley lançar pix ou mudar do pix"; "tem MUITO
  nome lendo errado"; "demora muito quando seleciona as fotos na galeria")
- **Complementa:** as decisões [0057](0057-contas-foto-lote-e-ia-de-reserva.md) e
  [0063](0063-contas-nome-do-beneficiario-conhecido.md).

## Decisão

- **Forma de pagamento** (`mkt.ap_bills.payment_method`, `boleto | pix`): ao gravar, com linha digitável ou código de
  barras é boleto, sem é Pix (gatilho; os lançados antes entram pela mesma regra). Ganhar a linha depois volta para
  boleto. Quem envia ou confere troca à mão (`api.ap_set_payment`), no Editar e no envio.
- **Código Pix** (`pix_code`): a chave ou o copia e cola. A leitura acha o copia e cola no texto, no QR da foto (leitor
  do navegador, quando existe) ou pela IA, e a chave escrita depois de "Chave Pix". O "Copiar código" vira "Copiar Pix".
- Na lista, "Boletos · Pix · Todos" (`?forma=`), com a contagem em aberto; conta Pix ganha a etiqueta "Pix" e deixa de
  ter a pendência "sem linha". O Resumo mostra o pago do mês em boleto e em Pix. O comprovante liga igual.
- **Nome:** a leitura grátis pula o campo vizinho do beneficiário (agência/código, nosso número, local de pagamento,
  endereço...). Quando o nome lido não bate com nenhum já usado, a IA lê o documento e o nome dela vale, ainda
  passando pelo nome conhecido. Custa mais leituras de IA, dentro do teto diário.
- **Velocidade:** foto vai direto para a IA (sem o OCR do celular, que era o passo lento; sem IA, volta ao OCR) e
  sobe reduzida (2400 px, JPEG) quando passa de 1,5 MB. O lote roda numa fila fora da tela: dá para trocar de aba ou
  escolher mais arquivos no meio, e um aviso no Contas a Pagar mostra "X de N prontos".
- Migração `20261209190000_contas_area_pix.sql`.
