# 0056 — CSP Contas a Pagar dentro do Analytics

- **Data:** 2026-12-08
- **Status:** aceita em 2026-12-08 (pedido do dono: "Login do escritório"; nome "CSP Contas a Pagar"; "não quero
  mudar e pagar outro banco"; "todas as 4 empresas entram"; leitura do boleto sem IA nem chave de API)

## Contexto

O controle de boletos e Pix do grupo vivia em Excel (repositório `contas-a-pagar-csp`, README com as decisões mais
novas). O escritório sobe os boletos, o Wesley paga e manda o comprovante, e alguém liga o comprovante ao boleto
certo na mão. O dono quer isso num sistema, sem projeto Supabase novo (pago).

## Decisão

- Área nova **Contas a Pagar** (`/contas`, grupo "Financeiro" do menu) no mesmo app e no mesmo projeto Supabase.
- Papel novo **Financeiro** (`finance`): só vê o Contas a Pagar e as Configurações, sem número de marketing nem
  seletor de marca; envia boletos e comprovantes. O dono vê e faz tudo, inclusive **conferir** (ligar comprovante a
  boleto à mão e marcar "Pago sem comprovante"). Ações novas no banco: `view_payables`, `edit_payables`,
  `review_payables`; na tela: `ver_contas`, `editar_contas`, `conferir_contas`.
- Empresas em lista fechada: Corpo Sensual, Plumene, Alune, Corpo Natural (`ap_company`). Não é a `brand_id` do
  marketing (decisão 0003): contas a pagar são da empresa, não da marca.
- Tabelas `mkt.ap_bills` (boleto, `CAP-0001`) e `mkt.ap_receipts` (comprovante, `COMP-0001`). Pagamento
  (`pending`, `informed_no_receipt`, `paid`) e situação no sistema de gestão (A definir, A lançar, Não lançar,
  Lançado, Divergência) são campos separados. Competência, vencimento e data do pagamento são campos diferentes.
- PDFs originais no bucket **privado** `contas-a-pagar` do Storage, abertos por URL assinada de 2 minutos.
- **Leitura sem IA:** a linha digitável (FEBRABAN, bancária de 47 e arrecadação de 48 dígitos, com dígitos
  conferidos) dá valor, vencimento e banco; o texto do PDF (pdf.js no navegador) dá beneficiário e CNPJ; do Pix, o
  ID E2E, valor, data e recebedor. PDF escaneado: a pessoa digita. Regra em `packages/shared/src/boleto.ts`.
- **Vínculo comprovante → boleto só no banco** (`mkt.ap_auto_link`, decisão 0034): liga sozinho só quando há um
  único candidato forte (mesma linha digitável, ou mesmo valor e mesmo beneficiário) e o comprovante tem data e valor
  e não é agendamento. Senão fica "A conferir", e o dono escolhe. Agendamento nunca dá baixa. Pago no Resumo conta
  só boleto com comprovante; "Pago sem comprovante" aparece à parte.
- Sem duplicidade: código de barras, arquivo e ID do Pix são únicos.

## Consequências

- O dono aprova a migração `20261208120000_contas_a_pagar.sql` no ambiente `producao` (cria bucket, tabelas, papel).
- O login do escritório nasce como os outros: `setup.create_invitation(email, nome, 'finance')`, Add user no
  Supabase e `invited_at`.
- Os arquivos ficam no Supabase, não na pasta de rede do Financeiro (a nuvem não alcança a rede).
- Ficam para depois: a planilha do mês para lançar no sistema de gestão (espera os Excel de 2026 de exemplo), o ZIP
  dos boletos pendentes por empresa, foto/escaneado com leitura, e IA como reserva.
- Se gravar o boleto falhar depois do envio do PDF, o arquivo fica órfão no bucket (sem efeito na tela).
