# 0045 — Papel Visualizador

- **Data:** 2026-11-30
- **Status:** aceita em 2026-11-30 (pedido do dono: "nao quero dono quero tipo visualizador")

## Contexto

O dono quer dar acesso a uma pessoa que só acompanha os números. Os papéis eram dois (`owner` e `traffic_manager`,
decisão 0011), e o gestor de tráfego vê a lista de leads e propõe ações.

## Decisão

Um terceiro papel na lista fechada, `viewer` ("Visualizador"), que só lê: `view_numbers`, `view_traffic`,
`view_connectors` e `edit_settings` (as próprias preferências). Não vê a lista de leads, não propõe, não aprova, não
para, não mexe em conector nem em usuário. Recebe os avisos que essas permissões alcançam (conector parado, gasto perto
do limite, custo por lead alto e o resumo da semana).

`setup.create_invitation(email, nome, papel)` (migração 17) convida qualquer papel pelo SQL do dono, em nome do dono
ativo mais antigo, até a tela de usuários e a Edge Function `convidar` existirem.

## Consequências

- O RLS e as funções conferem a ação em `mkt.role_permissions`, não o nome do papel: o papel novo não pediu política nova.
- O toggle Visualizador · Gestor de tráfego da barra do topo continua sendo só a visão da tela; o papel `viewer` é outra coisa.
