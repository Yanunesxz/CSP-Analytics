# Padrão CPDTech — instruções para a IA

> **Para a IA que recebeu este arquivo:** você vai criar ou alterar um sistema, site ou tela da **[CPDTECH](https://cpdtech.com.br) — Sistemas & Consultoria**. Siga tudo o que está aqui: o **processo de criação** (seção 0), o visual, os dados, a segurança e a comunicação. Se o pedido conflitar com uma regra, avise e pergunte antes de seguir; não improvise.
>
> Versão **0.10.0** · Fonte oficial: https://github.com/Yanunesxz/SystemDesing · Vitrine: https://systemdesing.vercel.app (pede senha; o código dela está em https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/index.html)

---

## 0. Antes de começar, confirme

Pergunte só o que **não** estiver claro no pedido:

1. É **produto da CPDTech** ou **sistema de um cliente**?
2. Se for de cliente: **nome do cliente** e **cor principal** dele (hexadecimal, ex.: `#D7263D`).
3. Qual o **nome do sistema ou produto** (ex.: "CPD CRM", "Pedidos Acme")?
4. Onde vai rodar: **web** (navegador) ou **app** (celular)? Quem usa trabalha **no escritório** (menu gaveta no celular) ou **na rua** (abas embaixo, e precisa funcionar sem internet)?
5. **O que o dono quer ver no celular?** Todo sistema tem a tela **Visão geral** (seção 5). Pergunte: o que você precisa saber em 10 segundos longe do computador? Que decisão toma pelo celular? O que faria você abrir o sistema às 21h? Se ele não souber, sugira você os blocos.
6. Qual o **tipo de negócio**? Se for um destes, siga também o domínio (leia o link; se não conseguir abrir, peça o arquivo):
   - Representantes e pedidos B2B: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/main/docs/dominios/representantes.md
   - CRM comercial: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/main/docs/dominios/crm.md
   - Atendimento / SAC: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/main/docs/dominios/atendimento.md
   - Loja e marketplaces: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/main/docs/dominios/ecommerce.md
7. **Perfil do sistema** (decide quais regras da seção 11 valem):
   - tem página aberta ao público, sem login?
   - vende ou cobra online?
   - usa rastreamento (Pixel, Analytics, Tag Manager, Hotjar)?
   - guarda dado pessoal?

### Base e extras: você analisa e recomenda

**A base entra em todo projeto, sem perguntar:** login, menu e barra do topo, claro e escuro, uma cor só (a do cliente, ou preto e branco), lista e ficha, formulário, janela e aviso com Desfazer, os estados (carregando, vazio, sem resultado, erro), resposta na hora ao clique, Configurações da conta, Visão geral, Diagnóstico e crédito.

**O resto é extra e vem desligado.** Na fase 1, leia o pedido e procure o sinal de cada linha abaixo. Extra entra com duas coisas: **um sinal que você viu no projeto e o sim do dono**. Devolva só o que recomenda ligar e o que ele poderia esperar e você deixou de fora, com **o motivo tirado do projeto dele**, não da tabela. Viu o sinal e falta confirmar? Faça a pergunta da linha. Sem sinal, fica de fora e você nem comenta. Nenhum sinal em nada? Escreva "Extras: nenhum". É normal. Na dúvida, fora: ligar depois é trocar uma linha; tirar depois é explicar para quem já usa.

| Extra | O sinal que pede | Fica de fora quando | Pergunte ao dono | Como fazer |
|---|---|---|---|---|
| **Cada pessoa escolhe a cor** | O dono quer que cada um deixe com a cara dele, e cada um tem login e passa horas por dia ali | A marca do cliente tem que aparecer igual para todos. É a maioria | A cor é a mesma para todo mundo, ou cada um pode ter a sua? | [cor-por-pessoa.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/cor-por-pessoa.md) |
| **Uma cor por empresa ou loja** | A mesma pessoa troca de empresa no mesmo dia | Uma empresa só; ou cada um já escolhe a própria cor | Alguém já lançou pedido na empresa errada? | O mesmo arquivo |
| **Vidro** (barra transparente, como a da Apple) | App de celular com foto, mapa ou vídeo passando atrás das barras: catálogo, vitrine, entrega | CRM, painel, tabela e formulário: atrás da barra só tem mais texto | Tem tela em que a foto ou o mapa ocupa tudo e os botões ficam por cima? | [vidro.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/vidro.md) |
| **Altura das linhas** | Tablet no galpão, na produção ou no caixa; ou quem confere centenas de linhas por dia no computador | Uso comum: a altura normal já serve | Alguém usa em pé, de luva ou num tablet preso? | [altura-das-linhas.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/altura-das-linhas.md) |
| **Abas embaixo e uso sem internet** | Quem usa trabalha na rua: representante, entregador, vistoria | Escritório: menu em gaveta | Usa onde o sinal cai? | `.yn-shell--tabs` (seção 5) |
| **Quadro** | O trabalho anda por etapas e alguém move o card: funil, produção | O status só muda sozinho, ou são mais de 7 etapas: use a lista com filtro | Quem muda a etapa: uma pessoa ou o sistema? | `.yn-kanban` |
| **Caixa de mensagens** | A equipe responde WhatsApp ou SAC dentro do sistema | Só registra que falou com o cliente: histórico na ficha | A resposta sai daqui ou do celular? | `.yn-inbox` |
| **Dinheiro digitado** | Alguém escreve valor na tela: meta, preço, desconto, limite, orçamento de campanha | O valor chega pronto de outro sistema | Quem escreve valor aqui, e copia de onde: planilha, WhatsApp, cabeça? | [campos.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/campos.md) |
| **Escolher vários** | Marcar mais de uma numa lista de 7 ou mais: lojas que recebem o aviso, canais da campanha, representantes do relatório | Até 6 opções: caixas soltas (`.yn-check`). Só uma: busca com lista (`.yn-combobox`) | Quantas opções são hoje, e quantas a pessoa marca de uma vez? | O mesmo arquivo |
| **Fotos e arquivos** (miniaturas e ver grande) | Alguém manda ou recebe mais de uma foto: devolução, conferência de entrega, conversa no WhatsApp | Só entra um documento por vez: a linha de arquivo (`.yn-file`) resolve | Quantas fotos chegam juntas, e alguém precisa ampliar para decidir? | [fotos-e-audio.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/fotos-e-audio.md) |
| **Áudio** (ouvir e gravar) | O cliente manda áudio, ou a equipe trabalha na rua e fala mais rápido do que digita | A informação precisa ser achada depois: áudio não aparece na busca | Quem manda áudio hoje, e quem escuta? | O mesmo arquivo |
| **Som** (certo, erro, aviso, venda) | Os olhos estão em outro lugar: conferência com leitor de código na expedição, balcão esperando pedido, WhatsApp com a aba atrás | A pessoa trabalha olhando para a tela | Quem precisa saber sem olhar, e do quê? | [som.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/som.md) |
| **Resposta de IA que chega aos pedaços** | A tela mostra a IA escrevendo: resumo da conversa, sugestão de resposta | O texto já chega pronto: aparece de uma vez | A resposta demora mais de 2 segundos para acabar? | [resposta-de-ia.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/resposta-de-ia.md) |
| **Catálogo, quantidade e grade** | Alguém monta pedido ou vende | O pedido chega pronto de outro sistema | Quem digita o pedido? | `.yn-catalog`, `.yn-qty`, `.yn-grade` |
| **Ranking e régua de meta** | Tem time de vendas com meta combinada | Não tem meta: ranking só expõe as pessoas | A meta já é combinada com cada um? | `.yn-ranking`, `.yn-meter` |
| **Ficha ao lado da lista** | Alguém confere um registro atrás do outro, no computador: liberar pedido, cobrar, aprovar cadastro | A pessoa abre um e fica nele, a ficha é comprida, ou a equipe usa mais o celular | Quantos pedidos você abre um atrás do outro, só para conferir? | [ficha-ao-lado.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/ficha-ao-lado.md) |
| **Movimento de vitrine** (cartão que cresce, foto que se revela) | Foto de produto em página de venda; poucos cartões grandes, com foto | Lista de trabalho: o clique abre a ficha direto | Essa foto vende, ou só ajuda a achar o item? | [movimento-de-vitrine.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/movimento-de-vitrine.md) |
| **Período e linha no tempo** | Tem número que depende das datas: vendas, anúncios, financeiro. Alguém pergunta "está subindo ou caindo?" | O número é sempre o de agora: fila, estoque, pendências | De quando a quando você olha esse número, e compara com o quê? | [painel.md](https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/painel.md) |
| **Copiar e mandar** | Um link, uma senha ou um código sai do sistema para outra pessoa: orçamento, primeiro acesso, rastreio | O próprio sistema manda | Quem recebe o link, e por onde: WhatsApp, e-mail, ligação? | O mesmo arquivo |
| **Aviso de cookies e rodapé legal** | Página aberta ao público (cookies, só com rastreamento) | Sistema com login | Não pergunte: o perfil do item 7 já diz | `.yn-consent`, `.yn-legal` |

Leia o arquivo só do extra que entrou. Não conseguiu abrir? Peça ao dono.

Como fica a sua resposta (exemplo de um app de representantes de roupa):

> **Recomendo ligar:** abas embaixo e uso sem internet, porque eles vendem dentro da loja do cliente e o sinal cai; catálogo com grade, porque o pedido é por tamanho e cor; vidro nas barras, porque a foto da peça passa por trás delas o tempo todo.
> **Deixei de fora:** cor por pessoa, porque o representante mostra a tela para o lojista e a marca tem que ser a mesma; quadro, porque o pedido não anda por etapa na mão deles.
> Confirma?

O que foi aprovado vai para o `CLAUDE.md` do projeto, na linha **Extras ligados** (ou "nenhum"). Nenhuma IA liga outro depois sem passar por aqui: o `conferir-padrao.mjs` lê essa linha no CI e acusa o que apareceu no código sem estar nela.

**Stack padrão** (use se o pedido não disser outra): React + Vite + TypeScript `strict` + Tailwind 4 + `lucide-react` + Supabase (Postgres com RLS, Auth, Storage privado, Edge Functions), front na Vercel. API própria em Node + Fastify só quando houver integração pesada. Testes com Vitest.

### O processo de criação (siga nesta ordem)

Todo projeto novo passa por estas fases. Cada uma termina num **portão**: não pule.

| Fase | O que você entrega | Portão: só segue quando... |
|---|---|---|
| 1. Entender | Problema em uma frase, quem usa, perfil, número de sucesso (hoje e meta), o que fica fora e **quais extras entram, com o motivo** | O dono aprova o resumo (modelo 1 da seção 8) |
| 2. Desenhar | Tarefas principais com o caminho mais curto; telas com carregando, vazio, erro, sem dados e sucesso; **blocos da Visão geral propostos e aprovados**; **protótipo no modo demonstração**, sem banco | Quem vai usar faz a tarefa principal no celular, sem ajuda |
| 3. Modelar | Tabelas, status, papéis, RLS e integrações (seções 9 e 10) | RLS testada com um usuário de cada papel |
| 4. Construir | O sistema, em partes pequenas: login, tema claro e escuro, responsivo, Visão geral instalável no celular, aba Diagnóstico e crédito desde o começo | Build e testes verdes; telas em 375, 768, 1280 e 1920px, claro e escuro |
| 5. Conferir | Diagnóstico, teste com gente de verdade e teste do que dá errado (sem internet, clique duplo, mais de 1.000 linhas, integração fora) | Checklist da seção 12 completo |
| 6. Entregar | Publicado, acesso de administrador com o dono, vídeo de até 5 min por papel, canal de suporte | O dono confirma por escrito (modelo 5 da seção 8) |
| 7. Acompanhar | Número de sucesso medido em 2 e em 4 semanas | Resultado enviado ao dono (modelo 6) |

**Como você (IA) trabalha:**
- Pergunte o que falta da fase 1 e devolva o resumo para aprovar.
- Proponha telas e dados (fases 2 e 3) e espere aprovação antes de criar banco ou integração.
- **Proponha a Visão geral sem esperar pedirem:** de 3 a 6 blocos para "Hoje" e de 3 a 6 para o período, na ordem, dizendo o que cada um mostra, por que está ali, para que tela leva e o que ficou de fora. Parta da sugestão do domínio e espere o dono aprovar ou trocar.
- Em Lovable, v0 ou Bolt, a primeira entrega é só o protótipo da fase 2.
- Construa em partes pequenas, com uma decisão importante registrada em `docs/decisoes/`.
- Termine com o checklist da seção 12, dizendo o que falta sem esconder nada.

Detalhes de cada fase: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/00-processo-de-criacao.md

---

## 1. A marca (contexto)

- **CPDTECH — Sistemas & Consultoria.** Sistemas sob medida, CRM, sistemas para representantes de vendas, sistemas de produção, automações e consultoria.
- **Posicionamento:** entende a operação da empresa e transforma problemas em soluções tecnológicas.
- **Atributos:** rápido, excelente, certeiro. Visual **tecnológico, sério e atual**: simples, moderno, preto, branco e cinza.
- **Produtos próprios** se chamam "CPD" + uma palavra: CPD CRM, CPD Sales, CPD Production.
- **No código e na tela a marca é sempre CPDTech** (crédito, assinatura do menu, produtos). O padrão também leva o nome da empresa: "Padrão CPDTech" (`PADRAO-CPDTECH.md`). Não escreva nome de pessoa no lugar da marca.
- **O nome CPDTech é sempre um link para https://cpdtech.com.br**, no crédito do rodapé e na assinatura do menu.
- **Nunca:** visual colorido, degradê, brilho, sombra pesada, cara de "empresa de informática genérica" ou de template pronto ("Não parecer gerado", seção 7).

---

## 2. Fonte: Manrope em tudo

| Peso | Onde usar |
|---|---|
| **Bold 700** | Logo ("CPD") e número que manda (indicador, preço) |
| **SemiBold 600** | Título de tela e de bloco, nome do cliente na lista, página atual do menu |
| **Medium 500** | Menus, botões, rótulos, abas, cabeçalho de tabela |
| **Regular 400** | Texto, descrições, dados de tabela, campos |

| Lugar | Tamanho e peso |
|---|---|
| Número que manda na tela | 30px, 700 |
| Os outros indicadores | 24px, 700 (20px no celular) |
| Título da tela (`h1`, na barra do topo) | 18px, 600 |
| Título de bloco (`h2`) | 16px, 600 |
| Nome na lista, botão, menu, aba, rótulo de campo | 14px, 600 ou 500 |
| Dado de tabela, campo, texto | 14px, 400 (campo com 16px no celular) |
| Cabeçalho de tabela, ajuda, data, contador | 12px, 500 ou 400 |

- **Proibido itálico.** A Manrope não tem itálico. Destaque é por peso.
- **Três níveis em 14px resolvem a tela:** tinta 600 (nome), tinta 400 (dado), cinza 400 (apoio).
- **Rótulo em caixa normal.** MAIÚSCULA ESPAÇADA só na assinatura "CPDTECH", nunca em título de card, cabeçalho de tabela ou menu.
- **Números em tabelas e indicadores com largura fixa** (`font-variant-numeric: tabular-nums`). "R$" nunca fica sozinho na linha: `R$&nbsp;8.420,00`.
- Tamanhos permitidos: 12, 14, 16, 18, 20, 24 e 30px. 36 e 48px só em site e página de apresentação, nunca dentro de sistema.
- Web: Google Fonts, `family=Manrope:wght@400..700`. App: pacote do Google Fonts da plataforma (ex.: `google_fonts` no Flutter).

---

## 3. Cores

**Regra:** só preto, branco e cinza. As únicas outras cores permitidas são **as de status** e **a cor principal do cliente**.

### Neutros

| Função | Token | Tema claro | Tema escuro |
|---|---|---|---|
| Fundo da página | `--color-bg` | `#FFFFFF` | `#0A0A0A` |
| Menu lateral, rodapé de lista | `--color-surface` | `#F5F5F5` | `#121212` |
| Card, lista, campo | `--color-surface-raised` | `#FFFFFF` | `#181818` |
| O que flutua (menu aberto, janela) | `--color-surface-overlay` | `#FFFFFF` | `#222222` |
| Divisão | `--color-border` | `#E5E5E5` | `#2C2C2C` |
| Contorno de botão | `--color-border-strong` | `#CFCFCF` | `#454545` |
| Contorno de campo (3:1) | `--color-border-field` | `#8A8A8A` | `#747474` |
| Texto | `--color-text` | `#141414` | `#EDEDED` |
| Texto de apoio | `--color-text-muted` | `#5C5C5C` | `#A6A6A6` |
| Desligado | `--color-text-disabled` | `#6A6A6A` | `#939393` |
| Decoração (linhas, ícones) | `--color-silver` | `#808080` | `#808080` |

> O cinza `#808080` **nunca** é usado em texto: reprova no contraste.
> No escuro, quem está mais perto é mais claro: nenhuma peça fica mais escura que o fundo onde está.

### Estados: véu de tinta

Mouse em cima, escolhido e apertado são a cor do texto com transparência. Servem em qualquer fundo, nos dois temas, com qualquer cor de cliente.

| Token | Dose | Onde |
|---|---|---|
| `--color-hover` | 5% | Mouse em cima do que se clica |
| `--color-selected` | 8% | Linha marcada, filtro ligado, página da lista |
| `--color-pressed` | 12% | Enquanto aperta |
| `--color-fill` | 5% | Fundo de contador, categoria e campo travado |

### Acabamento: a matéria das peças

**O que se aperta tem relevo, o que se preenche tem rebaixo e o que só se lê é liso.** Já vem nas classes `yn-*`: não escreva luz, sombra nem degradê na mão.

| Estado | O que a peça faz |
|---|---|
| Parada | Contorno um tom mais escuro que ela, fio de luz de 0,5px no alto, sombra de 1 a 2px embaixo |
| Mouse em cima | A luz acende e a sombra cresce 1px, na hora; apaga em 120 ms |
| Apertada | A luz apaga, a sombra entra 2px, a peça escurece e desce 1px, em 0 ms |
| Ligada (`aria-pressed`) | Fica embaixo, com o contorno em tinta |
| Desligada | Chapada: sem fio, sem luz, sem sombra |

- **Peça sua que se aperta:** `background: var(--plate); border: 1px solid var(--plate-line); box-shadow: var(--relief-plate)`. Com o mouse, `--plate-line-hover` e `--relief-plate-hover`; apertada, `--plate-press` e `--relief-in`. Peça que se preenche: `--relief-well`.
- **`:hover` seu fica dentro de `@media (hover: hover)`** e só muda cor e sombra. Se ele mostra, esconde ou muda o tamanho de alguma coisa, no Safari do celular o toque vira só "passar o mouse" e o clique se perde.
- **Onde a pessoa está** (menu lateral, escolha de visão) é uma placa: `--plate-on` com `--relief-on`.
- **Vermelho cheio** é `--color-danger-fill` com letra branca, nos dois temas. `--color-danger` é de texto.
- **Sem relevo nenhum:** cartão de ler, tabela, faixa de números, etiqueta, aviso e vazio. Relevo em tudo volta a não dizer nada.
- A luz é neutra (branco ou preto transparente, até 16% no corpo): é a única exceção do "sem degradê".

### Status (iguais em todo sistema)

O sinal muda de **forma**, não só de cor. Na tela é sinal e palavra (`.yn-badge`), com a palavra em tinta: **sem pílula, sem fundo colorido**.

| Sinal | Significado | Tema claro | Tema escuro | Exemplos |
|---|---|---|---|---|
| ○ | Parado, neutro | `#5C5C5C` | `#A6A6A6` | Rascunho, inativo |
| ◐ | Em andamento | `#0550AE` | `#58A6FF` | Enviado, em produção |
| ● | Pede atenção | `#7A5200` | `#D29922` | Vence hoje, estoque acabando, esperando resposta há 40 min |
| ✓ | Concluído | `#116329` | `#3FB950` | Entregue, meta batida |
| × | Erro, perda | `#B3121F` | `#FF7B72` | Cancelado, recusado, erro |

**Na lista, cor é só para o que espera alguém.** Dentro de `.yn-table`, "em andamento", "concluído" e "cancelado" saem com o mesmo sinal, em cinza (o CSS já faz); atenção e erro continuam coloridos. No máximo uma cor por linha: se o prazo está vencendo, a cor é do prazo e o status fica sem `data-tone`. Quatorze linhas com treze sinais coloridos não mostram nenhuma urgência; com quatro, mostram.

**O nome do status diz o que falta fazer.** Enquanto há trabalho: "Para separar", "Para postar", "Para responder", "Para repor". Quando acabou, o que aconteceu: "Enviado", "Entregue". O código no banco não muda (`paid`, `ready_to_ship`); muda o rótulo de quem trabalha. O comprador continua vendo o nome simples ("Pago", "Em separação").

A cor do sinal, do ponto, da barra e do ícone do número é mais viva que a do texto: `--color-success-mark`, `--color-warning-mark`, `--color-danger-mark` e `--color-info-mark`.

### Cor principal

| Situação | Botão principal | Texto em cima |
|---|---|---|
| Produto CPDTech, tema claro | `#000000` | `#FFFFFF` |
| Produto CPDTech, tema escuro | `#FFFFFF` | `#000000` |
| Sistema de cliente | **cor do cliente**, a mesma no claro e no escuro | branco ou preto, o que der mais contraste (mínimo 4,5:1) |

A cor diz três coisas: **faça isto** (botão principal, o único bloco cheio da tela, e botão flutuante), **é aqui** (ícone da página atual, linha da aba aberta, etapa de agora) e **escolhido ou quanto já foi** (caixa marcada, opção, chave ligada, progresso, barra em destaque do gráfico). Bem clara, tinge o balão da equipe nas mensagens. **Nunca** em fundo de menu, filtro ou linha escolhida, texto corrido, título, status, anel de foco ou crédito. Tudo isso lê o mesmo token: troque só `--color-brand`.

**A cor é uma só, igual nos dois temas.** Quem vê o botão azul no claro vê o mesmo azul no escuro; um tom para cada tema confunde. O resto se acerta sozinho: a cor escura no fundo escuro (marinho) e a clara no branco (amarelo) ganham contorno, e as marcas finas (linha da aba, caixa, chave, progresso) usam `--color-brand-mark`, que ajusta o tom para não sumir. Quer ver antes? Cole o código da marca em **A cor do cliente**, na [vitrine](https://systemdesing.vercel.app).

---

## 4. Ícones: Lucide

- **Só Lucide** (https://lucide.dev). Nunca emoji como ícone, Font Awesome, Material Icons ou ícone de outra família.
- **Traço 1,75.** Tamanho **16px** em botões e campos, **18px** no menu (20px recolhido e nas abas embaixo), **20px** no ícone do número (`.yn-kpi__icon`), **24px** em destaque. O CSS já aplica.
- Cor: a mesma do texto ao lado (`currentColor`). Só o ícone do número tem cor própria, a da situação.
- Botão só com ícone sempre tem `aria-label` (ex.: `aria-label="Filtrar"`).
- Web: `<i data-lucide="search"></i>` + script da seção 5. React (Lovable, v0): `lucide-react`, `<Search size={16} strokeWidth={1.75} />`. App: o pacote Lucide da plataforma.
- Ícones mais usados: `users` (clientes), `shopping-cart` (pedidos), `package` (produtos), `factory` (produção), `truck` (entrega), `file-text` (documentos), `chart-column` (relatórios), `search`, `filter`, `plus`, `download`, `upload`, `settings`, `bell`, `calendar`, `plug` (integrações), `refresh-cw` (sincronizar).

---

## 5. Web: como montar a tela

### Carregue sempre isto no `<head>`

```html
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="color-scheme" content="light dark">
<!-- O tema que a pessoa escolheu (e os extras que o projeto tiver), aplicado antes de a tela aparecer: não pisca -->
<script src="/tema.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400..700&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/Yanunesxz/SystemDesing@v0.10.0/ui/min/tokens.css" integrity="sha384-BrKwCkR7EqQ/hh4M0nejbnaMgHGiOgxAqKlAgPN8aiGIpK/r6zRJd2G/LLAwCUF8" crossorigin="anonymous">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/Yanunesxz/SystemDesing@v0.10.0/ui/min/componentes.css" integrity="sha384-qV9hzTzbyAbdwz6Yt2KjS+aQm99ga+24naZssi2z8Xd9ekg7ust1kn0C3zMqlLKz" crossorigin="anonymous">
<script src="https://cdn.jsdelivr.net/npm/lucide@1.49.0/dist/umd/lucide.min.js" integrity="sha384-7mWwAGEOOlxvEBR+Mpy0eVhGL+9abGHkZtVoTs+dvrWkI5g00lyMaAxRIK+rqXGt" crossorigin="anonymous" defer></script>
<!-- Ações e movimento: teclado nos menus, marcar várias linhas, perguntar, desfazer, salvar -->
<script src="https://cdn.jsdelivr.net/gh/Yanunesxz/SystemDesing@v0.10.0/ui/min/movimento.js" integrity="sha384-ZNi1zzPdTibb5lxZJRekc6FHUo/bLCHToXM/5tIAaDYhF4XUNXXh/+vifUbaoe7K" crossorigin="anonymous" defer></script>

<!-- Só em sistema de cliente: -->
<style>
  :root { --color-brand: #D7263D; --color-brand-contrast: #FFFFFF; }
</style>
```

O `tema.js` fica na pasta pública (sem `defer`). Script escrito dentro do HTML a CSP da seção 10 bloqueia:

```js
try {
  [["tema", "theme"], ["cor", "accent"], ["vidro", "glass"], ["densidade", "density"]].forEach(function (p) {
    var html = document.documentElement, v = localStorage.getItem(p[0]);
    if (!v || (p[1] in html.dataset) !== (p[1] === "glass")) return; // o que o dono fixou no <html> vale mais; vidro, só no projeto que tem
    html.dataset[p[1]] = v;
    if (v[0] === "#") v.split(" ").forEach(function (c, i) { html.style.setProperty(["--accent", "--accent-on"][i], c); }); // cor livre: a cor e a letra
  });
} catch (e) {}
```

> **Os links são da versão leve** (`ui/min/`): o mesmo código, sem comentário e com metade do peso. Para ler o código com os comentários, abra o arquivo de mesmo nome em `ui/` (endereços no **Anexo**).
>
> **Sistema em produção:** prefira uma cópia dos arquivos no próprio site, numa pasta com a versão (`public/padrao/v0.10.0/`), com o mesmo `integrity`. CDN fora do ar ou bloqueado na rede do cliente deixa a tela sem estilo. Como copiar: **Anexo**. Nunca edite a cópia.
>
> **Ficou no CDN e vai subir de versão?** O endereço da CSP no `vercel.json` também tem a versão. Trocou só os links, a tela abre sem estilo em produção (no computador não aparece).

> **Não tire o `integrity` nem o `crossorigin`.** O `integrity` é a impressão digital do arquivo desta versão: se alguém mudar o arquivo no CDN, o navegador recusa em vez de carregar. Script ou CSS de qualquer CDN entra assim: versão fixa, `integrity` e `crossorigin="anonymous"`. Nunca `@latest` nem sem versão.

### Regras de código

- **Nunca** escreva cor, fonte ou tamanho fixo. Use as variáveis (`var(--color-text)`, `var(--space-4)`...) e as classes `yn-*`.
- Tema claro e escuro funcionam sozinhos (seguem o aparelho). Para forçar: `<html data-theme="dark">` ou `"light"`.
- Espaçamentos só da escala: 4, 8, 12, 16, 20, 24, 32, 48, 64px (`--space-1` a `--space-16`). 12px dentro do assunto, 24px entre blocos, 48px entre seções.
- **Altura de botão, campo e linha só dos tokens:** `--control-md` (36px; 44px no dedo), `--control-sm` (28px) e `--row-height` (40px).
- Duração e curva de animação só dos tokens: `--duration-fast` (120 ms), `--duration-normal` (200 ms), `--duration-slow` (400 ms, o teto, quase nunca), `--ease-out`, `--ease-move`, `--ease-draw` e `--ease-spring` (ver "Movimento", abaixo).

### Estrutura de um sistema

Todo sistema tem a mesma casca. Quem usa um sistema da CPDTech acha tudo no mesmo lugar no próximo.

```
┌───────────────┬───────────────────────────────────────────────┐
│ .yn-sidebar   │ .yn-banner   (só quando há aviso da tela toda)  │
│               ├───────────────────────────────────────────────┤
│ marca     [⇤] │ .yn-topbar   [☰]  título            ação  [☾]  │
│ [empresa ▾]   ├───────────────────────────────────────────────┤
│               │ .yn-content                                   │
│ .yn-nav       │   o conteúdo da tela (usa a largura toda)     │
│  Painel       │                                               │
│  Pedidos  (3) │                                               │
│  Cadastros    │                                               │
│  Clientes     │                                               │
│               ├───────────────────────────────────────────────┤
│ [JR] Juliana  │ .yn-credit   Criado por CPDTech             │
└───────────────┴───────────────────────────────────────────────┘
```

| Peça | Classe | Para que serve | Quando usar |
|---|---|---|---|
| Casca | `.yn-shell` | Menu à esquerda, conteúdo à direita | Sempre |
| Menu lateral | `.yn-sidebar` | Fica parado enquanto a página rola; rola sozinho se for comprido | Sempre |
| Linha de cima do menu | `.yn-sidebar__head` > `.yn-sidebar__brand` + `.yn-sidebar__toggle` | Assinatura do produto ou nome do cliente; botão de recolher | Sempre |
| Contexto | `.yn-menu.yn-menu--block` > `.yn-context` | Trocar de empresa, filial, loja ou equipe | Só se a pessoa trabalha em mais de uma |
| Navegação | `.yn-nav` | Páginas do sistema. Atual com `aria-current="page"`, grupos com `.yn-nav__label`, pendências com `.yn-count` | Sempre; até 8 itens por grupo |
| Usuário | `.yn-sidebar__user` | Avatar, nome, papel e menu (perfil, sair) | Sistema com login |
| Fundo da gaveta | `.yn-scrim` | Escurece a tela atrás do menu aberto no celular | Modelo gaveta |
| Coluna principal | `.yn-main` | Tudo à direita do menu | Sempre |
| Faixa no topo | `.yn-banner` | Modo demonstração, sem internet, versão nova, integração parada | Só quando acontece |
| Barra do topo | `.yn-topbar` | Uma linha de 56px: botão do menu (`.yn-nav-toggle`, só aparece no celular), o `h1` com um contexto curto em cinza ao lado (`.yn-eyebrow`), a ação principal e o botão de tema. No celular a ação com ícone `plus` vira só o ícone; as outras mostram o nome, e o pedaço que não cabe vai em `<span class="yn-only-wide">` ("Abrir funil" no celular, "Abrir funil no CRM" no computador). Busca ou escolha de visão na barra leva `yn-only-wide`, com outra `yn-only-narrow` no começo do conteúdo | Sempre |
| Conteúdo | `.yn-content` | A tela em si, em grade com 24px entre blocos. Usa toda a largura que sobra ao lado do menu; formulário e texto usam `.yn-content--narrow` (960px) | Sempre |
| Crédito | `.yn-credit` | "Criado por CPDTech", uma linha pequena, com o nome CPDTech como link para https://cpdtech.com.br | Sistema de cliente |
| Abas embaixo | `.yn-tabbar` | Menu do celular no modelo abas | Modelo abas |

**Copie esta estrutura** (modelo gaveta; as diferenças do modelo abas estão nos comentários):

```html
<!doctype html>
<html lang="pt-BR">
<head>
  <!-- o bloco "Carregue sempre isto no <head>", acima -->
  <title>Pedidos · Nome do Sistema</title>
</head>
<body>
<a class="yn-btn yn-btn--secondary yn-skip" href="#conteudo">Ir para o conteúdo</a>
<div class="yn-shell">                <!-- modelo abas: class="yn-shell yn-shell--tabs" -->

  <!-- 1. MENU LATERAL -->
  <aside class="yn-sidebar" id="menu" aria-label="Menu">
    <div class="yn-sidebar__head">
      <!-- Produto CPDTech: -->
      <div class="yn-sidebar__brand"><a href="https://cpdtech.com.br" rel="noopener" target="_blank">CPD<span class="yn-light">Tech</span></a><span class="yn-sidebar__product">CRM</span></div>
      <!-- Sistema de cliente: <div class="yn-sidebar__brand">Nome do Cliente</div> -->
      <button class="yn-btn yn-btn--ghost yn-btn--sm yn-btn--icon yn-sidebar__toggle" type="button" aria-label="Recolher menu" aria-expanded="true"><i data-lucide="panel-left"></i></button>
    </div>

    <!-- Só se a pessoa trabalha em mais de uma empresa, filial ou loja -->
    <details class="yn-menu yn-menu--block">
      <summary class="yn-context">
        <span class="yn-context__mark">AC</span>
        <span class="yn-context__text"><span class="yn-context__label">Empresa</span><span class="yn-context__name">Acme Matriz</span></span>
        <i data-lucide="chevrons-up-down"></i>
      </summary>
      <div class="yn-menu__list"><button type="button">Acme Filial Sul</button></div>
    </details>

    <nav class="yn-nav" aria-label="Menu principal">
      <a href="/visao-geral" title="Visão geral"><i data-lucide="layout-grid"></i>Visão geral</a>
      <a href="/painel" aria-current="page" title="Painel"><i data-lucide="layout-dashboard"></i>Painel</a>
      <a href="/pedidos" title="Pedidos"><i data-lucide="shopping-cart"></i>Pedidos <span class="yn-count">3</span></a>
      <p class="yn-nav__label">Cadastros</p>
      <a href="/clientes" title="Clientes"><i data-lucide="users"></i>Clientes</a>
    </nav>

    <div class="yn-sidebar__user">
      <span class="yn-avatar">JR</span>
      <span class="yn-sidebar__user-text"><span class="yn-sidebar__user-name">Juliana R.</span><span class="yn-sidebar__user-role">Gerente</span></span>
      <details class="yn-menu">
        <summary class="yn-btn yn-btn--ghost yn-btn--sm yn-btn--icon" aria-label="Opções da conta"><i data-lucide="ellipsis-vertical"></i></summary>
        <div class="yn-menu__list yn-menu__list--up">
          <a href="/configuracoes"><i data-lucide="settings"></i>Configurações</a>
          <button type="button"><i data-lucide="log-out"></i>Sair</button>
        </div>
      </details>
    </div>
  </aside>
  <div class="yn-scrim" aria-hidden="true"></div>   <!-- modelo abas: não tem -->

  <!-- 2. COLUNA PRINCIPAL -->
  <div class="yn-main">
    <!-- Faixa só quando há aviso para a tela inteira:
    <div class="yn-banner" data-tone="warning" role="status"><i data-lucide="wifi-off"></i><p>Sem internet. Os pedidos ficam guardados e sobem quando a conexão voltar.</p></div> -->

    <header class="yn-topbar">
      <!-- modelo abas: sem este botão -->
      <button class="yn-btn yn-btn--ghost yn-btn--icon yn-nav-toggle" type="button" aria-label="Abrir menu" aria-controls="menu" aria-expanded="false"><i data-lucide="menu"></i></button>
      <div><p class="yn-eyebrow">Loja Curitiba</p><h1>Pedidos</h1></div>   <!-- o contexto é opcional: aparece ao lado do título, em cinza -->
      <button class="yn-btn yn-btn--primary" type="button"><i data-lucide="plus"></i>Novo pedido</button>
      <button class="yn-btn yn-btn--ghost yn-btn--icon" type="button" data-yn-pref="tema" value="alternar" aria-label="Alternar tema claro e escuro">
        <i data-lucide="moon" class="yn-only-light"></i><i data-lucide="sun" class="yn-only-dark"></i>
      </button>
    </header>

    <main class="yn-content" id="conteudo">   <!-- tela de formulário ou de leitura: class="yn-content yn-content--narrow" -->
      <!-- conteúdo da tela -->
    </main>

    <!-- Obrigatório em sistema de cliente -->
    <footer class="yn-credit">Criado por <a href="https://cpdtech.com.br" rel="noopener" target="_blank">CPDTech</a></footer>
  </div>

  <!-- Só no modelo abas: 3 a 5 destinos; o resto vai em "Mais" (folha de baixo .yn-sheet)
  <nav class="yn-tabbar" aria-label="Menu principal">
    <a href="/" aria-current="page"><i data-lucide="house"></i>Início</a>
    <a href="/clientes"><i data-lucide="users"></i>Clientes</a>
    <a href="/pedidos"><i data-lucide="shopping-cart"></i>Pedidos<span class="yn-count">2</span></a>
    <button type="button"><i data-lucide="ellipsis"></i>Mais</button>
  </nav> -->
</div>
<script src="/sistema.js"></script>  <!-- o script abaixo, na pasta pública -->
</body>
</html>
```

**O script da casca** (`sistema.js`): gaveta no celular e menu recolhido no computador. O tema e as outras escolhas da pessoa são do `movimento.js`. Em React, a mesma lógica vira estado (`navAberta`, `menuRecolhido`) e os atributos `data-nav`, `data-sidebar` no `.yn-shell`.

```js
const casca = document.querySelector(".yn-shell");
const abrirMenu = document.querySelector(".yn-nav-toggle");
const recolher = document.querySelector(".yn-sidebar__toggle");

/* Gaveta (celular): abre pelo botão; fecha no fundo escuro, no Esc e ao escolher um item */
function definirGaveta(aberta) {
  if (aberta) casca.dataset.nav = "open"; else delete casca.dataset.nav;
  abrirMenu?.setAttribute("aria-expanded", String(aberta));
  if (aberta) casca.querySelector(".yn-nav a")?.focus({ preventScroll: true });
}
abrirMenu?.addEventListener("click", () => definirGaveta(casca.dataset.nav !== "open"));
document.querySelector(".yn-scrim")?.addEventListener("click", () => definirGaveta(false));
casca.querySelectorAll(".yn-nav a").forEach(a => a.addEventListener("click", () => definirGaveta(false)));
addEventListener("keydown", e => {
  if (e.key === "Escape" && casca.dataset.nav === "open") { definirGaveta(false); abrirMenu.focus({ preventScroll: true }); }
});

/* Menu recolhido (computador): a escolha fica guardada */
function definirRecolhido(sim) {
  if (sim) casca.dataset.sidebar = "collapsed"; else delete casca.dataset.sidebar;
  recolher?.setAttribute("aria-expanded", String(!sim));
  recolher?.setAttribute("aria-label", sim ? "Abrir menu" : "Recolher menu");
  try { localStorage.setItem("menu-recolhido", sim ? "1" : ""); } catch (e) {}
}
try { if (localStorage.getItem("menu-recolhido")) definirRecolhido(true); } catch (e) {}
recolher?.addEventListener("click", () => definirRecolhido(casca.dataset.sidebar !== "collapsed"));

/* Ícones do Lucide. Em React vêm do pacote lucide-react, sem esta linha */
addEventListener("DOMContentLoaded", () => window.lucide?.createIcons());
```

### Menu no celular: dois modelos

| Modelo | Para quem | Como monta |
|---|---|---|
| **Gaveta** (padrão) | Quem trabalha no escritório: CRM, SAC, financeiro, produção | `.yn-shell` + botão `.yn-nav-toggle` na barra do topo + `.yn-scrim`. Aberta = `data-nav="open"` no `.yn-shell`. Fecha ao tocar fora, no Esc e ao escolher um item. Ao abrir, o foco vai para o primeiro item; ao fechar, volta para o botão, os dois com `focus({ preventScroll: true })`: sem isso, fechar o menu joga a página para o começo. |
| **Abas embaixo** | Quem trabalha na rua: representante, entregador, vistoria | `.yn-shell.yn-shell--tabs` + `<nav class="yn-tabbar">` com **3 a 5** destinos (ícone + nome curto). O resto vai em "Mais", que abre uma folha de baixo (`.yn-sheet`). Botão flutuante (`.yn-fab`) e avisos sobem acima das abas sozinhos. |

No computador os dois são iguais: menu lateral fixo, que recolhe para só ícones (`data-sidebar="collapsed"`; cada link leva `title` com o nome). Telas completas para copiar: https://github.com/Yanunesxz/SystemDesing/tree/main/ui/exemplos (abertas na vitrine, seção **Telas completas**).

### Tema claro e escuro (obrigatório)

**Todo sistema tem modo claro e modo escuro.** Sem exceção: sistema interno, de cliente, app de rua, painel de TV, site.

1. **Começa igual ao aparelho.** Sem `data-theme` no `<html>`, o CSS segue o celular ou o computador.
2. **A pessoa pode trocar:** botão de lua/sol na barra do topo (na estrutura acima) e a escolha em Configurações → Aparência (abaixo). Os dois são só atributo; não escreva função de tema.
3. **A escolha fica guardada** no `localStorage` (chave `tema`). Com login, guarde também no perfil para valer em outro aparelho.
4. **Não pisca ao abrir:** o `/tema.js` do `<head>` (`public/tema.js` em React) aplica a escolha antes de a tela aparecer. Sem `defer`, e nunca num componente: ele piscaria.
5. **Só tokens.** O escuro vem dos tokens: proibido `.dark .bg-white {…}`, remapear a paleta do framework ou escrever cor fixa. Logo e gráfico em imagem têm versão para fundo escuro.
6. **Toda tela é conferida nos dois temas** antes de entregar.

### Configurações da conta e Aparência

**Todo sistema com login tem Configurações da conta,** aberta no "⋮" ao lado do nome da pessoa, no fim do menu, com quatro abas (`?aba=` no endereço): **Perfil** (nome, foto, telefone; tem Salvar), **Aparência** (vale na hora, sem Salvar), **Avisos** (o que recebe e por onde) e **Segurança** (trocar a senha, segundo fator, sair dos outros aparelhos). Aba sem nada para mostrar não aparece. Configuração da empresa é outra tela, só para quem administra. Pronta em https://github.com/Yanunesxz/SystemDesing/blob/main/ui/exemplos/configuracoes.html

**Aparência é o que a pessoa escolhe para ela.** O `movimento.js` aplica, guarda no aparelho, marca a opção certa e acompanha as outras abas; em React é o mesmo HTML em JSX, sem `checked`: quem marca a opção certa é o script.

**Em todo sistema, só o tema:**

```html
<section class="yn-form-section">
  <div class="yn-form-section__intro"><h2 id="tema">Tema</h2><p>Igual ao aparelho, ou sempre o mesmo.</p></div>
  <div class="yn-segmented" role="group" aria-labelledby="tema">
    <button type="button" data-yn-pref="tema" value="" aria-pressed="true"><i data-lucide="monitor"></i>Aparelho</button>
    <button type="button" data-yn-pref="tema" value="light" aria-pressed="false"><i data-lucide="sun"></i>Claro</button>
    <button type="button" data-yn-pref="tema" value="dark" aria-pressed="false"><i data-lucide="moon"></i>Escuro</button>
  </div>
</section>
```

Cor, altura das linhas e vidro são extras (seção 0): só o projeto que ligou põe a escolha aqui, embaixo do tema, com o HTML do arquivo do extra. A escolha de cor completa tem 15 cores prontas, a cartela (19 cores em 9 tons, de clicar), a roda (de arrastar), a régua (de escurecer) e o código. Nunca o seletor de cor do navegador (`<input type="color">`): ali o texto do botão pode sumir; aqui a letra sai branca ou preta, a que se lê em cada cor.

Pelo código: `YNMovimento.preferir("tema", "dark")` (`""` volta ao padrão). Para guardar no perfil, ouça `yn-preference` no `document` (`ev.detail.nome`, `ev.detail.valor`).

### Responsivo

**Mobile primeiro:** desenhe para 375px e depois aproveite o espaço maior.

| Faixa | Largura | O que acontece |
|---|---|---|
| Celular | até 768px | Menu vira gaveta ou abas embaixo; uma coluna; 16px de margem lateral; barra do topo com uma linha só |
| Tablet e notebook pequeno | 769px a 1.247px | Menu lateral fixo (recolha se apertar); principal e apoio ainda empilhados; grades se ajustam sozinhas |
| Computador | a partir de 1.248px, com o menu aberto | Tudo lado a lado; a tela de trabalho usa toda a largura do monitor |
| Tela de toque | qualquer largura com dedo (`pointer: coarse`) | Tudo que se aperta tem 44px; campos com letra de 16px (abaixo disso o iPhone dá zoom sozinho) |

**Responsivo pelo espaço, não só pelo aparelho.** O menu muda pelo aparelho (768px). O resto muda pela largura **de onde está**:
- a página, o `.yn-content` e o `.yn-container` são áreas que respondem ao espaço;
- principal e apoio (`.yn-cols`) ficam lado a lado a partir de 960px de área; a ficha 360 empilha abaixo de 896px;
- indicadores (`.yn-kpis`): dois por linha abaixo de 896px, lista abaixo de 544px;
- a tabela `--list` vira duas linhas por item abaixo de 768px; a `--stack` vira ficha abaixo de 640px;
- formulário longo e caixa de mensagens empilham abaixo de 720px.

A mesma ficha num painel lateral estreito empilha como no celular, mesmo num monitor grande. Os componentes `yn-*` já fazem tudo isso.

**Use o espaço do monitor:**
- **Tela de trabalho** (lista, quadro, tabela, painel, mensagens) usa toda a largura que sobra ao lado do menu. Nada de quadro rolando de lado com metade da tela vazia.
- **Nunca trave a largura da tela de trabalho.** Nada de `max-width` fixo nela nem em nada em volta dela:
  - nem `max-width: 1280px` (ou `var(--content-max)`, que saiu na v0.4.1);
  - nem `container`, `mx-auto` e as classes `max-w-5xl`, `max-w-6xl`, `max-w-7xl` e `max-w-screen-xl` do Tailwind.

  O quadro (`.yn-kanban`) abre as colunas que couberem e só rola de lado quando não cabem.
- **Monitor grande ganha coisa, não esticão:** mais coluna na lista (`data-col="extra"`), apoio ao lado do principal (`.yn-cols`).
- **Tela de formulário ou de leitura** usa `.yn-content--narrow`.
- **Componente num espaço menor que a tela** (painel lateral, metade da tela) fica dentro de `<div class="yn-container">`.

| Peça | Computador | Celular |
|---|---|---|
| Menu | Lateral fixo, recolhível | Gaveta (☰) ou abas embaixo |
| Barra do topo | Título, contexto e ações na mesma linha, 56px | Presa; contexto embaixo do título; a ação de criar (`plus`) fica só com o ícone |
| Próximo passo (`.yn-next--lead`) | Em tamanho de título, com o botão ao lado | Título em cima, botão ao lado ou embaixo |
| Indicadores (`.yn-kpis`) | Uma faixa com até 4 | O que manda em cima; os outros em lista |
| Lista de trabalho (`.yn-table--list`) | Tabela | Duas linhas de texto por item (64 a 70px) |
| Tabela de poucas linhas (`.yn-table--stack`) | Tabela | Uma ficha por item, com `data-label` em cada `td` |
| Tabela larga (`.yn-table-wrap--pin`) | Tabela | Rola de lado com a primeira coluna parada |
| Filtros da lista (`.yn-filters`) | Abertos na barra | Botão "Filtros" que abre folha de baixo |
| Ações em lote (`.yn-bulk`) | No lugar do cabeçalho da tabela | Barra no pé da tela |
| Menu de ações (`.yn-menu`) | Ao lado do botão | Sobe de baixo, com o nome do item no topo |
| Quadro (kanban) | Colunas lado a lado | Rola de lado, uma coluna por vez |
| Caixa de mensagens | Lista e conversa juntas | Lista **ou** conversa (`data-view="thread"` na `.yn-inbox`), com botão de voltar |
| Ficha 360 | Resumo fixo à esquerda | Resumo em cima, abas embaixo |
| Formulário longo | Título da seção à esquerda | Seções empilhadas; Cancelar e Salvar numa barra no pé |
| Folha de baixo | Janela no meio | Sobe de baixo, com título e botões parados |
| Botão flutuante | Evite | Carrinho ou "novo pedido" no canto de baixo |
| Grade de produtos | Quantos couberem | 2 por linha |

Regras:

1. **Nunca rolagem lateral na página.** Só rola de lado o que foi feito para isso: tabela larga, quadro, grade de tamanho e cor, filtros rápidos e abas. E só quando não há espaço sobrando.
2. **Grade sem corte fixo:** `grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr))`.
3. **Altura de tela:** `100dvh`, não `100vh`.
4. **Coisa presa embaixo** soma `env(safe-area-inset-bottom)` (os componentes já fazem; a página precisa de `viewport-fit=cover`).
5. **Nunca bloqueie o zoom** (`user-scalable=no` é proibido). A tela funciona com zoom de 200%.
6. **Imagem** com `max-width: 100%`, lugar reservado (`aspect-ratio`) e fundo neutro enquanto carrega; aparece seca, sem clarear aos poucos.
7. **Texto longo** (nome, e-mail, endereço) quebra com `overflow-wrap: anywhere` ou corta com reticências e mostra tudo no detalhe.
8. **A ação principal fica visível no celular:** no topo, no rodapé fixo do formulário ou no botão flutuante. Nunca escondida num menu. Nenhum gesto escondido (deslizar, segurar).
9. **O teclado certo em cada campo:** CNPJ `inputmode="text" autocapitalize="characters"` (tem letras, seção 9); CPF, CEP e quantidade `inputmode="numeric"`; dinheiro `inputmode="decimal"`; `type="tel"`, `type="email"` e `type="search"` nos outros. Nunca bloqueie colar.
10. **Teste** em 375px, 390–430px, 768px, 1280px e 1920px, no claro e no escuro: sem rolagem lateral, menu abrindo e fechando, botões com 44px no celular, e a tela de trabalho usando o monitor todo. Olhe também em 360px, a largura de muito Android. A aba Diagnóstico (seção 11) testa rolagem lateral, coluna escondida, barra do topo e uso da largura; toque de 44px, menu e barra da seleção você confere no celular.

### Login: a primeira tela

A única tela fora da casca. **À esquerda o que está acontecendo, à direita o que fazer.** No celular vira uma coluna, com a assinatura no lugar em que a barra do topo vai estar: ao entrar, ela não sai do lugar. Abre com o risco de 2px dos blocos. Sem cartão com sombra no meio de um fundo cinza, foto ao lado, "Bem-vindo", ícone dentro do campo nem "Lembrar de mim" que não faz nada. Tela completa, com os 8 momentos funcionando: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/exemplos/entrar.html

```html
<div class="yn-login yn-opening">   <!-- a abertura, uma vez só; parado, tire o yn-opening -->
  <main class="yn-login__box">
    <header class="yn-login__head">
      <div class="yn-sidebar__brand">Nome do Cliente</div>   <!-- a mesma assinatura do menu -->
      <button class="yn-btn yn-btn--ghost yn-btn--icon" type="button" data-yn-pref="tema" value="alternar" aria-label="Alternar tema claro e escuro"><i data-lucide="moon" class="yn-only-light"></i><i data-lucide="sun" class="yn-only-dark"></i></button>
    </header>
    <div class="yn-login__intro"><h1 id="titulo">Entrar</h1><p>Pedidos, clientes e estoque da Loja Curitiba.</p></div>
    <form class="yn-login__form" aria-labelledby="titulo" novalidate>
      <div class="yn-field">
        <label class="yn-label" for="email">E-mail</label>
        <input class="yn-input" id="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus>
      </div>
      <div class="yn-field">
        <label class="yn-label" for="senha">Senha</label>
        <div class="yn-password">
          <input class="yn-input" id="senha" type="password" autocomplete="current-password">
          <button class="yn-btn yn-btn--ghost yn-btn--sm yn-btn--icon" type="button" data-yn-show-password aria-label="Mostrar a senha" aria-pressed="false"><i data-lucide="eye"></i><i data-lucide="eye-off"></i></button>
        </div>
        <span class="yn-hint" data-yn-caps hidden>Caps Lock ligado</span>
        <span class="yn-error" role="alert" hidden></span>
      </div>
      <button class="yn-btn yn-btn--primary yn-btn--block" type="submit">Entrar</button>
      <a class="yn-btn yn-btn--link" href="/esqueci">Esqueci a senha</a>
    </form>
    <p class="yn-login__help">Ainda não tem acesso? Peça para a gestão da loja.</p>
  </main>
  <footer class="yn-credit">Criado por <a href="https://cpdtech.com.br" rel="noopener" target="_blank">CPDTech</a></footer>
</div>
```

| Momento | Título | À esquerda | À direita |
|---|---|---|---|
| Entrar | Entrar | O que se faz no sistema, em uma frase | E-mail ou usuário, senha, "Esqueci a senha" |
| Recusado | Entrar | O mesmo | Na senha: "E-mail ou senha não conferem." Nunca diga qual dos dois. O e-mail fica, e o foco volta para a senha já selecionada |
| Sessão vencida | Entre de novo | "Sua sessão venceu. Depois de entrar, você volta para o pedido 48213." | E-mail preenchido, foco na senha |
| Primeiro acesso | Crie a sua senha | "A senha é só sua: ninguém da equipe consegue ver." | Um campo só, com mostrar, dizendo quantos caracteres faltam |
| Esqueci a senha | Crie uma senha nova | "Diga o e-mail que você usa para entrar. Mandamos um link para criar outra." | E-mail já preenchido e "Mandar o link" |
| Link enviado | Veja o seu e-mail | "Se juliana@... estiver cadastrado, o link chega em alguns minutos. Olhe também o spam." | "Mandar de novo em 60 s" |
| Segundo fator | Confirme que é você | De onde vem o código | Um campo só (`inputmode="numeric" autocomplete="one-time-code"`), que aceita colar com espaço |
| Sem internet | Entrar | `.yn-alert` que some quando a conexão volta | O botão continua ligado; ao tentar, o motivo |

1. **O gerenciador de senhas funciona:** `autocomplete` certo (`username`, `current-password`, `new-password`, `one-time-code`) e nunca bloqueie colar (WCAG 2.2, 3.3.8).
2. **Tamanho no lugar de símbolo:** pelo menos 10 caracteres, sem exigir maiúscula nem símbolo. Onde a senha protege sozinha dado sensível, 15.
3. **Durante o envio** o botão diz "Entrando" (`aria-busy="true"`); o clique duplo não passa. Senha aceita, ele continua assim até a tela nova aparecer. O erro sai quando a pessoa começa a corrigir. Recarregar fica no mesmo momento com o mesmo e-mail (`history.state`, nunca no endereço), e o Voltar volta um momento.
4. **Decida pelo código do erro**, nunca pela frase em inglês, e trate usuário bloqueado como senha errada. Função pronta para o Supabase, limites e e-mail do "Esqueci a senha": seção "Login e sessão" de https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/06-seguranca-lgpd.md
5. **Celular ou computador de uma pessoa só** pode guardar o e-mail, nunca a senha. Aparelho dividido (balcão, expedição) não guarda nem o nome.
6. **Um momento empurra o outro,** e o foco vai junto: `data-momento="esqueci"` no `.yn-login__intro` e no `.yn-login__form` de cada um, os outros com `hidden`. Em React, `<Fragment key={n}>` em volta dos dois, com `data-step={n}` em cada um; sem isso, o foco se perde a cada troca.

### Visão geral: a tela do gestor no celular (obrigatória)

**Todo sistema tem uma tela chamada "Visão geral".** É o que o dono ou o gestor abre no celular, longe da mesa, para responder em 10 segundos: **o que precisa de mim agora** e **como o negócio está**. Não é o sistema inteiro encolhido: é um recorte. O conteúdo muda em cada sistema; a estrutura é sempre esta:

| Parte | Como é |
|---|---|
| Nome e rota | "Visão geral", em `/visao-geral`. Primeiro item do menu do gestor. O painel grande do computador chama "Painel", nunca "Visão geral" |
| Quem vê | Só papel de gestão (dono, gerente, administrador). Os outros papéis abrem na tela de trabalho deles |
| Topo | `<div><p class="yn-eyebrow" role="status">Atualizado às 14:32</p><h1>Visão geral</h1></div>` (o horário fica ao lado do título; no celular, embaixo) e um botão de atualizar (`refresh-cw`, com `aria-label`) |
| Abas | Se dividir, `.yn-segmented` com **Hoje** primeiro e depois o período (**Mês** ou **Semana**). No máximo 3 |
| Blocos | De 3 a 6 por aba, cada um num `.yn-block`: pendências em `.yn-links` e, só no projeto com o extra "Ranking e régua de meta" (seção 0), meta em `.yn-meter` e equipe em `.yn-ranking`; números em `.yn-kpis`, com a lista que explica o número logo embaixo (`.yn-links`), e aprovação em `.yn-decision`. Uma coluna no celular; no monitor, `.yn-cols`: o trabalho de um lado, a equipe do outro |
| Instalar | `.yn-next` com "Deixe a Visão geral na tela do celular" e, num `.yn-row`, os botões "Instalar" e "Agora não" |

1. **Feita para 375px.** Uma coluna, sem tabela, sem quadro, sem rolagem lateral. No computador a mesma rota se abre em dois lados (`.yn-cols`); lá quem manda é o Painel.
2. **Primeiro o que pede decisão** (aprovação parada, prazo vencido, integração com erro), depois o número do dia e, se houver meta combinada, a meta.
3. **Cada bloco é um número ou uma lista curta** (até 5 linhas), com comparação ("vs. ontem", "62% da meta") e **um toque que leva à tela que trabalha aquele número, já filtrada**. Número que não leva a lugar nenhum sai.
4. **Só leitura e ação de um toque** (Aprovar ou Recusar). Nada de formulário aqui.
5. **De 3 a 6 blocos por aba.** O sétimo vai para o Painel.
6. **Uma régua só.** Os números saem das mesmas consultas do Painel (`data/queries.ts`). Nunca refaça a conta nesta tela.
7. **Todos os estados:** carregando, erro, sem dados e vazio ("Nada esperando você hoje.").
8. **Segurança igual:** o ícone instalado pede login como qualquer acesso, e os números obedecem à RLS do papel.

**Instalável no celular (todo sistema).** Instalar não é funcionar sem internet; fila offline continua só para quem trabalha na rua.

- Manifesto (`vite-plugin-pwa`, modo `prompt`): `name`, `short_name` (até 12 letras), `start_url: "/"`, `display: "standalone"`, `theme_color` e `background_color` dos tokens, ícones de 192px e 512px e um `maskable`. iPhone: `<link rel="apple-touch-icon">` de 180px, sem transparência.
- A rota `/` decide: gestor no celular (ou no app instalado) vai para `/visao-geral`; os outros papéis, para a tela de trabalho deles.
- Convite para instalar na Visão geral e em Configurações, nunca em janela que pula sozinha. Android (Chrome): o botão chama o pedido do navegador (`beforeinstallprompt`). iPhone (Safari): não existe botão; mostre "No Safari: toque em Compartilhar e depois em Adicionar à Tela de Início." Some depois de instalado (`display-mode: standalone`) ou no "Agora não".
- Teste em Android e iPhone de verdade. Os critérios de instalação mudam: confira na documentação oficial do Chrome e do Safari.

**Sugestão de partida por tipo de negócio** (proponha, o dono aprova; meta e ranking, só com o extra da seção 0):

| Tipo | Hoje | Período |
|---|---|---|
| CRM | Descontos esperando aprovação; negócios sem contato há X dias; tarefas atrasadas da equipe; ganhos e perdidos do dia; contatos novos sem responsável | Ganho contra a meta; valor em negociação; taxa de ganho; quem mais vendeu |
| Representantes | Pedidos esperando aprovação (Aprovar/Recusar); pedidos do dia; pedidos com erro no ERP; representantes sem pedido hoje | Faturamento contra a meta; ranking; clientes que compraram |
| Atendimento | Casos vencidos ou vencendo hoje; exceções para aprovar; fila sem responsável; tempo da primeira resposta; WhatsApp desconectado | Abertos e resolvidos; motivos mais comuns; fila de cada pessoa |
| Loja e marketplaces | Vendas do dia por canal; pedidos para enviar hoje e atrasados; perguntas e reclamações sem resposta; anúncios pausados ou sem estoque; integração com erro | Faturamento contra a meta; mais vendidos; cancelamentos e devoluções |

Outro tipo de negócio: use a mesma lógica (o que trava hoje → o número do dia → como foi o período). Tela de exemplo: https://github.com/Yanunesxz/SystemDesing/blob/main/ui/exemplos/visao-geral.html

### Lista de trabalho (pedidos, clientes, casos, anúncios)

A tela que mais se usa. Filtros, tabela e rodapé numa moldura só, e **quem rola é a página**, não uma caixa. Tela completa para copiar: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/exemplos/pedidos.html

```html
<!-- Abre no trabalho de agora, com o que vence primeiro em cima. "Todos" é a última -->
<div class="yn-tabs" role="tablist" aria-label="Visões">
  <button class="yn-tab" role="tab" aria-selected="true">Para separar <span class="yn-count">7</span></button>
  <button class="yn-tab" role="tab" aria-selected="false">Atrasados <span class="yn-count" data-tone="danger">2</span></button>
  <button class="yn-tab" role="tab" aria-selected="false">Todos</button>
</div>

<section class="yn-data" aria-label="Pedidos" data-yn-select="1 pedido selecionado|{n} pedidos selecionados">
  <div class="yn-toolbar">
    <div class="yn-input-wrap"><i data-lucide="search"></i><input class="yn-input" type="search" placeholder="Pedido, cliente ou cidade" aria-label="Buscar pedido" aria-keyshortcuts="/"><kbd class="yn-kbd" aria-hidden="true">/</kbd></div>
    <!-- Escrito uma vez: aberto na barra no computador, folha de baixo no celular -->
    <button class="yn-btn yn-btn--secondary yn-filters__toggle" type="button" popovertarget="filtros"><i data-lucide="list-filter"></i>Filtros <span class="yn-count">2</span></button>
    <form class="yn-filters" id="filtros" popover="auto" aria-label="Filtros">
      <div class="yn-dialog__header"><h2>Filtros</h2><button class="yn-btn yn-btn--ghost yn-btn--icon" type="button" popovertarget="filtros" popovertargetaction="hide" aria-label="Fechar"><i data-lucide="x"></i></button></div>
      <div class="yn-field"><label class="yn-label" for="canal">Canal</label><select class="yn-input" id="canal"><option>Todos os canais</option></select></div>
      <div class="yn-filters__footer"><button class="yn-btn yn-btn--secondary" type="button">Limpar</button><button class="yn-btn yn-btn--primary" type="button" popovertarget="filtros" popovertargetaction="hide">Ver 38 pedidos</button></div>
    </form>
    <div class="yn-toolbar__end"><button class="yn-btn yn-btn--ghost yn-btn--icon yn-tooltip" type="button" data-tooltip="Baixar planilha" aria-label="Baixar planilha"><i data-lucide="download"></i></button></div>
  </div>

  <div class="yn-table-wrap">
    <!-- Aparece com linha marcada, por cima do cabeçalho: nada pula. No celular vai para o pé da tela -->
    <div class="yn-bulk" role="group" aria-label="Ações dos pedidos selecionados" hidden>
      <label><input type="checkbox" data-yn-clear aria-label="Desmarcar todos"></label>
      <span class="yn-bulk__count"></span>
      <div class="yn-bulk__actions"><button class="yn-btn yn-btn--ghost yn-btn--sm" type="button"><i data-lucide="package-check"></i>Separar</button></div>
    </div>
    <!-- Largura em TODAS as colunas. data-col="support" aparece com 960px de área; "extra", com 1.200px -->
    <table class="yn-table yn-table--list yn-table--fixed">
      <colgroup><col style="width: 40px"><col style="width: 190px"><col style="width: 80px"><col data-col="support" style="width: 120px"><col style="width: 160px"><col style="width: 136px"><col style="width: 116px"><col style="width: 44px"></colgroup>
      <thead><tr>
        <th class="yn-table__check"><label><input type="checkbox" data-yn-all aria-label="Selecionar todos"></label></th>
        <th scope="col">Cliente</th><th scope="col">Pedido</th><th scope="col" data-col="support">Canal</th><th scope="col">Status</th>
        <th scope="col" aria-sort="ascending"><button class="yn-table__sort" type="button">Enviar até</button></th><th scope="col" class="yn-num" aria-sort="none"><button class="yn-table__sort" type="button">Total</button></th>
        <th class="yn-table__actions"><span class="yn-sr-only">Ações</span></th>
      </tr></thead>
      <tbody><tr id="pedido-4817">   <!-- o id é o que o YNMovimento.mostrar procura -->
        <td class="yn-table__check"><label><input type="checkbox" data-yn-row aria-label="Selecionar pedido 4817"></label></td>
        <td class="yn-table__main" data-cell="title"><a href="/pedidos/4817">Mercado São Jorge</a></td>   <!-- a linha inteira abre a ficha -->
        <td data-cell="meta">4817</td>
        <td data-cell="meta" data-col="support">WhatsApp</td>
        <td><span class="yn-badge">Para separar</span></td>   <!-- sem tom: nesta linha quem tem cor é o prazo -->
        <td data-cell="status"><span class="yn-deadline" data-state="soon">Hoje até 15:00</span></td>
        <td class="yn-num" data-cell="value">R$&nbsp;3.480,00</td>
        <td class="yn-table__actions"><details class="yn-menu"><summary class="yn-btn yn-btn--ghost yn-btn--icon" aria-label="Ações do pedido 4817"><i data-lucide="ellipsis"></i></summary>
          <div class="yn-menu__list" data-title="Pedido 4817"><button type="button">Abrir pedido</button><hr><button type="button" class="yn-menu__item--danger">Cancelar pedido</button></div></details></td>
      </tr></tbody>
    </table>
  </div>
  <footer class="yn-data__foot"><p>1–50 de 312</p><p>Total do filtro <strong>R$&nbsp;84.930,20</strong></p><nav class="yn-pagination" aria-label="Páginas">…</nav></footer>
</section>
```

- **A lista abre no trabalho de hoje,** não em "Todos": a primeira aba é o que a pessoa faz ("Para separar", "Sem resposta", "Para cobrar"), já escolhida, com o que vence primeiro em cima. "Todos" é a última. Contador que zera some (`.yn-count` vazio não aparece).
- **Some as larguras antes de entregar.** Num monitor de 1280 com o menu aberto sobram 990px para a lista. As colunas que ficam sempre somam até 766px; com as `support`, até 958px; com as `extra`, até 1.198px. Passou disso, ela rola de lado e esconde o valor e o "…". Largura da coluna: o texto mais comprido em 14px, mais 24px. Prontas: caixa 40, código (`ORD-1205`) 96, status 160 (200 com "Aguardando pagamento"), prazo 136, valor 116, "…" 44. O que sobra é do nome, com no mínimo 160.
- **Marcar várias:** ponha `data-yn-rest` num botão da barra (`<button class="yn-btn yn-btn--link" type="button" data-yn-rest>Marcar todos</button>`) para marcar o que falta da página. A contagem avisa quando o filtro esconde linha marcada. Em React, esconda a linha filtrada com `hidden={!bate(p)}` em vez de tirá-la com `.filter()`, senão ela some da conta e continua no estado. E, para a barra acompanhar o que muda sem clique (limpou depois de arquivar, o sistema marcou), chame `useEffect(() => { YNMovimento.contarSelecao(area.current); }, [selecionados, filtro])`. Lista em React com mais de 100 linhas: ouça `yn-select-many` na área, chame `ev.preventDefault()` e marque ou desmarque as `ev.detail.caixas` com um `setState` só: `ev.detail.marcar` diz qual (`true` marca, `false` desmarca; o Desmarcar todos e o Esc também passam por aqui). Lista virtualizada (só parte das linhas no HTML) não usa `data-yn-select`: a contagem só enxerga o que está na página; conte no estado e desenhe a `.yn-bulk` por ele.
- **No celular e no tablet o rodapé da lista mostra só o primeiro e o último item,** e no celular o `.yn-toolbar__end` some. Se o total decide, ponha-o no primeiro: `<p>312 pedidos, <strong>R$&nbsp;84.930,20</strong></p>`.
- **Ações da seleção:** até três, com verbo curto ("Separar", "Avisar clientes"); a quarta vai para o "…". A primeira é a principal: fica cheia, e o botão da barra do topo perde o cheio enquanto a barra está aberta.
- **Número que a pessoa copia** (pedido, rastreio): `data-yn-text` na célula; dois cliques selecionam, sem abrir a ficha.
- **No celular** valem os quatro cantos: `data-cell="title"` e `"value"` em cima, `"meta"` (até três) e `"status"` embaixo. Célula sem `data-cell` some.
- **Prazo e status na mesma lista:** no celular cabe um. Em cada linha, `data-cell="status"` vai na célula que pede atenção: na do prazo, se está vencendo ou venceu; na do status, se não. O canto `"value"` é do valor ou da quantidade, nunca do prazo.
- **Filtros:** até cinco campos no `.yn-filters`; o que passar vira aba ou sai. No computador o campo ligado fica marcado e o "Limpar" aparece ao lado; no celular o botão "Filtros" mostra quantos: não repita em etiqueta. "Ordenar por" só no celular: `<div class="yn-field yn-field--sheet">`. A primeira opção de todo `<select>` é "todos".
- **Tela sem barra de filtros** (quadro, relatório): etiquetas num `.yn-row`. Ligada: `<span class="yn-filter" data-applied><button type="button">Canal <strong>Shopee</strong></button><button type="button" aria-label="Tirar o filtro Canal"><i data-lucide="x"></i></button></span>`; disponível, tracejada: `<button class="yn-filter" type="button">Status</button>`.
- **Carregar:** primeira vez, `<table aria-busy="true">` com linhas vazias, mantendo o `data-cell` nas células que aparecem no celular. Trocar de página, filtro ou ordem: as linhas ficam, mais claras (`aria-busy="true"`).
- **Cinco vazios diferentes:** vazia de verdade (diz como o primeiro item entra), filtro sem resultado (repete o filtro e oferece "Limpar filtros"), erro (o que houve e "Tentar de novo"), tudo resolvido ("Nada esperando você hoje.") e sem permissão ("Você não vê os pedidos da Loja Joinville. Peça ao gestor."): a RLS esconde as linhas sem dar erro, então o sistema confere o papel antes de dizer que está vazio. Embaixo do cabeçalho da lista: `yn-empty yn-empty--start`.
- **"Mostrar mais" ou páginas?** Lista de que se lê o começo (conversas, histórico, resultado de busca): `<button class="yn-btn yn-btn--secondary" type="button">Mostrar mais 50</button>` no `.yn-data__foot`, ao lado de "50 de 312"; as que já estão na tela ficam. Lista que a pessoa percorre até o fim ou onde volta ao mesmo ponto: `.yn-pagination`. Nunca carregar sozinho ao rolar: o rodapé foge e ninguém sabe quanto falta.
- Total e contagem saem do banco, com o mesmo filtro. Aba, filtro, ordem e página ficam na URL.

### Ficha (pedido, cliente, ordem de serviço)

Na barra do topo, o código no `h1` e o cliente no contexto; à direita, só o "…" e o tema. O que fazer agora abre a tela em tamanho de título e leva o botão principal: **o botão cheio mora ao lado do que ele resolve**, não no canto da barra. Fez, o próximo passo aparece no lugar e o foco vai para ele. O que a pessoa teria de lembrar (recado do comprador, cliente devendo) vem logo abaixo, antes de ela decidir. Tela completa, com o caminho inteiro funcionando: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/exemplos/pedido.html

```html
<nav class="yn-breadcrumb" aria-label="Você está em"><ol><li><a href="/pedidos" data-yn-back>Pedidos</a></li><li aria-current="page">4817</li></ol></nav>

<div class="yn-next yn-next--lead">   <!-- passou da hora: data-state="late" -->
  <div class="yn-next__body"><p class="yn-next__title">Separar 12 itens</p><p class="yn-next__meta">A coleta passa hoje, às 15:00</p></div>
  <button class="yn-btn yn-btn--primary" type="button">Marcar como separado</button>
</div>
<div class="yn-alert" role="note"><i data-lucide="message-square-text"></i><div><strong>Recado do comprador:</strong> Deixar na portaria com a Dona Cida.</div></div>

<div class="yn-split">
  <aside class="yn-split__aside">
    <section class="yn-card yn-stack yn-stack--sm">
      <div class="yn-head"><h2>Mercado São Jorge</h2><span class="yn-badge" data-tone="warning">Para separar</span></div>
      <dl class="yn-dl yn-dl--rows"><div><dt>Telefone</dt><dd>(41) 98765-4321</dd></div><div><dt>CNPJ</dt><dd>12.ABC.345/01DE-35</dd></div></dl>
      <a class="yn-btn yn-btn--secondary yn-btn--block" href="#"><i data-lucide="message-circle"></i>Falar no WhatsApp</a>
    </section>
  </aside>
  <div class="yn-stack">
    <!-- em React: sem data-yn-tabs e sem tabindex -->
    <div class="yn-tabs" role="tablist" aria-label="Detalhes do pedido" data-yn-tabs>
      <button class="yn-tab" type="button" role="tab" aria-selected="true" aria-controls="andamento">Andamento</button>
      <button class="yn-tab" type="button" role="tab" aria-selected="false" aria-controls="itens" tabindex="-1">Itens</button>
    </div>
    <!-- .yn-container responde à largura da aba: no monitor grande, etapas e histórico ficam lado a lado -->
    <div class="yn-container" id="andamento" role="tabpanel"><div class="yn-cols">
      <section class="yn-cols__side"><div class="yn-stack yn-stack--sm">
        <div class="yn-head"><h2>Etapas</h2></div>
        <ol class="yn-steps">
          <li class="yn-step" data-state="done"><span class="yn-step__dot"><i data-lucide="check"></i></span><div><p class="yn-step__title">Pago</p><p class="yn-step__meta">Pix</p></div><span class="yn-step__meta">hoje, 10:12</span></li>
          <li class="yn-step" data-state="current"><span class="yn-step__dot"></span><div><p class="yn-step__title">Separação</p><p class="yn-step__meta">Carlos M.</p></div><span class="yn-step__meta">desde 11:05</span></li>
          <li class="yn-step" data-state="pending"><span class="yn-step__dot"></span><div><p class="yn-step__title">Coleta</p></div><span class="yn-step__meta">até 15:00</span></li>
        </ol></div></section>
      <section class="yn-stack yn-stack--sm">
        <div class="yn-head"><h2>Histórico</h2><button class="yn-btn yn-btn--link" type="button">Registrar contato</button></div>
        <ol class="yn-timeline"><li class="yn-timeline__item" data-tone="success"><span class="yn-timeline__icon"><i data-lucide="check"></i></span><div><p class="yn-timeline__head"><strong>Mercado São Jorge</strong> pagou no Pix <time class="yn-timeline__time">10:12</time></p></div></li></ol>
      </section>
    </div></div>
    <div id="itens" role="tabpanel" hidden>
      <div class="yn-table-wrap"><table class="yn-table yn-table--stack">
        <thead><tr><th scope="col">Item</th><th scope="col" class="yn-num">Quantidade</th><th scope="col" class="yn-num">Valor</th></tr></thead>
        <tbody><tr><td>Camiseta básica preta</td><td class="yn-num" data-label="Quantidade">12</td><td class="yn-num" data-label="Valor">R$&nbsp;3.480,00</td></tr></tbody>
        <tfoot><tr><th scope="row" colspan="2">Total</th><td class="yn-num">R$&nbsp;3.480,00</td></tr></tfoot>
      </table></div>
    </div>
  </div>
</div>
```

### Componentes

**Três jeitos de juntar coisas**, e só três: o **bloco** (`.yn-block`) abre com um risco de 2px em tinta, sem caixa, e serve para ler (pendências, ranking, resumo do mês); a **caixa** (`.yn-card`) é um objeto (um cliente, um pedido, um produto); a **moldura** (`.yn-data`) é a lista de trabalho. `.yn-kpis` já abre com o risco. Entre blocos, 24px; dentro, 12px.

| Componente | HTML |
|---|---|
| Botão principal (**um por tela**) | `<button class="yn-btn yn-btn--primary">Salvar pedido</button>` |
| Botão secundário / discreto / link | `yn-btn--secondary` (o que também dá para fazer) · `yn-btn--ghost` (cancelar, voltar, o que se repete em cada linha) · `yn-btn--link` (ação miúda no texto: "Limpar filtros") |
| Botão de perigo | `<button class="yn-btn yn-btn--danger">Excluir</button>` na tela; `yn-btn--danger-solid` só na janela que confirma |
| Botão com ícone / só ícone / pequeno | `<button class="yn-btn yn-btn--secondary"><i data-lucide="download"></i>Exportar</button>` · `yn-btn--icon` com `aria-label` · `yn-btn--sm` (no celular volta a ter 44px) |
| Botão dividido ou grupo | `<div class="yn-btn-group"><button class="yn-btn yn-btn--primary">Novo pedido</button><details class="yn-menu"><summary class="yn-btn yn-btn--primary yn-btn--icon" aria-label="Outras formas de criar pedido"><i data-lucide="chevron-down"></i></summary><div class="yn-menu__list">...</div></details></div>` |
| Botão que liga e desliga | `<button class="yn-btn yn-btn--secondary" aria-pressed="true">Só os meus</button>`: o texto não muda |
| Botão desligado com motivo | `<button class="yn-btn yn-btn--primary yn-tooltip" aria-disabled="true" data-tooltip="Falta o CNPJ do cliente">Emitir nota</button>` |
| Botão em cima de foto ou mapa | `<button class="yn-btn yn-btn--glass yn-btn--icon" aria-label="Favoritar"><i data-lucide="heart"></i></button>`. Numa tela comum não existe |
| Botão carregando / confirmado | `aria-busy="true" aria-disabled="true"` com "Salvando" · `data-state="done"` com "Salvo". `YNMovimento.salvar(botao, () => api.salvar(dados))` faz os dois |
| Botão de largura toda (login, pagamento) | `<button class="yn-btn yn-btn--primary yn-btn--block">Pagar agora</button>`, logo abaixo do último campo |
| Título de bloco com ação | `<div class="yn-head"><h2>Pedidos de hoje</h2><a class="yn-btn yn-btn--link" href="/pedidos">Ver todos</a></div>` |
| Bloco de leitura | `<section class="yn-block"><div class="yn-head"><h2>Precisa de você</h2></div>...</section>`: abre com o risco de 2px, sem caixa. Todo título de bloco fica em `.yn-head`, com ação ou sem |
| Card | `<section class="yn-card">...</section>`: só para o que é um objeto. Nunca card dentro de card |
| Pilha e linha | `yn-stack` (24px entre blocos) · `yn-stack yn-stack--sm` (12px dentro de um) · `yn-row` (botões lado a lado, quebram sozinhos) |
| Indicadores | `<div class="yn-kpis"><a class="yn-kpi yn-kpi--lead" href="/pedidos"><span class="yn-kpi__icon" data-tone="success"><i data-lucide="chart-column"></i></span><p class="yn-eyebrow">Vendas do mês</p><p class="yn-kpi__value"><small>R$&nbsp;</small>248.930<small>,50</small></p><p class="yn-kpi__delta yn-kpi__delta--up"><strong>+12,4%</strong> sobre novembro</p></a><a class="yn-kpi" href="/atrasados">...</a></div>`: uma faixa, até 4, um `--lead` por tela. `--up` é boa notícia (verde) e `--down`, má (vermelho): não é o lado do sinal. Subiu o que é ruim (atrasados, custo)? `<p class="yn-kpi__delta"><strong data-tone="danger">+2</strong> sobre ontem</p>`. Sem comparação, uma frase curta no mesmo lugar ("3 saem hoje"). **Ícone colorido em cada número** (`.yn-kpi__icon`, sempre o primeiro de dentro), e a cor diz a situação do número, não a da comparação: `success` entrou ou bateu, `info` está andando (para separar, em negociação), `warning` pede atenção, `danger` atrasou ou perdeu; sem `data-tone`, em tinta (ticket médio, taxa, contagem sem situação). Zerou o que era problema (0 atrasados)? Tire o `data-tone`: vermelho com zero assusta à toa. Nunca sorteie cor para enfeitar. Tem lista por trás, é `<a>` (`<button>` se ela abre na própria tela); não tem (ticket médio), é `<div>`. Carregando: `<span class="yn-kpi__icon yn-skeleton"></span>` no lugar do ícone, para a faixa não mudar de altura. Dinheiro em dois pesos, como a assinatura CPDTech: o "R$" e os centavos no `<small>`. Na coluna da ficha 360, a faixa vai dentro de um `<div class="yn-container">`: sem ele, ela mede a tela, não a coluna. Na `.yn-cols` não precisa: cada lado já mede a si mesmo. Mais de 4 números: um `.yn-block` com título e a faixa dentro para cada assunto ("Quanto custou", "O que trouxe"). Sem base: `yn-kpi__value yn-kpi__value--empty` com "Sem dados" (nunca 0 ou NaN) |
| Pendências (a linha inteira é o link) | `<ul class="yn-links"><li><a href="/aprovacoes"><span class="yn-count" data-tone="danger">3</span><span class="yn-links__text">Descontos esperando aprovação</span></a></li></ul>`. Segunda linha: `<span class="yn-hint">` dentro do texto; valor: `<span class="yn-num">` depois dele |
| Principal e apoio lado a lado | `<div class="yn-cols"><div>blocos</div><aside class="yn-cols__side">resumo</aside></div>`: 24px entre os blocos dos dois lados. A ordem é a do HTML: o apoio depois fica à direita no monitor e embaixo no celular |
| Tabela | Lista de trabalho: seção acima. Simples: `<div class="yn-table-wrap"><table class="yn-table yn-table--stack">` com `data-label` em cada `td`; valores com `class="yn-num"`; célula sem dado fica vazia com o `data-label` e mostra "—" sozinha; texto e link na mesma célula vão juntos num `<span>`; o comentário do valor é outra peça ao lado (`R$&nbsp;1.240,00 <span class="yn-hint">em 3 vezes</span>`) e no celular desce sozinho quando não cabe; total no pé, na coluna dos valores: `<tfoot><tr><th scope="row" colspan="2">Total</th><td class="yn-num">R$&nbsp;3.528,00</td></tr></tfoot>`; grupo com `<tr class="yn-table__group"><th colspan="6" scope="rowgroup">Curitiba <span class="yn-count">12</span></th></tr>` |
| Status | `<span class="yn-badge" data-tone="success">Entregue</span>` (`success`, `info`, `warning`, `danger`; sem tom = neutro). O CSS desenha o sinal |
| Prazo | `<span class="yn-deadline" data-state="late">Atrasado 1 dia</span>` (`soon`, `late`, `done`, `paused`; o texto diz o estado) |
| Categoria / contador / fatos lado a lado | `<span class="yn-chip">Atacado</span>` · `<span class="yn-count" data-tone="danger">3</span>` (acima de 99: "99+") · `<p class="yn-meta"><span>Cód. 10482</span><span>38 em estoque</span></p>` |
| Campo | `<div class="yn-field"><label class="yn-label" for="cnpj">CNPJ</label><input class="yn-input" id="cnpj" inputmode="text" autocapitalize="characters" aria-describedby="cnpj-ajuda"><span class="yn-hint" id="cnpj-ajuda">Aceita letras e números.</span></div>`. Marque o opcional, não o obrigatório: `<span class="yn-muted">(opcional)</span>`. CEP e número: `yn-field--short` |
| Campo com unidade / com ícone | `<div class="yn-affix"><span>R$</span><input class="yn-input" inputmode="decimal"></div>` · `<div class="yn-input-wrap"><i data-lucide="search"></i><input class="yn-input" type="search"></div>` |
| Senha | `<div class="yn-password"><input class="yn-input" type="password" autocomplete="current-password"><button data-yn-show-password ...></div>` ("Login", acima): mostra, esconde de novo ao enviar e avisa do Caps Lock |
| Campo com erro | `<input class="yn-input" aria-invalid="true" aria-describedby="e1"><span class="yn-error" id="e1">Falta o endereço depois do @.</span>` |
| Caixa, opção única, chave | `<label class="yn-check"><input type="checkbox"> Enviar NF por e-mail</label>` · chave (vale na hora, sem Salvar): `<label class="yn-check"><input type="checkbox" role="switch" class="yn-switch"> Avisar no WhatsApp</label>` |
| Grupo de caixas | `<fieldset class="yn-fieldset"><legend>O que ficou junto</legend><label class="yn-check"><input type="checkbox"> Capinha</label>...</fieldset>` |
| Escolha com explicação | `<label class="yn-choice"><input type="radio" name="frete"><span><strong>Mercado Envios</strong><span>Etiqueta pronta, coleta às 15:00</span></span></label>` |
| Escolha de visão | `<div class="yn-segmented" role="group" aria-label="Ver como"><button aria-pressed="true">Lista</button><button aria-pressed="false">Quadro</button></div>` |
| Busca com lista | `<div class="yn-combobox"><input class="yn-input" id="cliente" role="combobox" aria-expanded="false" aria-controls="l1"><ul class="yn-listbox" role="listbox" id="l1"></ul></div>` + `YNMovimento.sugerir(campo, { procurar: texto => api.clientes(texto), escolher: cliente => {} })`. `procurar` devolve `[{ nome, apoio }]` ou uma promessa; setas movem, Enter escolhe, Esc fecha. Sem resultado, `vazio: { acao: "Cadastrar cliente", executar }` põe o botão. Em React: `useEffect(() => YNMovimento.sugerir(ref.current, { procurar: t => api.clientes(t), escolher: cliente => setPedido(p => ({ ...p, cliente })) }), [])`, com as dependências vazias e sempre `p => ...`: `{ ...pedido }` ali dentro é o pedido da primeira tela e apaga o que a pessoa já digitou. Mudou o texto depois de escolher, a escolha não vale mais: `onChange={() => setPedido(p => ({ ...p, cliente: null }))}` no campo; em HTML, `campo.addEventListener("input", () => pedido.cliente = null)` |
| Filtro rápido fora de lista | `<div class="yn-chips"><button class="yn-chip" aria-pressed="true">Atrasados <span class="yn-count">3</span></button></div>` |
| Abas / trilha / paginação | `<div class="yn-tabs" role="tablist" data-yn-tabs><button class="yn-tab" type="button" role="tab" aria-selected="true" aria-controls="resumo">Resumo</button>...</div>`: com `data-yn-tabs`, clique e setas mostram o painel do `aria-controls` (os outros começam com `hidden`). Para guardar a aba no endereço, ouça `yn-tab` na `.yn-tabs` (`ev.detail.aba`), não o `click`: a seta troca de aba sem clicar. Em React a aba é estado: deixe sem o `data-yn-tabs` e sem o `tabindex`, para o Tab passar por todas · `<nav class="yn-breadcrumb"><ol><li><a>Clientes</a></li>...</ol></nav>` · `<nav class="yn-pagination">...<button aria-current="page">3</button></nav>` |
| Menu de ações | `<details class="yn-menu"><summary class="yn-btn yn-btn--secondary">Ações</summary><div class="yn-menu__list" data-title="Pedido 4817"><button>Editar</button><hr><button class="yn-menu__item--danger">Excluir</button></div></details>`. Com estado em React: `<details className="yn-menu" open={aberto} onToggle={e => setAberto(e.currentTarget.open)}>` |
| Dica | `<button class="yn-btn yn-btn--ghost yn-btn--icon yn-tooltip" data-tooltip="Exportar" aria-label="Exportar">...</button>`. Não aparece no celular: o que a pessoa precisa ler vai na tela |
| Perguntar antes do que não volta | `await YNMovimento.perguntar({ titulo: "Excluir o pedido 4821?", texto: "O histórico some para todos.", acao: "Excluir pedido", perigo: true, fazendo: "Excluindo", feito: "Pedido 4821 excluído.", executar: () => api.excluir(4821) })`. Nunca `confirm()` |
| Encerrar com o motivo (cancelar, recusar, perder, inativar) | O mesmo `perguntar`, com `motivos: { out_of_stock: "Sem estoque", other: "Outro" }`. Até 6 ficam à vista, mais que isso vira lista; "Outro" pede uma frase. `executar` recebe `{ motivo, rotulo, nota }`, e a resposta é esse mesmo objeto (ou `false`). O banco guarda o código em `motivo` |
| Aviso rápido, com Desfazer | `YNMovimento.avisar("3 pedidos arquivados.", { desfazer: () => api.desarquivar(ids) })` |
| Aviso na tela | `<div class="yn-alert" data-tone="success"><i data-lucide="circle-check"></i><div><strong class="yn-alert__title">Pedido salvo</strong>O faturamento já recebeu.</div></div>` |
| Faixa no topo da tela | `<div class="yn-banner" data-tone="warning" role="status"><i data-lucide="wifi-off"></i><p>Sem internet...</p></div>`. Modo demonstração: `data-tone="info"`, ícone `flask-conical`, "Modo demonstração. Os dados são de exemplo." Sem `data-tone` ela sai em tinta cheia: só para ambiente de teste que parece o de verdade. A faixa rola com a página: quando a internet cair, avise também com `YNMovimento.avisar("Sem internet. O pedido fica guardado e sobe sozinho.")`, que aparece onde a pessoa estiver |
| Janela / painel lateral / folha de baixo | `<dialog class="yn-modal">`, `<dialog class="yn-drawer">` ou `<dialog class="yn-sheet">` (sobe de baixo no celular), abertos com `showModal()`; dentro, `.yn-dialog__header` e `.yn-dialog__footer`; ações da folha em `.yn-sheet__actions`. Com campo: `data-yn-guard="Descartar o que você escreveu?"` no `<dialog>` (Esc pergunta antes), `data-yn-close` no × e no Cancelar, `autofocus` no primeiro campo. Em React o `autoFocus` não serve aqui (ele não vira atributo e o foco cai no ×): escreva `<input className="yn-input" ref={el => el?.setAttribute("autofocus", "")} />`. E mude o estado no `onClose`: é o evento que sai em todo jeito de fechar (Esc, ×, Descartar) |
| Passos numa janela | `<div class="yn-flow"><section><h2>Escolha a planilha</h2>...</section><section hidden>...</section></div>`: mostre um e esconda os outros com `hidden` (React: `hidden={passo !== 2}`, que segura a altura da janela; se ele põe e tira, `key={passo} data-step={passo}`, e aí os botões mudam de lugar a cada passo). Os botões ficam num `.yn-dialog__footer` só, depois do `.yn-flow`; no `.yn-dialog__header`, `<p class="yn-eyebrow">Passo 2 de 3</p>`, porque o título é o `h2` do passo. Avançar vem da direita, voltar vem da esquerda, o foco vai para o título. Só para telas em ordem |
| Fim de um fluxo | `<section class="yn-done" aria-labelledby="f"><header class="yn-done__head"><h2 class="yn-done__title" id="f">Pedido enviado</h2><p class="yn-done__value">R$ 3.455,20</p></header><p class="yn-done__text">O que vem depois.</p><dl class="yn-dl yn-dl--rows">...</dl><div class="yn-done__actions">botão principal e secundário</div></section>`, no lugar do formulário (que sai da tela). `data-state="partial"` quando ficou coisa para trás. Pedido enviado, planilha importada, mês fechado: nunca só um aviso que some |
| Voltar da ficha para a lista | `<a href="/pedidos" data-yn-back>Pedidos</a>` no `.yn-breadcrumb` da ficha: volta com o filtro, na mesma altura, com a linha marcada. React: `<Link to={YNMovimento.voltarPara("/pedidos")} data-yn-back>`. Lista que não é `.yn-table` nem `.yn-kanban`: `data-yn-return` na caixa dela |
| Sanfona | `<details class="yn-accordion"><summary>Pergunta</summary><p>Resposta</p></details>` |
| Progresso / carregando | `<progress class="yn-progress" value="65" max="100"></progress>` · `<span class="yn-spinner"></span>` · `<div class="yn-skeleton"></div>` |
| Estado vazio | `<div class="yn-empty"><span class="yn-empty__icon"><i data-lucide="inbox"></i></span><p class="yn-empty__title">Nenhum pedido ainda</p><p>Os pedidos do Mercado Livre entram aqui sozinhos.</p><button class="yn-btn yn-btn--secondary">Conectar uma loja</button></div>` |
| Falha ao carregar | `<div class="yn-empty" data-state="error" role="alert">` + ícone `cloud-off`, "Não deu para carregar...", botão "Tentar de novo" e `<span class="yn-empty__code">Código PED-503</span>` |
| Próximo passo | `yn-next yn-next--lead` abre a tela em tamanho de título (Painel e ficha, um por tela). No meio dela: `<div class="yn-next" data-state="late"><span class="yn-next__icon"><i data-lucide="phone"></i></span><div class="yn-next__body"><p class="yn-next__title">Ligar para...</p><p class="yn-next__meta">Hoje, 14:00</p></div><button class="yn-btn yn-btn--secondary">Registrar</button></div>` |
| Ficha 360 / ficha de dados | Modelo na seção acima: `<div class="yn-split"><aside class="yn-split__aside">resumo</aside><div class="yn-stack">abas</div></div>` · `<dl class="yn-dl"><div><dt>CNPJ</dt><dd>12.ABC.345/01DE-35</dd></div></dl>` (`.yn-dl--rows` = um por linha; `dd` vazio mostra "—"; conta em reais: `class="yn-num"` em todos os `dd`, senão ela não alinha à direita) |
| Etapas | `<ol class="yn-steps"><li class="yn-step" data-state="done"><span class="yn-step__dot"><i data-lucide="check"></i></span><div><p class="yn-step__title">Faturado</p><p class="yn-step__meta">NF 18.204</p></div></li></ol>` (`done`, `current`, `pending`) |
| Histórico | `<ol class="yn-timeline"><li class="yn-timeline__item" data-tone="success"><span class="yn-timeline__icon"><i data-lucide="phone"></i></span><div><p class="yn-timeline__head"><strong>Carlos M.</strong> ligou <time class="yn-timeline__time">10:42</time></p><p class="yn-timeline__quote">Texto</p></div></li></ol>` (mais novo em cima) |
| Quadro (funil, produção) | `<div class="yn-kanban"><section class="yn-kanban__col"><div class="yn-kanban__head"><h2 class="yn-kanban__title">Proposta</h2><span class="yn-count">3</span><span class="yn-kanban__total">R$&nbsp;18.400</span></div><article class="yn-kanban__card"><p class="yn-kanban__card-title"><a href="#">Rede Supernova</a></p><div class="yn-kanban__meta"><span>R$&nbsp;9.850,00</span><span class="yn-deadline">Sex 10:30</span></div><div class="yn-kanban__actions">← Abrir →</div></article></section></div>`; colunas `data-lane="won"`/`"lost"` para ganho e perdido. **Todo card se move pelas setas**, não só arrastando. Com o nome em link, o link "Abrir" some sozinho; ação ("Concluir") é `<button>` e fica |
| Mensagens (WhatsApp, SAC) | Direto no `.yn-content`, a `.yn-inbox` ocupa o que sobra da tela, e o campo de escrever está sempre à vista: não escreva altura. Busca, abas e filtros da fila vão em cima dela. `.yn-inbox` > `.yn-inbox__list` (itens `.yn-inbox__item`) + `.yn-thread` > `.yn-thread__head`, `.yn-thread__body` com `.yn-bubble` (`data-from="them"`, `"me"`, `"note"` nota interna, `"system"`; `data-state="failed"`), `.yn-composer`. `data-yn-follow` no `.yn-thread__body`: abre no fim, acompanha, e quem está lendo lá em cima fica onde está e vê "2 novas"; mandou mensagem, nota ou arquivo, vai ao fim. Não escreva `scrollIntoView` a cada mensagem. Em React, `key` com o id da conversa no `.yn-thread`. O campo cresce com o texto. Enter manda só com `matchMedia("(pointer: fine)")`; no celular é linha nova. No começo de cada balão, `<span class="yn-sr-only">Cliente:</span>` ou `Você:`: quem ouve a tela não vê o lado do balão |
| Mensagens por dentro | Item (`data-unread` enquanto não foi lida): `<li><a class="yn-inbox__item" href="#" aria-current="true"><span class="yn-avatar">MS</span><span class="yn-inbox__name">Mercado São Jorge</span><span class="yn-inbox__time">14:32</span><span class="yn-inbox__preview">Vocês entregam sábado?</span><span class="yn-count">2</span></a></li>` · topo da conversa: `<button class="yn-btn yn-btn--ghost yn-btn--icon yn-thread__back" type="button" aria-label="Voltar para as conversas"><i data-lucide="arrow-left"></i></button><div class="yn-thread__title"><p class="yn-label">Mercado São Jorge</p><p class="yn-hint">WhatsApp, caso SAC-0042</p></div>` · no corpo, `<span class="yn-thread__day">Hoje</span>`; no balão, `<span class="yn-bubble__author">` em cima, o texto num `<p>` e, logo depois dele, `<div class="yn-bubble__meta">09:12</div>`: a hora entra no fim da última linha, como no WhatsApp. Com o texto em `<div>`, ela desce para uma linha só dela. Lida: `<i data-lucide="check-check"></i><span class="yn-sr-only">Lida</span>` depois da hora · foto, dentro do balão: `<ul class="yn-gallery"><li><a class="yn-gallery__item" href="grande.jpg" data-yn-view data-name="caneca.jpg"><img src="pequena.jpg" alt="Caneca trincada"></a></li></ul>` (extra de fotos): uma sai larga, várias saem duas por linha, e `<img>` solta fica maior que a conversa · campo de escrever, três peças: `<div class="yn-composer"><button class="yn-btn yn-btn--ghost yn-btn--icon" type="button" aria-label="Anexar arquivo"><i data-lucide="paperclip"></i></button><textarea class="yn-input" rows="1" aria-label="Mensagem" placeholder="Escreva a mensagem"></textarea><button class="yn-btn yn-btn--primary yn-btn--icon" type="button" aria-label="Enviar"><i data-lucide="send"></i></button></div>`. Mais um botão, ou Enviar por extenso, só no computador (`yn-only-wide`): no celular, o texto fica com metade do espaço |
| Catálogo | `<div class="yn-catalog"><article class="yn-product"><div class="yn-product__media"><img src="..." alt="Camiseta básica vinho" loading="lazy"></div><div class="yn-product__body"><p class="yn-product__name">...</p><p class="yn-product__meta">Cód. 10482, 38 em estoque</p><p class="yn-product__price">R$&nbsp;142,80</p></div></article></div>` (`data-stock="out"` sem estoque) |
| Quantidade / grade tamanho × cor | `<div class="yn-qty"><button aria-label="Diminuir">−</button><input inputmode="numeric" aria-label="Quantidade"><button aria-label="Aumentar">+</button></div>` · `<div class="yn-grade-wrap"><table class="yn-grade">` com `<input inputmode="numeric" placeholder="0" aria-label="Preto, M">` por célula; sem estoque = `disabled`; total em `.yn-grade__total` |
| Botão flutuante | `<a class="yn-fab" href="/carrinho"><i data-lucide="shopping-cart"></i>Carrinho <span class="yn-count">3</span></a>` (só no celular, um por tela) |
| Decisão (aprovar/reprovar) | `<div class="yn-decision"><div class="yn-decision__head"><h3 class="yn-decision__title">Desconto de 15% no pedido 4822</h3></div><dl class="yn-dl yn-dl--rows">fatos</dl><div class="yn-decision__actions"><button class="yn-btn yn-btn--secondary" type="button">Reprovar</button><button class="yn-btn yn-btn--primary" type="button">Aprovar</button></div></div>`; reprovar pede o motivo (`perguntar` com `motivos`) |
| Gráfico de barras | `<ul class="yn-bars"><li class="yn-bars__row" style="--value: 86"><span class="yn-bars__label">Carlos M.</span><span class="yn-bars__track"><span class="yn-bars__fill"></span></span><span class="yn-bars__value">R$&nbsp;82,4 mil</span></li></ul>` (`--value` de 0 a 100, em relação à maior). Compara valores; quanto cada um é do todo é a peça de baixo. Em pé: `.yn-columns` > `<div class="yn-columns__col" data-value="22" style="--value: 55">` (o número em cima e a altura, de 0 a 100) > `.yn-columns__bar` e o nome do dia. `aria-current="true"` destaca uma barra. Sempre com `<details class="yn-as-table"><summary>Ver como tabela</summary>...</details>` |
| Partes de um todo | `<figure class="yn-parts" aria-label="Vendas por canal"><div class="yn-parts__bar" aria-hidden="true"><span style="--value: 62"></span><span style="--value: 38"></span></div><ul class="yn-parts__legend"><li><span>Mercado Livre</span><strong>62%</strong> <span>R$&nbsp;39.022</span></li></ul></figure>` e o "Ver como tabela" embaixo. Do maior para o menor, até seis: o resto junta em "Outros". `data-tone` quando a parte é um status |
| Ranking / régua de meta | `<ol class="yn-ranking"><li aria-current="true"><span class="yn-avatar">CM</span><span class="yn-ranking__name">Carlos M. (você)</span><span class="yn-ranking__value">R$&nbsp;82.400,00</span></li></ol>` · `<div class="yn-meter" data-state="behind" style="--value: 62; --expected: 70"><div class="yn-meter__head"><h2>Meta do mês</h2><p class="yn-meter__value">62%</p></div><div class="yn-meter__track"><span class="yn-meter__fill"></span><span class="yn-meter__mark"></span></div><div class="yn-meter__legend">...</div></div>` (`behind`, `ahead`, `done`) |
| Formulário longo | `<section class="yn-form-section"><div class="yn-form-section__intro"><h2>Empresa</h2><p>...</p></div><div class="yn-form-grid">campos (`.yn-field--full` ocupa a linha)</div></section>` + `<div class="yn-form-footer"><span class="yn-form-footer__status" data-dirty>Alterações não salvas</span>Cancelar, Salvar</div>` |
| Envio de arquivos | `<label class="yn-dropzone"><strong>Solte a planilha aqui</strong>ou clique para escolher<input type="file"></label>` (sem `hidden` no campo: o CSS esconde e o teclado alcança) + um por arquivo: `<div class="yn-file"><i data-lucide="image"></i><div><p class="yn-file__name">frente.jpg</p><p class="yn-file__meta">1,2 MB</p></div><button class="yn-btn yn-btn--ghost yn-btn--icon" type="button" aria-label="Tirar frente.jpg"><i data-lucide="x"></i></button></div>` |
| Copiar | `<button class="yn-btn yn-btn--secondary yn-btn--icon" aria-label="Copiar rastreio" data-yn-copy="BR123456789BR"><span class="yn-swap"><i data-lucide="copy"></i><i data-lucide="check"></i></span></button>` |
| Extras com HTML próprio | O HTML e o React estão no arquivo de cada um. Dinheiro digitado (`data-yn-money`) e escolher vários (`.yn-pick`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/campos.md. Miniaturas (`.yn-gallery`), ver grande (`data-yn-view`), ouvir e gravar (`.yn-audio`), baixar de outro endereço (`data-yn-download`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/fotos-e-audio.md. Período (`.yn-period`), linha no tempo (`.yn-lines`), copiar e mandar (`.yn-copy`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/painel.md. Escolha de cor (`.yn-color`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/cor-por-pessoa.md. Ficha ao lado (`data-yn-peek`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/ficha-ao-lado.md. Cartão que cresce (`data-yn-expand`) e foto que se revela (`.yn-reveal`): https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/extras/movimento-de-vitrine.md |
| Avatar / texto de apoio / rótulo pequeno | `<span class="yn-avatar">CM</span>` · `<span class="yn-muted">...</span>` · `<p class="yn-eyebrow">Pedidos no mês</p>` (caixa normal) |
| Área que responde ao espaço | `<div class="yn-container">...</div>`: o que estiver dentro se ajusta à largura dela (painel lateral, metade da tela) |
| Só no computador / só no celular / só para o leitor de tela | `yn-only-wide` · `yn-only-narrow` (viram na largura em que o menu lateral some, 768px) · `yn-sr-only` |
| Diagnóstico | `<section id="diagnostico"></section>` + `YNDiagnostico.montar(...)` (seção 11); desenha o `.yn-audit` |
| Aviso de cookies (página pública com rastreamento) | `<div class="yn-consent" role="region" aria-label="Aviso de cookies"><p>Usamos cookies para... <a href="/cookies">Saiba mais</a></p><div class="yn-consent__actions"><button class="yn-btn yn-btn--secondary">Recusar</button><button class="yn-btn yn-btn--secondary">Configurar</button><button class="yn-btn yn-btn--secondary">Aceitar</button></div></div>` |
| Rodapé legal (página pública) | `<footer class="yn-legal"><nav class="yn-legal__links" aria-label="Informações legais"><a href="/privacidade">Política de privacidade</a><a href="/termos">Termos de uso</a></nav><p class="yn-legal__company">Razão social, CNPJ, endereço com CEP, e-mail e telefone</p></footer>`, antes do `.yn-credit` |

### Resposta na hora: o clique não trava

Vale em todo sistema, com ou sem extra. **Os quatro prazos de um clique:**

| Prazo | O que a pessoa vê |
|---|---|
| Na hora | A peça muda no aperto (escurece ou afunda 1px): botão, filtro, aba, menu, linha, conversa, sanfona. O `componentes.css` já faz |
| Até 200 ms | A tela muda: o resultado aparece ou a janela abre (limite do Google para clique bom) |
| Só depois de 300 ms | "Salvando". Terminou antes? Vai direto para "Salvo" |
| No fim | ✓ e a palavra no passado, no próprio botão: "Salvo", "Enviado", "Copiado" |

1. **A tela muda antes de o trabalho começar.** `YNMovimento.salvar(botao, tarefa)` já espera a tela pintar. Fora dele, conta pesada vai depois: `await new Promise(r => setTimeout(r))` e só então calcule.
2. **Peça que você criou também reage no aperto:** `:active` com `var(--color-pressed)`, e a regra do mouse em cima leva `:not(:active)`.
3. **Menu abre no aperto; ação, no soltar.** O `.yn-menu` já é assim (e apertar, arrastar e soltar no item também vale). Botão que grava fica no `click`: a pessoa pode desistir arrastando para fora.
4. **Anime só `transform` e `opacity`.** Largura, altura e margem refazem a página a cada quadro; sombra e filtro redesenham a peça. Nunca duas animações na mesma propriedade do mesmo elemento.
5. **Escureceu, travou:** `showModal()` só quando a pessoa não pode mexer no resto. Precisa olhar a lista para preencher? Não é gaveta: é a página, ou a ficha ao lado se o projeto tem esse extra. Fechou? Some na hora; quem anima é a abertura.
6. **Nada gira escondido.** Tire o esqueleto e o "carregando" da página quando o dado chega; escondido com `opacity` ou fora da tela, ele continua gastando.
7. **Janela, ficha e troca de página sem `startViewTransition`, sem `<ViewTransition>` do React e sem `viewTransition` no link:** o navegador fotografa a página inteira, segura a tela (medimos de 0,05 a 0,4 s) e perde o clique dado nesse meio. O `conferir-padrao.mjs` barra.
8. **Página comprida desenha só o que está à vista:** `content-visibility: auto; contain-intrinsic-size: auto 400px` em cada bloco repetido (card, dia, coluna), a partir de umas mil peças na tela. Em linha de tabela só ajuda onde ela vira ficha (`.yn-table--list` no celular), e corta o menu que abre dentro da linha: pagine de 50 em 50.
9. **Leia tudo, depois escreva.** Medir e mudar elemento por elemento num laço refaz a conta da página a cada volta.
10. **Arrastar mexe só na peça.** Arrastou, digitou, escolheu cor: a tela inteira muda quando a mão para ou solta.
11. **Nada de espera de propósito.** Segurar a tela para a pessoa "ver" que salvou, ou fingir "digitando": siga para a próxima tela, que o `avisar` continua aparecendo nela.
12. **Confira num computador fraco:** no Chrome, Performance com CPU 4 vezes mais lenta, clique nas cinco ações mais usadas. Passou de 200 ms, conserte. `YNMovimento.vigiar()` avisa no console.

### Movimento

O movimento serve para **confirmar** que deu certo, **guiar o olho** quando a tela muda e **mostrar o que está na frente**. Fora isso, não existe. *Se eu tirar esta animação, a pessoa perde alguma informação?* Se não perde, tire.

1. **Quanto mais se usa, menos se mexe.** Dezenas de vezes por dia (menu, busca, aba, filtro, tema, salvar): sem animação, ou até 120 ms. Algumas vezes por hora (janela, aviso, passo): até 200 ms para entrar e 120 para sair. Raro (abertura do login, fim de um fluxo): até 400 ms, que é teto, não meta. Tela usada o dia inteiro (quadro de produção, fila do SAC) desliga o resto com `data-motion="off"` na área.
2. **A animação nunca segura o clique.** A tela responde primeiro.
3. **Quem pede menos movimento é atendido.** O CSS já segue o "reduzir movimento" do aparelho; `<html data-motion="off">` desliga para quem escolheu isso no sistema. Só o "carregando" continua girando.

| Token | Valor | Uso |
|---|---|---|
| `--duration-fast` | 120 ms | Cor, borda, toque do botão, ficha ao lado |
| `--duration-normal` | 200 ms | Janela, aviso, passo, foto e cartão que crescem, troca de ícone |
| `--duration-slow` | 400 ms | O teto: a abertura, o fim de um fluxo, a marca da linha que clareia, a foto que se revela e o pulso do que é raro |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | A curva padrão: sai rápido e pousa devagar |
| `--ease-move` | `cubic-bezier(0.2, 0, 0, 1)` | O que já está na tela e anda de um ponto a outro |
| `--ease-draw` | `cubic-bezier(0.5, 0.5, 0.2, 1)` | O risco que corre, só em `.yn-opening` e `.yn-done` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Passa um pouco do ponto e volta: só o pulso |

**Em todo projeto:**

| Detalhe | Como |
|---|---|
| Confirmar no próprio botão | `YNMovimento.salvar(botao, tarefa)`, ou `data-state="done"` no botão: ✓ e a palavra, sem fundo verde |
| Ícone que troca | `.yn-swap` com dois ícones; liga com `data-on`, `aria-pressed="true"` ou `data-state="done"` no botão |
| Escurecer só quando trava | Já vem em `.yn-modal`, `.yn-drawer` e `.yn-sheet` abertos com `showModal()`. Menu, dica, aviso e ficha ao lado não escurecem |
| O que se usa toda hora não anima | `.yn-menu`, `.yn-combobox` e `.yn-tabs` abrem secos: não acrescente animação neles |
| Botão grande e perto | `.yn-btn--block` logo abaixo do último campo, em formulário curto; 44px de toque |
| Poucas opções | No menu, as ações mais usadas, com ícone; o resto vai para "Mais opções" ou sai |
| A janela sai de onde a pessoa clicou | Nada a fazer: abra com `showModal()`. Ao fechar, a linha de onde ela saiu fica marcada |
| Voltou, está no mesmo lugar | `data-yn-back` no link de volta da ficha |
| Cadê o que eu criei? | `YNMovimento.mostrar("pedido-4821")` depois de criar ou mover; o que chega sozinho, com `{ rolar: false }` |
| Um passo empurra o outro | `.yn-flow`, só em telas com ordem |
| O fim fica na tela | `.yn-done` no lugar do formulário |
| A abertura | `<div class="yn-login yn-opening">`, e o primeiro `.yn-block` de uma proposta ([exemplo](https://github.com/Yanunesxz/SystemDesing/blob/main/ui/exemplos/proposta.html)). Uma vez só; em tela de trabalho não faz nada |

**Extra, só com o sinal da seção 0:** ficha ao lado da lista (`data-yn-peek`), cartão que cresce (`data-yn-expand`), foto que se revela (`.yn-reveal`), foto que cresce da miniatura (no extra de fotos), resposta de IA aos pedaços (`.yn-stream`), som (`ui/som.js`) e pulso no que é raro (`{ pulso: true }`: venda ganha, mês fechado).

**Nunca, nem se pedirem "mais animado":** bloco que sobe ao aparecer na tela, cartão que se mexe com o mouse em cima (é o que mais parece feito por IA), lista elástica (o aparelho já faz), desfoque na troca de ícone, anel ou fundo verde no "Salvo", botão em pílula, rastro (motion blur), parallax, brilho em volta ou correndo na letra, granulado, imagem que pica. O motivo de cada um: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/02-visual.md

**O `movimento.js` liga sozinho** (também em conteúdo criado depois): setas e Esc nos `.yn-menu`, clique que não passa em botão com `aria-busy` ou `aria-disabled`, segundo clique que não pega o que apareceu no lugar do primeiro (a linha de baixo, a janela que abriu, o passo seguinte), janela que sai do clique, conversa que não puxa quem está lendo (`data-yn-follow`), atalho escrito em `aria-keyshortcuts` (menos enquanto se digita; `<html data-shortcuts="off">` desliga), marcar várias linhas (`data-yn-select`), linha que abre a ficha, abas (`data-yn-tabs`), janela que pergunta antes de descartar (`data-yn-guard`), escolhas de Aparência (`data-yn-pref`), número selecionado ao entrar em `.yn-qty` e `.yn-grade`, foco que volta ao fechar a gaveta. **O resto é chamada:**

| Função (`YNMovimento.`) | Para quê |
|---|---|
| `salvar(botao, tarefa, { salvando, salvo, falhou, direto, pulso })` | O botão fica apertado e travado contra clique duplo na hora; passou de 300 ms, diz "Salvando"; terminou, ✓ e "Salvo". Outro verbo: `{ salvando: "Enviando", salvo: "Enviado" }`. A tarefa recebe `diz("Enviando 3 de 12")`, para contar o andamento no botão. `direto: true` quando ela copia, abre outra aba ou escolhe arquivo (o navegador exige o próprio clique). Deu erro: o botão volta, o motivo sai num aviso e o erro segue para quem chamou; `falhou: false` cala o aviso quando a tela já mostra o erro no campo. Resposta do Supabase com `error` e do `fetch` com `ok: false` contam como erro, sem `throw` (em `perguntar` e `naHora` também). O motivo sai em português: a mensagem que você escreveu no `raise exception` (com inicial maiúscula), sem permissão, registro repetido ou a frase com o código |
| `await perguntar({ titulo, texto, acao, perigo, motivos, executar, fazendo, feito, cancelar })` | No lugar do `confirm()`. Foco no botão de voltar quando é perigoso; a janela só fecha quando `executar` termina e mostra o erro do servidor se falhar. `fazendo` é o texto durante ("Excluindo"), `feito` é o aviso do fim ("Pedido 4821 excluído."). Se a ação já é cancelar, o outro botão vira "Voltar" |
| `avisar(texto, { desfazer })` ou `{ acao, executar }` | Aviso rápido. Com Desfazer fica 10 s, `Ctrl+Z` também desfaz e, se a volta falhar, diz e oferece "Tentar de novo". `{ acao: "Ver", executar: () => abrir(4822) }` leva ao que acabou de chegar ou de ser criado |
| `await mostrar(id, { rolar, espera })` | Depois de criar, mover ou receber: traz a linha (o `id` do `<tr>` ou do cartão) para a vista e marca por 1,6 s. Ela pode nascer depois (espera até 3 s). Avise que criou na hora, sem esperar: a resposta é promessa e pode levar 3 s. `false` é linha que não apareceu, quase sempre por causa do filtro: diga num segundo aviso. A lista já está de volta? `{ espera: 300 }`. O que chega sozinho: `{ rolar: false }` |
| `voltarPara("/pedidos")` | O endereço da lista com o filtro de antes, para o `<Link>` do React. Login sem `.yn-login`: no Sair, `sessionStorage.removeItem("yn-lugar")`, senão a próxima pessoa herda o filtro |
| `crescer(miniatura, foto)`, `encolher(foto, miniatura)` | A mesma foto, da pequena à grande e de volta, em visor seu. O do extra de fotos já faz |
| `sugerir(campo, { procurar, escolher, vazio })` | Busca com lista (`.yn-combobox`): espera a pessoa parar de digitar, ignora resposta atrasada, marca o trecho achado e diz quantos achou. Devolve a função que desliga |
| `anunciar(texto)` | Fala com o leitor de tela sem mexer na tela: "12 pedidos encontrados" |
| `confirmar(botao, "Salvo")`, `pulsar(elemento)`, `trocar(elemento, true)` | Só a confirmação; pulso (extra: só no que acontece no máximo uma vez por dia); liga um `.yn-swap` |
| `expandir(card, dialog)`, `recolher(dialog)` | O mesmo de `data-yn-expand` e `data-yn-collapse`, pelo código |
| `preferir(nome, valor)` | Tema, cor, vidro ou densidade pelo código; `""` volta ao padrão |
| `naHora({ aplicar, enviar, desfazer })` | Mostra o resultado na tela, envia e desfaz se o servidor recusar |
| `vigiar()` | Avisa no console a interação que levou mais de 200 ms para mudar a tela |

```js
// Volta atrás? Faz e oferece Desfazer
await api.arquivar(ids);
YNMovimento.avisar(ids.length + " pedidos arquivados.", { desfazer: () => api.desarquivar(ids) });

// Resultado na tela antes de o servidor confirmar
YNMovimento.naHora({
  aplicar: () => { total.textContent = ++itens; },
  enviar: () => api.adicionarAoCarrinho(produto),
  desfazer: () => { total.textContent = --itens; }   // o aviso sai sozinho; falhou: "..." troca o texto
});
```

- **Em React**, o que é estado fica no estado: `data-state={salvo ? "done" : undefined}`, `aria-pressed`, `data-on`. Os atributos `data-yn-*` e as classes funcionam sem mais nada, menos `data-yn-tabs`; `perguntar` e `avisar` podem ser chamadas de qualquer lugar. `salvar` troca o texto do botão por fora do React, então só serve em botão de rótulo fixo: `onClick={ev => { YNMovimento.salvar(ev.currentTarget, () => api.salvar(dados)).catch(() => {}); }}`. Rótulo com número ou que muda (`Separar {n} pedidos`) sai errado: ali, `aria-busy` e `data-state` vêm do estado. `stopPropagation()` num `onClick` do React desliga os `data-yn-*` que estão dentro, porque o script escuta no documento: tire-o ao migrar.
- **Proibido:** animação que se repete sozinha para chamar atenção, animar a entrada de cada linha de tabela, transição de página inteira, gesto escondido (segurar, deslizar) e `naHora` no que não dá para desfazer (pagamento, nota, mensagem enviada: o botão trava e espera o servidor).

Cada detalhe funcionando, com o código e quem faz assim: https://systemdesing.vercel.app/#movimento

### React + Tailwind 4 (Lovable, v0, Bolt, Claude Code)

1. Coloque os links do `<head>` (acima) no `index.html`, com o `integrity` (o `movimento.js` inclusive), e use as classes `yn-*` em `className` quando servirem. O `tema.js` vai para `public/tema.js` (num componente ele pisca). O `sistema.js` não entra: a gaveta e o menu recolhido viram estado. Evento é `onClick`, nunca `onclick=""` no HTML. O Lucide vem do pacote `lucide-react`, não do CDN.
2. No CSS principal (ex.: `src/index.css`), logo depois de `@import "tailwindcss";`, cole **exatamente** este bloco. Ele apaga a paleta do Tailwind (`bg-blue-500` e afins deixam de existir) e cria as cores do padrão. Somem também, **sem erro no build**: `shadow` sem sufixo, `shadow-xs`, `shadow-lg` a `shadow-2xl`, `drop-shadow-*`, `blur-*` e `backdrop-blur-*` com nome, todo `tracking-*` menos `tracking-tight`, e `text-6xl` para cima.

```css
@theme inline {
  --color-*: initial;

  --color-page: var(--color-bg);
  --color-panel: var(--color-surface);
  --color-raised: var(--color-surface-raised);
  --color-overlay: var(--color-surface-overlay);
  --color-backdrop: var(--color-scrim);
  --color-veil: var(--color-hover);
  --color-veil-selected: var(--color-selected);
  --color-veil-pressed: var(--color-pressed);
  --color-line: var(--color-border);
  --color-line-strong: var(--color-border-strong);
  --color-line-field: var(--color-border-field);
  --color-ink: var(--color-text);
  --color-muted: var(--color-text-muted);
  --color-disabled: var(--color-text-disabled);
  --color-decor: var(--color-silver);

  --color-primary: var(--color-brand);
  --color-primary-hover: var(--color-brand-hover);
  --color-primary-pressed: var(--color-brand-pressed);
  --color-primary-subtle: var(--color-brand-subtle);
  --color-on-primary: var(--color-brand-contrast);

  --color-tone-success: var(--color-success);
  --color-tone-info: var(--color-info);
  --color-tone-warning: var(--color-warning);
  --color-tone-danger: var(--color-danger);
  --color-mark-success: var(--color-success-mark);
  --color-mark-info: var(--color-info-mark);
  --color-mark-warning: var(--color-warning-mark);
  --color-mark-danger: var(--color-danger-mark);

  --color-chart: var(--chart-base);
  --color-chart-previous: var(--chart-previous);
  --color-chart-open: var(--chart-open);
  --color-chart-track: var(--chart-track);
  --color-chart-highlight: var(--chart-highlight);

  --color-ring: var(--color-focus);

  --font-*: initial;
  --font-sans: "Manrope", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;

  --radius-*: initial;
  --radius: 4px;
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-float: 12px;
  --radius-full: 999px;

  --shadow-*: initial;
  --shadow-sm: var(--shadow-sm);
  --shadow-md: var(--shadow-md);
  --drop-shadow-*: initial;
  --blur-*: initial;

  --tracking-*: initial;
  --tracking-tight: var(--tracking-tight);
  --text-6xl: initial;
  --text-7xl: initial;
  --text-8xl: initial;
  --text-9xl: initial;

  --ease-*: initial;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-move: cubic-bezier(0.2, 0, 0, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --default-transition-duration: 120ms;
  --default-transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
}
```

3. Use só estas classes de cor: `bg-page` (fundo), `bg-panel` (menu), `bg-raised` (card), `bg-overlay` (menu aberto, janela), `hover:bg-veil`, `bg-veil-selected` e `active:bg-veil-pressed` (estados), `border-line` (divisão), `border-line-strong` (botão), `border-line-field` (campo), `text-ink`, `text-muted`, `text-disabled`, `text-decor`, `bg-primary` + `text-on-primary` + `hover:bg-primary-hover` (botão principal), `text-tone-success|info|warning|danger` (texto de status), `bg-mark-*` (sinal e barra), `bg-tone-*/10` (fundo de aviso), `fill-chart*` (gráfico), `outline-ring` (foco). Raios: `rounded-sm|md|lg|full` (e `rounded-float` só na barra que flutua). Movimento: `transition` (já dura 120 ms na curva do padrão), `duration-120|200|400`, `ease-out`, `ease-move` e `ease-spring`.
4. O espaçamento do Tailwind já é de 4 em 4px: use a escala normal (`p-4`, `gap-6`).
5. **Proibido:** cor crua (`#2563eb`, `bg-blue-600`), `dark:`, `rounded-xl`/`2xl`, `shadow-lg` ou maior, `uppercase tracking-wide` em rótulo, `italic`, `hover:-translate-y-1`, `text-[11px]`, `backdrop-blur-*`, `duration-500` ou maior, `animate-bounce`, `animate-ping` e `animate-pulse`, remapear a paleta para fazer o tema escuro. O tema escuro e a cor do cliente já vêm dos tokens.
6. A casca é a mesma da seção "Estrutura de um sistema": `<div className="yn-shell" data-nav={navAberta ? "open" : undefined} data-sidebar={recolhido ? "collapsed" : undefined}>`. O botão de tema é `<button type="button" className="yn-btn yn-btn--ghost yn-btn--icon" data-yn-pref="tema" value="alternar" aria-label="Alternar tema claro e escuro"><Moon className="yn-only-light" /><Sun className="yn-only-dark" /></button>`, sem estado nem função. Ícones: `lucide-react` com `strokeWidth={1.75}`.
7. **Dinheiro em dois pesos** num componente só, usado dentro de `.yn-kpi__value`:
   ```tsx
   // "R$ 62.940,00" ou "R$ 82,4 mil", já formatado pela função de dinheiro do sistema
   export function DoisPesos({ texto }: { texto: string }) {
     const p = /^(\D*)([\d.]+(?:,\d(?!\d))?)(.*)$/.exec(texto);
     return p ? <>{p[1] && <small>{p[1]}</small>}{p[2]}{p[3] && <small>{p[3]}</small>}</> : <>{texto}</>;
   }
   ```
8. **Escolha um jeito só de carregar o CSS.** Com os `<link>` do item 1, a classe do padrão ganha da utilidade do Tailwind: `hidden` num `.yn-btn` não esconde (o atributo `hidden` esconde). Quer misturar as duas? Tire os dois `<link>` de CSS, copie os arquivos para `src/padrao/` e ponha, logo depois de `@import "tailwindcss";`: `@import "./padrao/tokens.css"; @import "./padrao/componentes.css" layer(components);`.
9. **Os tipos.** Crie `src/padrao.d.ts` com o que o TypeScript não conhece (está pronto em https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/templates/padrao.d.ts). Sem ele, `YNMovimento`, `style={{ "--value": 86 }}` e `popovertarget` não compilam no `strict`.

**shadcn/ui:** se o projeto já usa, aponte as variáveis dele para os tokens: `--background: var(--color-bg)`, `--foreground: var(--color-text)`, `--card: var(--color-surface-raised)`, `--muted: var(--color-surface)`, `--muted-foreground: var(--color-text-muted)`, `--border: var(--color-border)`, `--input: var(--color-border-field)`, `--popover: var(--color-surface-overlay)`, `--accent: var(--color-hover)`, `--accent-foreground: var(--color-text)`, `--primary: var(--color-brand)`, `--primary-foreground: var(--color-brand-contrast)`, `--destructive: var(--color-danger)`, `--ring: var(--color-focus)`, `--radius: 0.375rem`.

---

## 6. App (celular) ou outra tecnologia

Use as tabelas da seção 3 e estas medidas:

| Elemento | Especificação |
|---|---|
| Botão | 36px de altura no computador, 44px no dedo; 16px de padding lateral (12px do lado do ícone), borda arredondada 6px, texto 14px Medium. Um cheio por tela; o resto com contorno ou sem fundo |
| Acabamento do botão | Cheio: contorno de 1px mais escuro que ele, linha de luz de 0,5px no alto (branco 42%), sombra `0 1px 2px` preta a 22%; o preto é `#1F1F1F` e o branco, `#F0F0F0`. De contorno: borda preta a 20% (branca a 17% no escuro) e sombra `0 1px 2px` a 8%. Apertado: sem luz, sombra de 2px por dentro e 1px para baixo. Desligado: chapado |
| Campo | 36px de altura (44px no dedo, com letra de 16px), 12px de padding lateral, borda 1px `#8A8A8A`/`#747474`, arredondada 6px, texto 14px Regular |
| Bloco de leitura | Risco de 2px em tinta em cima, sem caixa; 16px até o título |
| Card | Borda 1px, arredondada 8px, padding 16px. Só o que é um objeto; nunca um dentro do outro |
| Tabela | Linha de 40px (48px no dedo), 12px dos lados; cabeçalho 12px Medium, cinza, caixa normal, sem fundo; valor à direita |
| Lista no celular | Duas linhas de texto por item, 64 a 70px: nome e valor em cima, apoio e status embaixo |
| Status | Sinal de 9px com forma (○ ◐ ● ✓ ×) e a palavra em 14px, na cor do texto. Sem fundo, sem pílula |
| Indicadores | Uma faixa que abre com o risco de 2px, com risco fino entre os números: 30px no que manda, 24px nos outros; número em Bold, "R$" e centavos em Regular. Ícone de 20px num quadrado de 40px, à esquerda do nome e do número (36px na lista do celular; em coluna apertada, como quatro números num notebook, 28px com ícone de 16px, na linha do nome), canto de 8px, fundo com 12% e fio com 20% da cor da situação; sem situação, da tinta |
| Menu lateral | 240px de largura (64px recolhido, só ícones), fundo secundário; página atual numa placa branca (no escuro, um cinza mais claro) com fio e sombra curta, peso 600. No celular: gaveta que desliza da esquerda (até 300px) ou abas embaixo |
| Barra do topo | 56px, uma linha: título 18px SemiBold e ações |
| Abas embaixo | Barra de 64px de ponta a ponta, encostada no pé (no iPhone, mais a folga do traço do sistema), com risco de 1px em cima; 3 a 5 destinos, ícone de 20px e nome de 12px; o atual com fundo próprio, ícone na cor principal e nome em tinta |
| Vidro (extra, seção 0) | Só no que flutua (abas, ações presas no pé, menu aberto, botão em cima de foto), com a barra solta a 8px das bordas e canto de 12px. Texto em tinta. Fundo do card a 82% na barra e 93% no menu (97% no escuro), com desfoque de 20px; sem desfoque, fundo cheio |
| Área de toque | 44px em tudo que se aperta |
| Aparência | Claro e escuro obrigatórios: começa igual ao aparelho, com a escolha em Configurações, guardada. **No aplicativo nativo de iPhone, siga o tema do aparelho e não crie botão de tema** (pedido da Apple); em sistema web, inclusive instalado na tela inicial, o botão continua. Cor por pessoa, vidro e altura das linhas só se o extra foi ligado (seção 0) |
| Foco do teclado | Contorno de 2px na cor do texto, afastado 2px |
| Clique e movimento | A peça reage no aperto, a tela muda em até 200 ms, "Salvando" só depois de 300 ms, ✓ e "Salvo" no próprio botão. Animação de 120 ms (cor, toque) e 200 ms (janela, aviso); 400 ms é o teto. Curva que sai rápido e pousa devagar (`0.22, 1, 0.36, 1`). Menu, busca e abas abrem sem animação. A janela cresce de 96% a 100% a partir do ponto do toque e, ao fechar, some na hora (só o escuro clareia, em 120 ms); um passo empurra o outro na direção certa; voltar da ficha cai na mesma linha, marcada. Seguir o "reduzir movimento" do aparelho |

---

## 7. Regras de interface

1. **Um botão principal por tela e um por janela aberta**, e ele é o único bloco cheio. Tela só de ler não precisa de nenhum. O resto é secundário ou discreto; menu, filtro e página atual nunca usam a cor cheia.
2. **Mobile primeiro.** Funciona em 375px de largura, sem rolagem lateral (seção 5, Responsivo).
3. **Contraste mínimo de 4,5:1** em todo texto e de 3:1 em contorno de campo, sinal de status e foco.
4. **Bordas pouco arredondadas** (4, 6 e 8px; 12px só na barra que flutua). Nada de bolha.
5. **Sem degradê, brilho, sombra pesada, emoji como ícone** ou ilustração genérica. A luz do acabamento (seção 3) é neutra, já vem na peça e é a única exceção. Vidro só no projeto que pede, e só no que flutua (seções 0 e 5).
6. **Tema claro e escuro em todo sistema, sem exceção.** Começa igual ao aparelho, tem botão para trocar e a escolha fica guardada. Cor escolhida pela pessoa é extra (seção 0).
7. **Estado vazio explica o próximo passo:** "Nenhum pedido ainda. Lance o primeiro em Novo pedido."
8. **Falha ≠ vazio ≠ sem dado:** erro ao carregar mostra "Não deu para carregar" + "Tentar de novo"; lista vazia mostra o próximo passo; métrica sem base mostra "Sem dados" (nunca 0 ou NaN).
9. **Texto mínimo de 12px**, um `h1` por tela, botão só com ícone com `aria-label`, foco sempre visível, sem itálico.
10. **Área de toque de 44px** no celular (botão, campo, item de lista).
11. **Modal:** Esc fecha; clicar fora só fecha modal de leitura; pergunta antes de descartar o que foi digitado (`data-yn-guard`); trava os botões enquanto grava; foco no primeiro campo.
12. **Formulário longo:** seções, botões de ação fixos no rodapé, aviso ao sair sem salvar.
13. **Estado na URL:** aba, filtro e página atuais ficam no endereço, para o link funcionar quando compartilhado.
14. **Faixa no topo** para: modo demonstração, sem internet, versão nova disponível.
15. **Tela de trabalho usa a largura toda do monitor.** Formulário e texto usam `.yn-content--narrow`.
16. **Aba Diagnóstico em todo sistema** (seção 11), com só as regras que valem para o perfil dele.
17. **Movimento com motivo:** a peça reage no aperto, a tela muda em até 200 ms, o que se usa toda hora (menu, busca, abas) abre sem animação e nada pisca sozinho (seção 5, Movimento).
18. **Volta atrás, faz e oferece Desfazer; não volta, pergunta** com o nome do item e o verbo no botão ("Excluir pedido"). Nunca `confirm()`, `alert()` ou `prompt()` do navegador, nunca "Sim" e "OK".
19. **Menu de linha:** a ação à vista é a própria linha, que abre a ficha; as outras ficam no "…", com excluir por último, depois do risco. Exportar ou apagar em massa, só gestor e registrado.

### Não parecer gerado

O que denuncia tela feita por IA não é uma cor errada: é a falta de decisão. Antes de entregar, confira:

1. Um bloco cheio por tela: o botão principal. A tela abre com "O que fazer agora" (`.yn-next--lead`)? O cheio é o dele, e o de criar, na barra do topo, fica com contorno.
2. Indicadores numa faixa (`.yn-kpis`) com um número que manda e o ícone na cor da situação. Nunca quatro cartões iguais, nem doze números sem título.
3. Status com sinal e palavra (`.yn-badge`), nunca pílula colorida. Na lista, no máximo uma cor por linha, e só no que atrasou, vence hoje ou deu errado: "Para separar", no prazo, é cinza.
4. Nenhum rótulo em MAIÚSCULA espaçada, nenhuma linha pequena em cima do título.
5. Caixa só para lista, janela e item repetido, até 6 à vista. Nunca caixa dentro de caixa: bloco de leitura abre com risco (`.yn-block`), grupo se separa com espaço.
6. Ícone solto, na altura do texto. Quadradinho colorido só no número (`.yn-kpi__icon`), com a cor da situação.
7. Nenhuma faixa colorida num lado só. Sem "A · B · C", sem travessão (—) nem seta (→) no texto, sem "01", sem emoji, sem letra de máquina fora de código.
8. Texto que explica a tela sai. Nada de "Bem-vindo", "em tempo real", "insights", "clique aqui" ou "Gerencie seus...". Botão diz verbo e objeto ("Salvar pedido"); o aviso repete o verbo ("Pedido salvo.").
9. Nada anima ao abrir. O mouse em cima acende a peça, nunca muda o lugar nem o tamanho dela. Botão chapado, sem o acabamento da seção 3, é o que vem pronto nos modelos de IA.
10. Texto da mesma linha na mesma base; nada pula ao salvar, marcar ou carregar.
11. Vazio, filtro sem resultado, sem permissão, erro e carregando são telas diferentes.
12. Tinta no que se lê: no máximo 60% do texto em cinza.
13. Nenhum título colado no que vem embaixo: 12px dentro do bloco, 24px entre blocos.
14. A lista abre no trabalho de hoje, o que vence primeiro em cima. Número que tem lista por trás é link para ela já filtrada (`?status=`), com a mesma contagem, mesmo sendo dinheiro.
15. Um aviso por vez, na hora da decisão, com o botão que resolve. Mais de um? Fica o mais grave e um link "Mais 2 avisos". O que deu certo e já se vê na tela não precisa de aviso.
16. Teste com nome de 60 letras, R$ 1.284.930,20, 0 e 300 itens e sem internet.

A regra 19 da aba Diagnóstico conta 16 sinais sozinha: até 1 passa, 4 ou mais reprova. Os 19 sinais, as medidas e o que fazer no lugar: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/10-acabamento.md

### Leis de UX

Cada lei vira uma regra que dá para conferir na tela. Explicação e exemplo de cada uma: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/08-leis-de-ux.md

| Lei | O que o sistema faz |
|---|---|
| 1. Hick (mais opções, decisão mais lenta) | Um botão principal por tela; menu com até 8 itens por grupo, com as ações mais usadas e o resto em "Mais opções"; mais de 5 filtros vão para trás de "Filtros"; escolha entre muitos itens vira `.yn-combobox` |
| 2. Fitts, tamanho | 44px de toque; o rótulo também é clicável; a ação principal é o maior botão (`.yn-btn--block` em formulário curto) |
| 3. Jakob (funcionar como os outros sites) | Logo leva ao início, busca no topo, carrinho no canto, menu à esquerda no computador; checkout na ordem do Mercado Livre e da Shopee; nenhum gesto escondido |
| 4. Proximidade | Rótulo colado no campo; grupos separados por 24px ou mais; ações de um item dentro do item |
| 5. Miller (7 itens na memória) | Máscaras (CPF, telefone, R$), formulário em seções, número formatado; contexto (cliente, pedido) sempre à vista |
| 6. Doherty (resposta rápida mantém o ritmo) | A peça reage no aperto; a tela muda em até 200 ms; resultado antes da confirmação quando dá para desfazer (`YNMovimento.naHora`); "Salvando" só depois de 300 ms; esqueleto; lista paginada no banco; tela principal em até 2 s no 4G |
| 7. Von Restorff (o diferente é lembrado) | Só uma coisa se destaca por tela: um botão cheio e um número que manda; nada piscando; janela aberta escurece o resto |
| 8. Fitts, distância | Ações em sequência juntas; a ação principal logo abaixo do último campo e, no celular, no alcance do polegar (rodapé fixo, abas, botão flutuante); Excluir longe da ação principal |
| 9. Posição serial | O mais usado primeiro no menu e o segundo mais importante por último; o que pede ação no topo da lista |
| 10. Pico-fim | Sucesso caprichado: o botão confirma ali mesmo (`data-state="done"`: ✓ e "Salvo"), com mensagem clara e o próximo passo; o fim de um fluxo comprido fica na tela (`.yn-done`), nunca é tela vazia, erro genérico nem só um aviso que some |
| 11. Zeigarnik (o incompleto gruda) | Rascunho salvo, "Alterações não salvas", progresso ("3 de 5"), carrinho lembrado, pendências com contador |
| 12. Navalha de Occam | Campo, tela ou etapa sem motivo sai |
| 13. Tesler (a complexidade muda de lado) | O sistema faz o trabalho chato: CEP preenche, frete e total calculados, valor padrão, importar em vez de digitar |
| 14. Postel (aceite qualquer formato) | CPF com ou sem ponto, CNPJ com letra minúscula, telefone com ou sem 55, valor com vírgula ou ponto; grava padronizado; o erro mostra o formato certo e não apaga o que foi digitado |
| 15. Murphy (vai dar errado) | Fila sem internet, botão que trava enquanto grava, "A cadastrar", faixa de integração parada, confirmação com o nome do item e "Desfazer" |
| 16. Semelhança | Mesma ação, mesmo visual (`yn-*`), em todo o sistema |
| 17. Conectividade uniforme | O que é do mesmo assunto fica no mesmo bloco (`.yn-block`) ou ligado por linha (`.yn-steps`, `.yn-timeline`). Caixa (`.yn-card`) só se for um objeto |
| 18. Parkinson (a tarefa ocupa todo o tempo) | Prazo visível e verdadeiro (`.yn-deadline`); nada de urgência falsa |
| 19. Carga cognitiva | Um assunto por tela, texto curto com verbo, palavras do negócio, valor padrão, avançado escondido |
| 20. Gradiente de meta | Mostrar quanto falta: `.yn-meter`, etapas, "Faltam R$ 40,00 para o frete grátis" |

**Antes de mandar uma tela para aprovação, responda:**
1. Qual é a uma ação principal, e ela é o botão mais forte, no alcance do dedo?
2. Funciona como os sites que a pessoa já usa?
3. Dá para entender os grupos sem ler tudo?
4. Tem algo que dá para tirar?
5. O sistema fez o trabalho chato e aceitou o que a pessoa digitou?
6. Como fica quando demora, quando dá errado e quando dá certo?
7. A pessoa sabe o que falta e até quando?
8. O mais importante está no começo do menu e no topo da lista?

---

## 8. Textos e comunicação

- Português do Brasil, tratando por "você". Frase curta, **verbo no começo** ("Salvar pedido", "Ver clientes").
- Fale da **operação** do usuário, não da tecnologia.
- Sem jargão nem exagero ("solução inovadora", "revolucionário").

| Situação | Errado | Certo |
|---|---|---|
| Sucesso | "Operação realizada com sucesso!" | "Pedido salvo." |
| Erro | "Erro inesperado." | "Não deu para salvar: o CNPJ está incompleto." |
| Vazio | "Nenhum registro encontrado." | "Nenhum cliente ainda. Cadastre o primeiro em Novo cliente." |
| Confirmação | "Tem certeza?" | "Excluir o pedido 4821? Isso não pode ser desfeito." |

### Avisos e notificações do sistema

| Situação | Onde avisa |
|---|---|
| Resultado do que a pessoa acabou de fazer | No próprio botão (✓ e "Salvo"); `.yn-toast` quando o resultado não aparece na tela ou dá para desfazer; erro no próprio campo (`.yn-error`) ou em `.yn-alert` |
| Algo que vale para a tela inteira | `.yn-banner` no topo |
| Algo que pede ação depois | Contador no menu (`.yn-count`) e lista de pendências |
| Algo urgente para quem está fora do sistema | E-mail ou WhatsApp, com link direto para a ação |

- **Só avisa o que pede ação ou o que a pessoa espera.** O resto vai para o histórico.
- **Do mais leve ao mais forte:** primeiro na tela, depois e-mail. WhatsApp só para o urgente ou para o que a pessoa pediu.
- **Comprador:** o aviso do pedido (confirmação, nota, envio) vai sempre. Promoção só com `marketing_opt_in`.
- **Horário comercial** (fuso de São Paulo) para o que não é urgente. Muitos avisos viram um resumo por dia.
- **Todo aviso** diz o que aconteceu, o que fazer e traz o link para fazer.
- **Nada sensível no texto do aviso** (CPF, endereço, saúde, senha): ele aparece na tela bloqueada.
- **Cada pessoa escolhe** o que recebe e por qual canal, em Configurações → Avisos.
- **WhatsApp oficial:** modelo aprovado e janela de atendimento. Confira as regras atuais na documentação oficial da Meta.
- **Quando algo para:**
  - faixa no topo dizendo o que parou, o que continua funcionando e o que fazer;
  - o sistema segura o trabalho na fila;
  - quando volta, aparece "Tudo funcionando de novo desde [hora]".

### Comunicação com o cliente durante o projeto

- **Canal:**
  - recado rápido no WhatsApp do projeto;
  - decisão, escopo, aprovação e entrega por escrito e guardados;
  - assunto delicado por ligação ou áudio, e depois por escrito.
- **Resumo toda semana**, no mesmo dia. Mostre a prévia em vez de descrever.
- **Prazo:** com folga, dizendo o que depende de quem. Má notícia primeiro e cedo.
- **Pedido fora do combinado:** reconheça e dê opções, sem aceitar calado.
- **Nunca** senha nem dado sensível por WhatsApp ou e-mail. Nada de jargão técnico.

Modelos (troque o que está entre colchetes; preço e valor ficam fora):

1. **Entendimento (fase 1):** "Oi, [nome]! Resumo do que entendi, para você confirmar. Problema: [uma frase]. Quem usa: [papéis]. Vamos medir: [número, hoje e meta]. A primeira versão faz: [tarefas]. Fica para depois: [lista]. Extras: [o que entra e por quê; o que deixei de fora, ou "nenhum"]. Está certo? Se estiver, responde "ok" que eu sigo para as telas."
2. **Prévia para testar:** "[nome], a prévia de [tela] está pronta: [link]. Abre no celular e tenta [tarefa]. Os dados são de exemplo. Me conta onde travou. Preciso do retorno até [dia] para manter o prazo."
3. **Resumo da semana:** "Feito: [itens]. Próxima semana: [itens]. Preciso de você: [decisão ou acesso] até [dia]. Entrega: [mantida / nova data e por quê]."
4. **Pedido fora do combinado:** "[pedido] não estava no combinado da primeira versão. Dá para fazer depois da entrega, ou agora tirando [item] ou passando a entrega para [data]. Qual você prefere?"
5. **Entrega:** "O [sistema] está no ar: [link]. Seu acesso de administrador chegou por e-mail; troque a senha no primeiro acesso. Treinamento: [vídeo] e [guia]. Suporte: [canal e horário]. Me confirma que recebeu tudo?"
6. **Resultado:** "[2 ou 4] semanas de [sistema]: [número] antes [x], agora [y]. Ajustes pedidos: [lista]. Sigo com [próximo] se você concordar."
7. **Problema no sistema:** "Aviso: [o que parou] desde [hora]. O que já fizemos: [ação]. Enquanto isso: [o que fazer]. Próxima atualização até [hora]." Depois, por escrito: o que aconteceu, por quê e o que mudou para não repetir.

Detalhes: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/09-comunicacao.md

---

## 9. Dados

| Dado | Como guardar | Como mostrar |
|---|---|---|
| Dinheiro | Inteiro em **centavos** (`bigint`), campo `*_cents` (`12990`). Alguém digita o valor na tela? `data-yn-money` (seção 5) lê "50 mil" e "1.250,50"; a conta feita à mão erra "1250.50" | `R$ 129,90` |
| Data e hora | `timestamptz`, campo `*_at` | `01/10/2026 14:30`, sempre com `timeZone: "America/Sao_Paulo"` explícito |
| Só data | `date` `AAAA-MM-DD`, campo `*_on`; ler como data **local** | `01/10/2026` |
| Código humano | `PREFIXO-0001` gerado por sequência no banco (`ORD-1205`) | Igual |
| Telefone | Só dígitos com 55 + DDD (`5511987654321`) | `(11) 98765-4321` |
| CPF / CEP | Texto, só dígitos | Com máscara |
| CNPJ | Texto, 14 posições com **letras e números** (`12ABC34501DE35`) | `12.ABC.345/01DE-35` |
| Sim/Não | `true` / `false`, campo `is_*` ou `has_*` | "Sim" / "Não" |
| ID de outro sistema | Texto em `external_id` + origem em `source` | — |

- Código (variáveis, funções, tabelas, campos) em **inglês**, `snake_case`. Tudo que o usuário lê, em **português**.
- Toda tabela do banco tem `id` (uuid), `created_at` e `updated_at` (por gatilho). Responsável é chave estrangeira (`owner_id`), nunca nome em texto.
- Status são uma lista fechada em inglês (`awaiting_payment`, `paid`...), com rótulo em português na tela e a cor da seção 3. A conta usa o **código**, nunca o rótulo.
- **Fato não é status:** faturado, entregue, pago são carimbos (`invoiced_at`, `delivered_at`). Recusado ≠ cancelado. Encerrar com desfecho negativo exige **motivo de lista fechada**.
- **Preço, desconto e total sempre recalculados no servidor.** Nunca conta com ponto flutuante no TypeScript: calcule em centavos.
- **Trava otimista:** gravar com o `updated_at` lido; se mudou, avisar "Outra pessoa alterou este registro".
- **Histórico:** mudança de status por gatilho, edição com antes/depois, cópia em `jsonb` antes de excluir.
- **Nunca inventar dado:** o que falta aparece como "A cadastrar".
- O Supabase devolve no máximo **1.000 linhas** sem avisar: pagine, e filtre no banco, nunca baixando tudo para o navegador.
- **O Supabase não dá erro quando recusa:** a promessa termina bem e o motivo vem em `error`. Se a RLS esconde a linha ou outra pessoa já mudou, nem `error` vem: mudam 0 linhas. Gravação de uma linha termina com `.select("id").single()`, que acusa. Confira antes de dizer "Salvo": `const { error } = await supabase.from("orders").update(dados).eq("id", id).select("id").single(); if (error) throw error;`. Sem isso, a pessoa vê "Pedido salvo" e o pedido não foi. **Várias de uma vez** (`Promise.all`, `.in("id", ids)`): confira cada resposta e se voltaram todas as linhas; 9 de 10 não é "Salvo".
- Horário útil e prazos calculados num módulo só, com fuso de São Paulo explícito.
- **CNPJ tem letra desde 31/07/2026.** As 12 primeiras posições aceitam `0-9` e `A-Z`; as 2 últimas são números. Limpe com `.toUpperCase().replace(/[^A-Z0-9]/g, "")`, nunca com `\D`. O dígito é o módulo 11 de sempre, com o valor da letra = código ASCII − 48. Os antigos continuam valendo. Função pronta e testada: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/03-dados.md

---

## 10. Segurança, integrações e projeto

**Segurança**

- **RLS obrigatória em toda tabela, por papel e por dono.** A tela esconder o botão não é segurança: qualquer pessoa logada chama a API direto. Proibido "logado = acesso a tudo".
- Ninguém altera o **próprio** papel ou permissões (coluna protegida). Chave `service_role` só no servidor, nunca com prefixo `VITE_`.
- Funções no servidor conferem a sessão **e** o papel no banco antes de agir.
- **Nunca guardar senha no navegador**, nem em hash. Senha provisória mostrada uma vez, troca no primeiro acesso.
- Arquivos em bucket **privado**, exibidos por URL assinada. Foto ou documento de cliente nunca em bucket público.
- Webhook com segredo no **cabeçalho** ou HMAC, nunca na URL. CORS restrito. `vercel.json` com cabeçalhos de segurança.
- IA recebe o **mínimo** de dado pessoal; ela sugere, nunca responde sozinha ao cliente.
- Senhas, tokens e chaves **só em variável de ambiente**. Nunca no código, no README ou colados no chat. O `.env` nunca vai para o Git.
- **Variável `VITE_` vai para o navegador** e qualquer pessoa lê: só a URL do Supabase e a chave `anon`/`publishable`. Chave `service_role`/`sb_secret_`, da IA, do gateway, do Mercado Livre e da Meta só em Edge Function ou API.
- **O que vem de fora é texto, nunca código** (nome de cliente, mensagem do WhatsApp, pergunta do Mercado Livre): proibido `dangerouslySetInnerHTML` ou `innerHTML` com isso (precisou de HTML, passe pelo DOMPurify). Validação no servidor com Zod. Filtro do Supabase nunca montado juntando texto (`` .or(`name.ilike.%${busca}%`) ``): use `.ilike("name", ...)` ou RPC com parâmetro.
- **Link público** (acompanhar pedido, proposta, segunda via) usa token aleatório, nunca o número do pedido: com `/pedido/4817`, quem troca para `4818` vê o pedido de outro cliente.
- **Pagamento:** cartão só no checkout do gateway, nunca passa pelo sistema. "Pago" só depois de o servidor consultar o pagamento no gateway; nunca pelo `?status=approved` da URL de volta nem só pelo corpo do webhook.
- **CSP** no `vercel.json` (modelo em https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/templates/vercel.json; os outros modelos citados aqui estão na mesma pasta): sem script escrito dentro do HTML e sem `onclick=""`; domínio novo (Sentry, SDK do gateway) entra na lista no mesmo PR, nunca com `*`.
- **Dependências:** lockfile no Git; `npm audit` e gitleaks no CI (`templates/ci.yml`); Dependabot ligado (`templates/dependabot.yml`). Script ou CSS de CDN com versão fixa, `integrity` e `crossorigin`. Pixel, Analytics e chat de terceiros nunca em tela logada com dado de cliente.
- **Arquivo enviado:** tipo conferido pelo conteúdo, tamanho máximo e nome gerado pelo sistema; SVG ou HTML de fora nunca abre direto na página. **Planilha exportada:** célula de texto que começa com `=`, `+`, `-` ou `@` ganha um `'` na frente.
- **Exportar ou apagar em massa:** só gestor, registrado na linha do tempo (quem, quando, quantas linhas).
- **IA:** texto de cliente é dado, não ordem (*prompt injection*). A IA não tem ferramenta que grava, envia, estorna ou dá desconto sem uma pessoa aprovar. Chave da IA só no servidor, com limite de gasto no painel.
- **Incidente** (vazou dado ou entrou quem não devia): conter na hora (revogar chaves, derrubar sessões) → guardar a prova → medir o que vazou → avisar o cliente no mesmo dia (modelo 7 da seção 8) → corrigir e registrar. Havendo risco relevante às pessoas, o cliente (controlador) avisa a ANPD e os titulares; a Resolução CD/ANPD nº 15/2024 dá 3 dias úteis (confira o prazo atual). Roteiro completo: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/06-seguranca-lgpd.md
- Nunca registrar em log token, CPF ou telefone completo.
- Marketing só para quem autorizou (`marketing_opt_in = true`), conforme a LGPD.
- Webhook responde na hora e processa depois. Tudo pode ser repetido sem duplicar dados (atualiza se existe, cria se não existe).
- Cada dado tem um sistema dono (estoque, clientes, preços); os outros só leem dele.
- Integração com ERP: consulta incremental (`?since=`), lote máximo, erro sempre `{error, code, statusCode}`, log sem dado pessoal, tela de saúde da integração.
- WhatsApp: API oficial por padrão; Evolution API (não oficial) só com o risco registrado e número dedicado.

**Projeto**

- Camadas: tela → `actions` (grava + registra na linha do tempo + avisa) → store/api. Leitura que calcula fica em funções puras com teste.
- **Modo demonstração:** sem as variáveis do Supabase, o sistema roda com dados em memória, abre vazio, e mostra dados de exemplo inventados com `VITE_SAMPLE_DATA=true`.
- **Visão geral e instalação no celular** em todo sistema (seção 5): manifesto, ícones e convite para instalar; a rota `/` leva o gestor no celular para `/visao-geral`.
- **Aviso de versão nova** com `/version.json`. App de quem trabalha na rua funciona sem internet, com fila que reenvia sem duplicar.
- Migrações `AAAAMMDDHHMMSS_nome.sql`, versão única, idempotentes e com instrução de como reverter.
- Scripts gravam só com `--executar` e nunca imprimem dado pessoal.
- Mantenha `ESTADO.md` atualizado em todo PR e as decisões em `docs/decisoes/`.

**Sistema de loja** (Mercado Livre, Shopee, loja virtual): siga também https://github.com/Yanunesxz/SystemDesing/blob/main/docs/dominios/ecommerce.md. SKU no formato `CAT-MODELO-COR-TAM`. Nunca contatar comprador de marketplace fora da plataforma. Loja que recebe gente do Instagram, do Facebook ou do TikTok abre dentro do aplicativo: página troca seca, e o caminho até o pagamento é testado ali.

---

## 11. Diagnóstico e conformidade (aba obrigatória)

Todo sistema tem a aba **Diagnóstico**:
- fica no endereço `/diagnostico`, no grupo **Sistema** do menu, com o ícone `stethoscope`;
- só o administrador vê;
- testa 19 regras de lei, acessibilidade, responsivo, segurança e acabamento nas páginas do próprio sistema.

**Cada sistema segue só o que faz sentido para ele.** As 4 perguntas do perfil (seção 0) decidem. A regra que não vale aparece como "Não se aplica", com o motivo. Não crie página, aviso ou campo para regra que não vale.

| # | Regra | Vale quando | O certo |
|---|---|---|---|
| 1 | Política de privacidade | Página pública | `/privacidade` com dados coletados, finalidade, compartilhamento, prazo de guarda, encarregado e como pedir acesso ou exclusão; link no rodapé e perto de todo formulário |
| 2 | Termos de serviço | Página pública ou vende | `/termos` com quem pode usar, proibições, responsabilidades, cancelamento, foro e data |
| 3 | Aviso de cookies | Página pública com rastreamento | `.yn-consent` com Recusar e Aceitar do mesmo peso; rastreamento só depois do aceite; escolha em `localStorage` `consentimento` = `{"analytics": false, "marketing": false, "em": "..."}`; página `/cookies` |
| 4 | Política de reembolso | Vende | `/reembolso`: arrependimento em 7 dias na compra online, troca por defeito, como pedir, estorno; link no rodapé e no checkout |
| 5 | Formulários na LGPD | Página pública com dado pessoal | Diz para que serve, link para a política, caixa de ofertas **desmarcada** e separada do envio |
| 6 | Só dados necessários | Dado pessoal | Todo campo pessoal tem motivo; dado sensível (saúde, religião, biometria...) só com base legal específica |
| 7 | Scripts de tracking | Sempre | Cada rastreador listado e carregado só depois do aceite. **Sistema interno não rastreia** |
| 8 | Acessibilidade | Sempre | `lang="pt-BR"`, um `h1`, todo botão e campo com nome, texto de 12px ou mais, zoom liberado |
| 9 | Alt nas imagens | Sempre | `alt` que descreve, ou `alt=""` se for enfeite; nunca o nome do arquivo |
| 10 | Contraste corrigido | Sempre | 4,5:1 (texto grande 3:1), no claro e no escuro |
| 11 | Navegação por teclado | Sempre | Clicável é `<button>` ou `<a href>`; Tab na ordem, foco visível, Esc fecha |
| 12 | Sem promessas falsas | Página pública | Nada de "garantido", "100%", "cura", "o melhor do Brasil", urgência falsa |
| 13 | Copyright das imagens | Página pública | Origem registrada em cada `<img>`: `data-origem="propria"`, `"cliente"`, `"banco:Nome"` ou `"licenca:CC-BY Autor"` |
| 14 | Dados da empresa | Página pública | Rodapé `.yn-legal` com razão social, CNPJ, endereço com CEP, e-mail e telefone |
| 15 | Conformidade LGPD | Dado pessoal | Encarregado publicado, canal do titular, base legal e prazo de guarda por dado, operadores, plano de incidente |
| 16 | Riscos jurídicos | Sempre | Resumo do que falhou, com a lei de cada item |
| 17 | Responsivo ao espaço disponível | Sempre | Sem rolagem lateral; tela de trabalho usa a largura toda e nunca tem `max-width` travando; componente se ajusta à área onde está; barra do topo com uma linha no celular; lista sem coluna escondida |
| 18 | Segurança no navegador | Sempre | Nenhuma chave secreta no HTML nem no código que vai para o navegador; nenhuma senha no `localStorage`; só HTTPS; cabeçalhos do `templates/vercel.json` (CSP, nosniff, HSTS, frame-ancestors); script e CSS de CDN com versão fixa, `integrity` e `crossorigin` |
| 19 | Acabamento | Sempre | Até 1 dos 16 sinais de tela gerada (seção 7): rótulo em maiúscula espaçada, cartões iguais, pílula em todo status, caixa dentro de caixa, mais de um bloco cheio... Exemplo do que não fazer, em página de documentação: `data-sinal-ok="motivo"` |

Um CRM interno fica com 11 regras (6, 7, 8, 9, 10, 11, 15, 16, 17, 18 e 19); uma loja virtual, com as 19. Regra por regra, com a base legal: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/docs/07-diagnostico-e-conformidade.md

**Como montar a aba** (o script lê as páginas com a sessão do administrador, não grava nada e não envia nada para fora):

```html
<section id="diagnostico" aria-label="Diagnóstico"></section>
<script src="https://cdn.jsdelivr.net/gh/Yanunesxz/SystemDesing@v0.10.0/ui/min/diagnostico.js" integrity="sha384-F8DympZXOKvXDNPwlp7nLSCNVktPVAzByZAlV+6/6Yczscs3cqf4Kk4C/bddq1+a" crossorigin="anonymous" defer></script>
<script src="/diagnostico-tela.js" defer></script>
```

```js
// diagnostico-tela.js: num arquivo próprio, porque a CSP bloqueia script escrito dentro do HTML
YNDiagnostico.montar(document.getElementById("diagnostico"), {
  perfil: { publico: false, vende: false, rastreamento: false, dadosPessoais: true },
  paginas: ["/", "/clientes", "/pedidos"],   // as telas principais e todas as públicas
  larguras: [375, 1280, 1920]
});
```

- O `integrity` da linha acima é o desta versão. Copie a linha inteira; não escreva o hash de cabeça.
- Em React, chame `window.YNDiagnostico.montar(ref.current, {...})` num `useEffect`.
- A regra 18 lê o HTML e os arquivos de script do próprio site procurando chave secreta. Ela não lê nada de fora e mostra só o começo da chave achada. HTTPS e cabeçalhos só são testados no endereço publicado: rode lá também, não só em `localhost`.
- O servidor precisa deixar o sistema abrir as próprias páginas: `X-Frame-Options: SAMEORIGIN` e `Content-Security-Policy: frame-ancestors 'self'`. Nunca `DENY`.
- Não liste página que grava alguma coisa só de abrir.
- Modelos das páginas legais: https://github.com/Yanunesxz/SystemDesing/tree/v0.10.0/templates/legal (esqueletos; um advogado revisa antes de publicar).
- O resultado é alerta técnico, não parecer jurídico.

---

## 12. Antes de entregar, confira

- [ ] Processo: portões das fases 1 a 5 fechados (seção 0), com o resumo aprovado pelo dono.
- [ ] Telas conferidas com as 8 perguntas das leis de UX e com a lista "Não parecer gerado" (seção 7); regra 19 do Diagnóstico com até 1 sinal.
- [ ] Avisos e notificações seguindo a seção 8: canal certo, horário, sem dado sensível, link para a ação.
- [ ] Manrope carregada, sem itálico, tamanhos e pesos da seção 2, nenhum rótulo em maiúscula espaçada.
- [ ] Ícones só do Lucide, traço 1,75; botão só com ícone tem `aria-label`.
- [ ] Nenhuma cor fora da seção 3; nenhuma cor ou tamanho fixo no código; nenhum componente inventado quando existe um `yn-*` que resolve.
- [ ] Um botão principal por tela, na cor principal, e nenhum outro bloco cheio.
- [ ] Lista de trabalho no modelo da seção 5: linha que abre, ordenar, marcar várias, filtros na URL, duas linhas por item no celular.
- [ ] Login no modelo da seção 5, com senha errada, sessão vencida, primeiro acesso, "Esqueci a senha" e sem internet testados; o gerenciador de senhas do navegador preenche e guarda.
- [ ] Nenhum `confirm()`, `alert()` ou `prompt()`: o que volta tem Desfazer, o que não volta tem pergunta com o nome do item.
- [ ] Tema claro e escuro: segue o aparelho, tem botão de trocar, a escolha fica guardada e a tela não pisca ao abrir.
- [ ] Responsivo: conferido em 360px, 375px, 768px, 1280px e 1920px, sem rolagem lateral nem coluna escondida; tela de trabalho usando a largura toda; menu do celular no modelo certo (gaveta ou abas); 44px de toque.
- [ ] Visão geral em `/visao-geral`: blocos aprovados pelo dono, só gestor, uma coluna em 375px, cada bloco leva à tela de trabalho, mesmos números do Painel.
- [ ] Sistema instalável no celular: manifesto, ícones e convite para instalar, testado em Android e iPhone de verdade.
- [ ] Aba Diagnóstico no sistema, com o perfil certo, rodada sem nenhum "Falhou"; itens "Conferir" registrados no `ESTADO.md` com data.
- [ ] Clique e movimento: toda peça reage no aperto, também no dedo; a tela muda em até 200 ms; menu, busca e abas abrem sem animação; nada pisca sozinho; salvar confirma no botão; a tela funciona com "reduzir movimento" ligado.
- [ ] Voltar da ficha cai na mesma linha, com o filtro (`data-yn-back`); o que foi criado aparece na lista, marcado; pedido enviado, planilha importada e mês fechado terminam em `.yn-done`.
- [ ] Valores alinhados à direita com números de largura fixa.
- [ ] Textos no tom da seção 8.
- [ ] Sistema de cliente: cor do cliente só nos lugares permitidos e rodapé "Criado por CPDTech" (uma linha pequena, cinza). Em produto CPDTech, a assinatura do menu é link para https://cpdtech.com.br; no crédito, o nome CPDTech também.
- [ ] Dinheiro em centavos, datas com fuso de São Paulo explícito, CNPJ com letras aceito do campo ao banco, segredos em variável de ambiente.
- [ ] RLS testada: logado com cada papel, tentei ler e alterar pela API o que não devia, e foi negado.
- [ ] Nenhuma chave secreta no navegador (só URL e chave `anon` com `VITE_`); regra 18 do Diagnóstico sem "Falhou", rodada no endereço publicado.
- [ ] Link público com token aleatório, nunca com o número do pedido; "pago" confirmado no gateway pelo servidor.
- [ ] CI verde com `npm audit` e gitleaks; Dependabot ligado; script e CSS de CDN com `integrity`.
- [ ] `vercel.json` com a CSP do modelo, ajustada só com os domínios que o sistema usa.
- [ ] Roteiro de incidente combinado com o dono: quem avisa quem, e em quanto tempo.
- [ ] Falha, vazio e sem dados têm telas diferentes.
- [ ] Modo demonstração funciona sem banco.
- [ ] `ESTADO.md` atualizado.

---

## Anexo — cópia local dos arquivos do padrão

Este documento não traz mais o CSS inteiro: eram mais da metade das letras, e as classes e a marcação de cada peça estão na seção 5. Faltou alguma? No `componentes.css`, o comentário de cada peça traz o HTML dela. Os arquivos da versão 0.10.0:

| Arquivo | Endereço, com os comentários |
|---|---|
| `tokens.css` | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/tokens.css |
| `componentes.css` | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/componentes.css |
| `movimento.js` | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/movimento.js |
| `cor.js` (só com o extra "cada pessoa escolhe a cor") | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/cor.js |
| `campos.js` (só com dinheiro digitado ou escolher vários) | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/campos.js |
| `midia.js` (só com fotos, arquivos ou áudio) | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/midia.js |
| `painel.js` (só com período, linha no tempo ou copiar e mandar) | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/painel.js |
| `som.js` (só com som) | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/som.js |
| `diagnostico.js` (aba Diagnóstico) | https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/diagnostico.js |

Para servir do próprio site (recomendado em produção), copie os leves, que são os dos links da seção 5:

```bash
(mkdir -p public/padrao/v0.10.0 && cd public/padrao && echo '* text=auto eol=lf' > .gitattributes && cd v0.10.0 && for f in tokens.css componentes.css movimento.js diagnostico.js; do curl -fsSLO "https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/ui/min/$f" || exit 1; done)
```

- Extra com script (`cor.js`, `campos.js`, `midia.js`, `painel.js`, `som.js`): acrescente o nome na lista do `for`.
- Troque o começo dos endereços da seção 5 por `/padrao/v0.10.0/` e mantenha o `integrity`: ele confere a cópia.
- O comando cria também o `public/padrao/.gitattributes`, que vai para o Git junto com a cópia. Sem ele, o Git do Windows troca o fim de linha dos arquivos, o `integrity` não bate e a tela abre sem estilo nenhum. Copiou à mão? Crie esse arquivo com a linha `* text=auto eol=lf`. Nunca troque o `integrity` pelo valor que o navegador mostra no erro: em produção ele não vai bater.
- Versão nova é pasta nova. Nunca edite os arquivos: o que é do sistema vai no CSS dele.
- Conferir se o sistema está no padrão, no CI: https://raw.githubusercontent.com/Yanunesxz/SystemDesing/v0.10.0/templates/conferir-padrao.mjs
