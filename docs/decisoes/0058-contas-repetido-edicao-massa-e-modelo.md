# 0058 — Contas a Pagar: repetido, edição depois de salvo, envio em massa e modelo da IA na tela

- **Data:** 2026-12-08
- **Status:** aceita em 2026-12-08 (pedidos do dono: "se for boleto repetido tem que bloquear tbm ou avisar"; "tem
  que preencher automatico e se a pessoa quiser mudar alguma info"; "nos boletos tem as empresas tem que ser
  automatico"; "deixa entrar arquivo zipado e nao precisa ser haiku"; "mudar limite"; "deixa mandar em massa";
  "pelo zip e mandar comprovante poder selecionar mais de um de uma vez"; "quero mandar boleto por foto tbm")
- **Muda:** a decisão [0057](0057-contas-foto-lote-e-ia-de-reserva.md) (modelo Haiku fixo por variável; teto fixo de
  300; um boleto por vez).

## Decisão

- **Repetido:** mesma linha digitável ou mesmo código de barras **bloqueia** (a tela pergunta antes de subir o
  arquivo em `api.ap_check_duplicate`, e o banco recusa com CAP-409 ao criar e ao editar). Mesmo beneficiário (CNPJ,
  ou nome sem CNPJ), mesmo valor e mesmo vencimento com outra linha **avisa**: a pessoa marca "Conferi: não é o
  mesmo boleto" para salvar.
- **Tudo editável:** os campos vêm preenchidos e ficam em "Ver e mudar os dados" antes de salvar; depois, o botão
  "Editar" da lista abre o mesmo formulário (`CamposDoBoleto`) num painel, com a trava otimista. A linha digitável
  também se corrige depois (`api.ap_update_bill` passa a aceitar linha e código de barras).
- **Empresa automática:** pelo CNPJ do pagador já aprendido (`mkt.ap_payer_docs`); sem ele, pelo nome do pagador no
  boleto ("Corpo Sensual", "Plumene", "Alune", "Corpo Natural") ou no que a IA leu como pagador. Mais de uma ou
  nenhuma: a pessoa escolhe. Os CNPJs das 4 empresas entram numa migração quando o dono mandar.
- **Beneficiário:** só vale nome com pelo menos 3 letras, sem ser só rótulo; lixo como ")" vira em branco e chama a
  IA (`nomeValido`).
- **Em massa:** vários arquivos ou um `.zip` (aberto no navegador com `fflate`, até 50 arquivos ou 40 MB). Cada
  boleto é lido e salvo sozinho quando está completo, com empresa e sem cara de repetido; o resto fica em
  "Conferir", que abre um por vez no formulário; o repetido não entra. Comprovantes: vários ou `.zip`, como antes.
- **Botão "Tirar foto"** no boleto e no comprovante, que abre a câmera do celular direto.
- **Modelo e teto na tela:** `mkt.ap_settings` (uma linha) guarda o modelo, de lista fechada (Haiku 5.5, Sonnet 5.5,
  Opus 5.5; padrão Sonnet 5.5, que lê melhor foto e papel), e o teto de leituras por dia (padrão 300; zero desliga).
  Só quem confere (o dono) lê e grava, no card "Leitura pela IA" do Resumo. `api.ap_ai_ticket` devolve o modelo à
  função da Vercel; `ANTHROPIC_MODEL` fica só como reserva. O limite em dólar continua no Console da Anthropic.

## Por quê

- O dono quer o escritório subindo tudo de uma vez, sem digitar, e sem lançar o mesmo boleto duas vezes.
- Trocar o modelo sem deploy deixa o dono testar custo × acerto com os boletos reais.

## Consequências

- Migração `20261208200000_contas_repetido_e_edicao.sql` (precisa da aprovação do job `producao`).
- Sonnet custa mais que Haiku (estimativa: US$ 4 a 8 por mês com 500 boletos, contra menos de US$ 1), e só entra
  quando a leitura grátis falha.
