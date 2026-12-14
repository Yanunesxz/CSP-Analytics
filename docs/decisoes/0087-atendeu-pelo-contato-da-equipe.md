# 0087 — "Atendeu" pelo contato da equipe no CRM

- **Data:** 2026-12-14
- **Status:** aceita em 2026-12-14. O dono escolheu "WhatsApp ou atividade no CRM" quando perguntado
  "Contar como 'atendeu' o quê?"

## Contexto

O Dia a dia (decisão 0053) mostrava, por vendedora, "Recebeu N leads (sem saber se atendeu)". O CRM só mandava o
responsável atual do negócio. Desde 04/12/2026 o CSP 360 entrega o movimento do WhatsApp por conversa e por dia
(`csp_mkt.atendimento_dia` e `atendimento_canais`), mas o CSP Analytics nunca passou a ler essas views. A ligação, o
e-mail, a reunião e a tentativa de cadência que a vendedora registra no negócio (`atividades` e `tentativas_cadencia`
no CRM) não saíam do CRM.

## Decisão

- **Atendido** = lead que alguém da equipe procurou depois que ele chegou: uma mensagem de WhatsApp enviada ao
  cliente por um número conectado ao CRM, ou uma ligação, WhatsApp, e-mail, reunião ou tentativa de cadência
  registrada em um negócio do mesmo cliente. Não importa quem da equipe fez o contato. O lead conta para quem é a
  responsável por ele.
- Chegada: a hora em que o lead entrou no CRM. Negócio só com data (decisão 0041) chega à meia-noite de São Paulo
  daquele dia.
- Tempo até o 1º contato: a mediana do dia, só dos leads com hora de chegada. O WhatsApp vem por dia. Quando a
  primeira mensagem do dia é anterior à chegada do lead, vale a última mensagem do dia, e o tempo sai para mais,
  nunca para menos.
- Réplica `mkt.crm_contacts`, só com dia, horário, quem e a contagem de mensagens. Nada de texto, telefone ou nome.
  Não tem `brand_id`, porque a conversa e a atividade não são de uma marca, como acontece com o lead sem marca
  (decisão 0014). Contato de cliente ou negócio que a réplica não tem é ignorado (`NOT_REGISTERED`).
- As três views são opcionais no worker. Se uma faltar no CRM ou o token não a ler, a rodada segue e o "atendeu"
  fica "Sem dados" enquanto nenhum contato tiver sido lido.
- A passada completa não apaga contatos: o histórico de mensagens e atividades só cresce no CRM.

## Consequências

- O WhatsApp mandado de um número fora do CRM e a ligação feita sem registro não aparecem. A tela diz isso.
- Para as atividades, o CRM precisa da view nova `csp_mkt.negocios_contatos`, que o dono roda uma vez no SQL Editor
  do CRM. Enquanto ela não existir, só o WhatsApp conta.
