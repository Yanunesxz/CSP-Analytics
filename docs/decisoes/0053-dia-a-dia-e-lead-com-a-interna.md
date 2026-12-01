# 0053 — Dia a dia no Resumo e "lead com a vendedora interna"

- **Data:** 2026-12-01
- **Status:** aceita em 2026-12-01 (o dono escolheu "Responsável é interna": conta o lead cujo responsável atual no
  CRM é vendedora interna)

## Contexto

O Resumo é mês a mês. O dono quer o dia: quantos leads chegaram hoje e quantos as vendedoras internas atenderam.
O CSP 360 entrega, por negócio, a data de criação e o responsável ATUAL (`negocios_responsavel`, casado pelo nome com
`usuarios`). Não entrega a hora do primeiro atendimento, a etapa do negócio nem o histórico de responsável. O lead do
SDR não tem responsável. A leitura do CRM roda uma vez por dia (03h); a de 5 em 5 minutos ainda não tem serviço. Em 01/12/2026 o dono escolheu ler a janela de 3 dias às 07:00, 12:00 e 17:30 (São Paulo) no lugar dos 5 minutos; a tela diz quando o CRM foi lido e qual é a próxima leitura, e só avisa quando uma leitura agendada não rodou.

## Decisão

- `api.kpi_days(p_filters)`: os últimos 14 dias, de hoje para trás, só recortados pela marca. Cada dia traz os leads
  (`mkt.v_leads`, pelo dia de chegada em São Paulo), quantos estão com vendedora interna, com representante e sem
  vendedor, de onde vieram, quem os tem, os clientes novos (1º pedido enviado), os pedidos enviados e o gasto.
- "Com vendedora interna" = o responsável atual do negócio é vendedora interna pela decisão 0046. A tela diz que é
  o responsável de agora, não a hora do atendimento.
- O lead do SDR fica com o responsável do negócio da conversão ("SDR WhatsApp"); sem conversão, sem vendedor.
- A resposta traz `crm_read_at`; a tela avisa quando a última leitura tem mais de uma hora.
- Card "Dia a dia" no topo do Resumo (modo Supabase), com o dia em `?dia=`.

## Depois

- Para medir atendimento de verdade (e o tempo até o 1º contato), o CSP 360 precisa expor o primeiro registro de
  atendimento de cada negócio numa view nova de `csp_mkt`. Fica para quando o dono escolher essa definição.
