# 0086 · O agendado vira pago na data agendada

- **Data:** 2026-12-11
- **Pedido do dono:** "a data do pagamento passou, então ele entra como pago, porque já estava agendado"; "ou o pagamento se for agendado para o dia seguinte"; "aí fala que tá como atraso mesmo".

## Decisão

- Conta em aberto com comprovante de agendamento ligado vira **paga** quando chega a data agendada (a do comprovante; sem ela, o vencimento), no fuso de São Paulo. Data paga = data agendada; valor pago = valor do comprovante (sem ele, o valor a pagar).
- Quem decide é a data agendada, não o vencimento: agendado para depois do vencimento continua "Vencido · Pagamento agendado" até o dia e entra **pago com atraso** (a tela mostra "Pago com atraso" quando a data paga passa do vencimento).
- O comprovante deixa de ser só agendamento e vale como o pagamento: desligar ou excluir volta a conta a pendente.
- A baixa roda quando alguém abre o Contas a Pagar (`api.ap_settle_scheduled`); não depende de agendador no banco. Sócio de uma empresa só dá baixa só nas dela.

## Como reverter

Migração `20261211120000_contas_agendado_vira_pago.sql` (instruções no cabeçalho) e tirar a chamada na tela.

## Ajuste (11/12, à tarde)

- Vários comprovantes de agendamento na mesma conta: vale a data **mais nova**, e nunca antes do vencimento (comprovante lido com a data da operação, como 30/11 numa conta de 28/12, não dá baixa antes da hora). Uma baixa só por conta.
- A baixa roda também de hora em hora no banco (pg_cron, `contas-agendado-vira-pago`), sem depender de abrir a tela. Migração `20261211130000`.
