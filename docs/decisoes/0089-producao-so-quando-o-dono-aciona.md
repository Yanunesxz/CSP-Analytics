# 0089 — Produção só quando o dono aciona

- **Data:** 2026-12-23
- **Status:** proposta em 2026-12-23 (preparo para fechar o repositório; substitui na 0043 e na 0044 a aprovação do
  ambiente `producao`). Vale quando o dono juntar o PR

## Contexto

O dono quer fechar o `CSP-Analytics`. O único freio entre juntar uma migração na `main` e ela entrar no banco de
produção era a aprovação do ambiente `producao`, e o GitHub só oferece revisor obrigatório em repositório público nos
planos Free, Pro e Team. Fechado, o job passaria direto a cada junção com migração. No Pro, continuam valendo em
repositório privado os segredos do ambiente, a regra "Deployment branches and tags" e a proteção de branch.

## Decisão

- **Nenhum push aplica migração, senha ou convite em produção.** O job `producao` só roda em Actions → CI → Run
  workflow, na `main`, numa rodada criada e acionada pela conta do dono. `conferir`, que vem marcada, diz se falta
  segredo, lista o que falta aplicar e não muda nada. `migracoes` roda o `verificar` no mesmo commit, aplica o que falta,
  regrava as senhas dos papéis e faz os casos sem login (RLS-01 a 03). `primeiro-dono` e `convidar-dono` têm a mesma
  trava.
- **O lembrete faz o papel do pedido de aprovação.** A junção com migração nova abre uma issue para o dono
  (`.github/workflows/lembrete-de-migracao.yml`), e `migracoes` a fecha depois de aplicar. Sem ele, o site novo sairia e
  a migração ficaria esquecida.
- **A trava agora é código, então tem teste.** `supabase/tests/producao.test.ts` fica vermelho no PR que, por descuido,
  abrir outro caminho até o ambiente ou os segredos de produção. Com a `main` protegida, esse PR não junta.
- **IA não aciona `migracoes`, `primeiro-dono` nem `convidar-dono` sem o ok do dono na conversa.** Para o GitHub, a
  sessão de IA que usa a conta do dono é o dono: o workflow não separa os dois.
- **Minuto passa a contar.** Repositório privado gasta a cota de Actions da conta: o job `mudancas` só roda com o projeto
  de teste ligado, e o `verificar` para em 15 minutos.

## Alternativas descartadas

- **GitHub Enterprise:** tem a aprovação em repositório privado, mas é outro plano só por causa disso.
- **Action de terceiros que espera a aprovação numa issue:** paga minuto enquanto espera e entrega um token a código de
  fora.
- **Juntar vale como aprovar:** a junção já publica o site; o banco iria junto sem ninguém olhar o que falta.
- **Senha digitada no formulário:** não segura quem pode mudar o workflow, e é mais uma senha para guardar.

## Consequências

- Some o segundo passo: com a conta do dono aberta no GitHub, um clique aplica ou convida. O segundo fator passa a ser o
  do login no GitHub.
- O site (Vercel) continua saindo a cada junção, e o worker (Railway), que grava no banco com o papel `mkt_worker`,
  quando ela muda a pasta dele.
- Quem junta na `main` consegue mudar a trava: um workflow novo que cita o ambiente já roda, na junção, com todos os
  segredos de produção. A proteção da `main` segura push direto e teste vermelho, não o PR que muda o workflow e o teste
  juntos: PR que mexe em `.github/workflows` ou no teste da trava pede a leitura do dono.
- Fora da `main`, quem segura é a regra de branch do ambiente. Sem ela, um workflow mudado em outra branch leria os
  segredos; e segredo de produção em "Repository secrets" vale para qualquer branch, com regra ou sem.
- Sem saldo ou com o orçamento do Actions esgotado, o GitHub não inicia job nenhum: nem o `producao`, nem o lembrete.
  Quando o saldo voltar, `conferir` mostra o que ficou para trás.
- Migração que falha volta inteira e segura as seguintes, porque a CLI aplica na ordem do nome. Se a causa está nos dados
  ou no esquema, o conserto é uma migração nova com a data do nome anterior à da que falhou.
- A Vercel, no plano Hobby, só publica de repositório privado o commit cujo autor é o dono da conta de lá: juntar por
  merge ou squash. "Rebase and merge" deixa na ponta da `main` o autor do PR, e com commit de IA o site não publica.

## Para fechar o repositório, nesta ordem

1. Juntar o PR desta decisão com o repositório ainda público. Até fechar, a aprovação continua valendo por cima.
2. No repositório, em Settings:
   - Environments → `producao`: "Deployment branches and tags" em "Selected branches and tags", só com a `main`.
   - Na mesma tela, "Environment secrets": ver, um por um, se estão lá os 9 nomes de produção do cabeçalho do `ci.yml`. O
     que faltar entra com o valor em uso: o GitHub não mostra o que está gravado, e senha nova de papel derruba, no
     próximo `migracoes`, quem usa a antiga (a do `mkt_worker` é a da `WORKER_DATABASE_URL`, no Railway).
   - Secrets and variables → Actions: só depois, apagar os de produção que estiverem em "Repository secrets". Enquanto
     eles existirem, o job os usa no lugar do que falta no ambiente, e `conferir` não acusa a falta.
   - Branches → "Add classic branch protection rule", padrão `main`: exigir PR, sem "Require approvals" (ninguém aprova o
     próprio PR); exigir o check "Tipos, lint, testes, build e migrações"; marcar "Do not allow bypassing the above
     settings", senão a regra não vale para o dono, nem para a IA que usa a conta dele.
3. Na conta, em Settings: verificação em duas etapas ligada (Password and authentication); pagamento em dia e orçamento
   de Actions com folga (Billing → Budgets and alerts).
4. Rodar `conferir` e ler o resumo da rodada: agora ele acusa o que faltar entre os 7 segredos do `migracoes` (os outros 2
   são dos convites de dono).
5. Mudar a visibilidade: Settings → General → Danger Zone.
6. Rodar `conferir` de novo: tem de começar e não pedir aprovação. Na junção seguinte, ver se a Vercel e o Railway
   publicaram.

## Como reverter

Reverter o PR, com o repositório público. Privado, a reversão devolve a aplicação automática, sem aprovação nenhuma.
