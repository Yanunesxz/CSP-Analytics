/**
 * O Resumo simples no banco (modo Supabase), mês a mês, pensado para abrir no celular: primeiro o mês corrente em
 * frases e cinco números, depois uma linha por mês (no celular, um cartão por mês) e, em "As duas", o mesmo por marca.
 * Os números vêm prontos de `api.kpi_months`: a tela só escreve (decisão 0034). Nulo é "Sem dados", nunca 0.
 */

import { cor, rotulo } from '@csp-mkt/shared';
import type { MesAMes, MesDoResumo, NumerosDoMes } from '../../data/queries/mes-a-mes-api';
import { PontoDeSerie, Tabela, type Coluna } from '../../components/ui';
import { numero, plural, VAZIO } from '../../lib/format';
import type { Filtros } from '../../lib/url-state';
import { marcaDoResumo, reais } from './textos';

const SEM_DADOS = 'Sem dados';

function contagem(valor: number | null): string {
  return valor === null ? VAZIO : numero(valor);
}

/** As frases do mês corrente, só com o que existe (nada de "R$ 0" para o que não chegou). */
export function frasesDoMes(m: MesDoResumo): string[] {
  const frases: string[] = [];
  const quando = m.parcial ? `Em ${m.nome.split(' ')[0]}, até ${m.ateODia}` : `Em ${m.nome}`;
  if (m.investimento !== null) frases.push(`${quando}, foram **${reais(m.investimento)}** em anúncios.`);
  else frases.push(`${quando}, o gasto em anúncios ainda não chegou.`);
  if (m.clientesNovos !== null) {
    const novos = `**${plural(m.clientesNovos, 'cliente novo', 'clientes novos')}**`;
    const deAnuncio =
      m.clientesDeAnuncio !== null && m.clientesDeAnuncio > 0
        ? `, ${plural(m.clientesDeAnuncio, 'veio', 'vieram')} de anúncio`
        : '';
    frases.push(`Chegaram ${novos}${deAnuncio}.`);
  }
  if (m.custoPorClienteNovo !== null)
    frases.push(`Cada cliente novo que veio de anúncio custou **${reais(m.custoPorClienteNovo)}**.`);
  if (m.pedidos !== null && m.valorDosPedidos !== null)
    frases.push(
      `Saíram **${plural(m.pedidos, 'pedido', 'pedidos')}**, somando **${reais(m.valorDosPedidos)}**.`,
    );
  return frases;
}

function Destaque({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('**').map((parte, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-bold">
            {parte}
          </strong>
        ) : (
          <span key={i}>{parte}</span>
        ),
      )}
    </>
  );
}

const NUMEROS_DO_MES: Array<{
  chave: keyof NumerosDoMes;
  titulo: string;
  dinheiro: boolean;
  explicacao: string;
}> = [
  {
    chave: 'investimento',
    titulo: 'Gastou em anúncios',
    dinheiro: true,
    explicacao: 'O que foi pago às plataformas.',
  },
  {
    chave: 'clientesNovos',
    titulo: 'Clientes novos',
    dinheiro: false,
    explicacao: 'Quem fez o primeiro pedido no mês.',
  },
  {
    chave: 'custoPorClienteNovo',
    titulo: 'Custo por cliente novo',
    dinheiro: true,
    explicacao: 'O gasto dividido pelos clientes novos que vieram de anúncio.',
  },
  {
    chave: 'interessados',
    titulo: 'Interessados',
    dinheiro: false,
    explicacao: 'Quem deixou o contato e ainda não comprou.',
  },
  {
    chave: 'valorDosPedidos',
    titulo: 'Pedidos enviados',
    dinheiro: true,
    explicacao: 'O valor dos pedidos que saíram no mês.',
  },
];

function MesCorrente({ m, filtros }: { m: MesDoResumo; filtros: Filtros }) {
  return (
    <>
      <section className="yn-card mkt-stack" aria-labelledby="resumo-mes">
        <div className="grid gap-1">
          <p className="yn-eyebrow">
            {m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome} · {marcaDoResumo(filtros.marca)}
          </p>
          <h2 id="resumo-mes">Em poucas palavras</h2>
        </div>
        <div className="grid gap-2 text-lg">
          {frasesDoMes(m).map((frase) => (
            <p key={frase} className="m-0">
              <Destaque texto={frase} />
            </p>
          ))}
        </div>
      </section>
      <section aria-labelledby="resumo-numeros-mes">
        <h2 id="resumo-numeros-mes" className="yn-sr-only">
          Os números de {m.nome}
        </h2>
        <div className="mkt-grid-kpis">
          {NUMEROS_DO_MES.map((n) => {
            const valor = m[n.chave];
            return (
              <div key={n.chave} className="yn-card yn-kpi">
                <p className="yn-eyebrow">{n.titulo}</p>
                {valor === null ? (
                  <p className="yn-kpi__value yn-kpi__value--empty">{SEM_DADOS}</p>
                ) : (
                  <p className="yn-kpi__value">{n.dinheiro ? reais(valor) : numero(valor)}</p>
                )}
                {n.chave === 'valorDosPedidos' && m.pedidos !== null ? (
                  <span className="yn-kpi__delta">{plural(m.pedidos, 'pedido', 'pedidos')}</span>
                ) : null}
                <p className="yn-muted m-0 text-sm">{n.explicacao}</p>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

function colunasDeNumeros<T extends NumerosDoMes>(): Coluna<T>[] {
  return [
    { chave: 'gastou', titulo: 'Gastou', numerica: true, render: (l) => reais(l.investimento) },
    {
      chave: 'interessados',
      titulo: 'Interessados',
      numerica: true,
      render: (l) => contagem(l.interessados),
    },
    { chave: 'novos', titulo: 'Clientes novos', numerica: true, render: (l) => contagem(l.clientesNovos) },
    {
      chave: 'custo',
      titulo: 'Custo por cliente',
      numerica: true,
      render: (l) => reais(l.custoPorClienteNovo),
    },
    { chave: 'pedidos', titulo: 'Pedidos', numerica: true, render: (l) => contagem(l.pedidos) },
    { chave: 'valor', titulo: 'Valor dos pedidos', numerica: true, render: (l) => reais(l.valorDosPedidos) },
  ];
}

function nomeNaTabela(m: MesDoResumo): string {
  return m.parcial ? `${m.nomeCurto} (até ${m.ateODia})` : m.nomeCurto;
}

function TabelaDosMeses({ meses }: { meses: MesDoResumo[] }) {
  const colunas: Coluna<MesDoResumo>[] = [
    { chave: 'mes', titulo: 'Mês', render: (m) => nomeNaTabela(m) },
    ...colunasDeNumeros<MesDoResumo>(),
  ];
  return (
    <section className="mkt-stack" aria-labelledby="resumo-meses">
      <div className="grid gap-1">
        <h2 id="resumo-meses">Mês a mês</h2>
        <p className="yn-muted m-0 text-sm">
          Do mais novo para o mais antigo. "—" quer dizer que aquela fonte ainda não tinha dado no mês.
        </p>
      </div>
      <div className="yn-container">
        <Tabela
          colunas={colunas}
          linhas={meses}
          chaveDaLinha={(m) => m.chave}
          empilhar
          legenda="Os números de cada mês"
        />
      </div>
    </section>
  );
}

export function temAlgumNumero(n: NumerosDoMes): boolean {
  return [n.investimento, n.interessados, n.clientesNovos, n.pedidos, n.valorDosPedidos].some(
    (v) => v !== null,
  );
}

type LinhaDaMarcaNoMes = NumerosDoMes & {
  chave: string;
  mes: string;
  marca: MesDoResumo['porMarca'][number]['marca'];
};

function TabelaPorMarca({ meses }: { meses: MesDoResumo[] }) {
  // A marca sem nenhum número no mês (nem gasto, nem CRM) só ocuparia a tela do celular com "—".
  const linhas: LinhaDaMarcaNoMes[] = meses.flatMap((m) =>
    m.porMarca
      .filter((b) => temAlgumNumero(b))
      .map((b) => ({ ...b, chave: `${m.chave}-${b.marca}`, mes: nomeNaTabela(m) })),
  );
  if (linhas.length === 0) return null;
  const colunas: Coluna<LinhaDaMarcaNoMes>[] = [
    {
      chave: 'marca',
      titulo: 'Mês e marca',
      render: (l) => (
        <span className="inline-flex items-center gap-2">
          <PontoDeSerie cor={cor('brand', l.marca)} />
          {l.mes} · {rotulo('brand', l.marca)}
        </span>
      ),
    },
    ...colunasDeNumeros<LinhaDaMarcaNoMes>(),
  ];
  return (
    <section className="mkt-stack" aria-labelledby="resumo-marcas-mes">
      <div className="grid gap-1">
        <h2 id="resumo-marcas-mes">Por marca, mês a mês</h2>
        <p className="yn-muted m-0 text-sm">
          Aqui o cliente novo é o da marca: quem já comprava da outra marca conta como novo nesta.
        </p>
      </div>
      <div className="yn-container">
        <Tabela
          colunas={colunas}
          linhas={linhas}
          chaveDaLinha={(l) => l.chave}
          empilhar
          legenda="Cada marca, mês a mês"
        />
      </div>
    </section>
  );
}

export function MesAMesDoBanco({ r, filtros }: { r: MesAMes; filtros: Filtros }) {
  const [corrente] = r.meses;
  return (
    <>
      {corrente ? <MesCorrente m={corrente} filtros={filtros} /> : null}
      <TabelaDosMeses meses={r.meses} />
      <TabelaPorMarca meses={r.meses} />
    </>
  );
}
