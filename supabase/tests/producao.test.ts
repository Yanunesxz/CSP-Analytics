// A trava da produção (decisão 0089). Em repositório privado o GitHub não pede aprovação no ambiente "producao", então
// o que separa um push do banco de produção é só o texto dos workflows. Este teste reprova o PR que abrir outro caminho
// sem querer; quem quer furar a trava muda o teste no mesmo PR. Mudar a trava é decisão nova: entra aqui junto.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PASTA = new URL('../../.github/workflows/', import.meta.url);

const DONO_NA_MAIN =
  "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && " +
  'github.actor == github.repository_owner && github.triggering_actor == github.repository_owner';

/** Os únicos jobs que enxergam a produção e quando cada um roda. */
const PERMITIDOS = {
  'ci.yml producao':
    `!cancelled() && ${DONO_NA_MAIN} && ` +
    "(inputs.acao == 'conferir' || (inputs.acao == 'migracoes' && needs.verificar.result == 'success'))",
  'ci.yml primeiro-dono': `${DONO_NA_MAIN} && inputs.acao == 'primeiro-dono'`,
  'ci.yml convidar-dono': `${DONO_NA_MAIN} && inputs.acao == 'convidar-dono'`,
};

/** Os passos do job producao que rodam também no "conferir": nenhum muda o banco. */
const SO_LEITURA = [
  'actions/checkout',
  'actions/setup-node',
  'supabase/setup-cli',
  'Segredos que este job usa (só os nomes)',
  'O que falta em produção (só leitura)',
];

interface Job {
  nome: string;
  texto: string;
}

/** O projeto não tem leitor de YAML: o cabeçalho e os jobs saem do recuo do arquivo, sem as linhas de comentário. */
function ler(arquivo: string): { cabecalho: string; jobs: Job[] } {
  const linhas = readFileSync(new URL(arquivo, PASTA), 'utf8').split('\n');
  const texto = linhas.filter((l) => !/^\s*#/.test(l)).join('\n');
  const [cabecalho = '', corpo = ''] = texto.split(/^jobs:\n/m);
  const jobs = corpo.split(/^ {2}(?=\S)/m).filter((t) => t.trim() !== '');
  return { cabecalho, jobs: jobs.map((t) => ({ nome: t.slice(0, t.indexOf(':')), texto: t })) };
}

/**
 * Cita um ambiente ou qualquer segredo que não seja do projeto de teste. Basta a palavra: pega secrets[…],
 * secrets: inherit, a chave entre aspas e em maiúsculas (o GitHub não diferencia). Letra escrita por código (\x65)
 * também conta: esconderia a palavra.
 */
const enxergaProducao = (texto: string) => /\benvironment\b|\bsecrets\b(?!\.\w+_TESTE\b)|\\[xu]/i.test(texto);

function condicaoDoJob(texto: string): string {
  const [, dobrada, simples] = /^ {4}if: (?:>-\n((?: {6}.*\n)+)|(.*))/m.exec(texto) ?? [];
  return (dobrada ?? simples ?? '').trim().replace(/\s+/g, ' ');
}

const arquivos = readdirSync(PASTA).filter((a) => /\.ya?ml$/.test(a));
const producao = () => ler('ci.yml').jobs.find((j) => j.nome === 'producao')?.texto ?? '';

describe('a trava da produção', () => {
  it('workflow novo entra nesta lista: na main, ele já alcança o ambiente de produção', () => {
    expect([...arquivos].sort()).toEqual(['ci.yml', 'lembrete-de-migracao.yml']);
  });

  it('só três jobs enxergam a produção, à mão, na main e pela conta do dono', () => {
    const achados = arquivos.flatMap((arquivo) =>
      ler(arquivo)
        .jobs.filter((job) => enxergaProducao(job.texto))
        .map((job) => [`${arquivo} ${job.nome}`, condicaoDoJob(job.texto)] as const),
    );
    expect(Object.fromEntries(achados)).toEqual(PERMITIDOS);
  });

  it('nenhum workflow dá segredo a todos os jobs de uma vez', () => {
    expect(arquivos.filter((arquivo) => enxergaProducao(ler(arquivo).cabecalho))).toEqual([]);
  });

  it('o formulário abre em "conferir", e "conferir" só lê', () => {
    expect(ler('ci.yml').cabecalho).toMatch(/^ {6}acao:\n(?: {8}.*\n)*? {8}default: conferir\n/m);
    const passos = producao()
      .split(/^ {6}-\s/m)
      .slice(1);
    const sempre = passos.filter((p) => !/^ {8}if: inputs\.acao == 'migracoes'$/m.test(p));
    expect(sempre.map((p) => /^(?:name: (.*)|uses: ([^@]*))/m.exec(p)?.slice(1).join(''))).toEqual(
      SO_LEITURA,
    );
    // A conexão do banco é usada uma vez só, e com --dry-run.
    const comandos = sempre.join('');
    expect(comandos).toMatch(/supabase db push --dry-run .*"\$SUPABASE_DB_URL_PRODUCAO"/);
    expect(comandos.match(/\$\{?SUPABASE_DB_URL_PRODUCAO/g)).toHaveLength(1);
    expect(comandos).not.toMatch(/--yes|psql|node scripts/);
  });

  it('o lembrete que o push abre é o que o job producao fecha', () => {
    const titulo = (texto: string) => /^ {10}LEMBRETE: (.*?)(?: #.*)?$/m.exec(texto)?.[1];
    const [lembrar] = ler('lembrete-de-migracao.yml').jobs;
    expect(titulo(producao())).toBeTruthy();
    expect(titulo(lembrar?.texto ?? '')).toBe(titulo(producao()));
  });
});
