# 0048 — Gasto da Meta por plataforma de veiculação e o Instagram ligado

- **Data:** 2026-11-30
- **Status:** aceita em 2026-11-30 (pedido do dono: "quero ver o alcance no instagram tbm, quero ver como ta o mkt do
  insta quanto ta gastando")

## Contexto

O dono quer ver o marketing do Instagram numa tela: o alcance do perfil e quanto se gasta em anúncio no Instagram. Na
Meta, a campanha não é "do Instagram" nem "do Facebook": o mesmo anúncio aparece nos dois (e no Audience Network,
Messenger, Threads), conforme os posicionamentos. O gasto por campanha (`ad_campaign_daily`) não diz onde o dinheiro
foi parar.

## Decisão

1. **Gasto por plataforma de veiculação.** O worker da Meta lê, além do gasto por campanha, o relatório da conta com o
   recorte `publisher_platform` (`/act_{id}/insights`, `level=account`, `breakdowns=publisher_platform`,
   `time_increment=1`), na mesma janela, e grava em `mkt.ad_placement_daily` (conta × dia × plataforma), trocando o dia
   inteiro (`ingest.replace_placement_day`). Plataforma desconhecida entra como `other`, para o total bater com o da
   conta. Se essa leitura falhar, o gasto por campanha fica gravado e a rodada termina `partial`.
2. **"Investimento no Instagram"** = Σ do gasto da plataforma `instagram`; a tela mostra também a parte dele no
   investimento da Meta e a lista por plataforma. Não entra no custo por cliente novo nem no ROAS (que seguem por
   campanha): é só onde o anúncio apareceu.
3. **Instagram orgânico ligado** pelo mesmo app e o mesmo usuário do sistema da Meta (`csp-leitura`), com o token
   regerado com `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement` e `pages_show_list` (plano A de
   `integracoes.md`, seção 6). O trabalho `instagram` do worker roda o `ig_daily` uma vez por dia: 3 dias do perfil, os
   seguidores de hoje e os posts dos últimos 30 dias com o retrato do dia. `ig_hourly` fica para depois.
4. **A Visão geral ganha o alcance (VG9)** sem reescrever a função: a `api.kpi_overview` de antes vira
   `mkt.kpi_overview_base`, sem mudança, e a nova a chama e acrescenta `instagram_reach_sum`.

## Consequências

- Uma tabela nova, só leitura para quem tem `view_numbers`; nada grava fora do worker.
- O gasto por plataforma começa a existir na primeira rodada da Meta depois do deploy; os 28 dias da releitura cobrem o
  mês. Para trás disso, uma rodada `meta --desde AAAA-MM-DD`.
- O token da Meta muda (mais permissões): o mesmo `META_ACCESS_TOKEN_READ` no Railway, trocado pelo novo. O de antes
  continua valendo até ser trocado.
- Se `total_interactions` do perfil incluir anúncio (a confirmar na primeira leitura, `integracoes.md`, seção 19), a
  conta das interações muda numa migração seguinte.
