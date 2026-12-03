/**
 * Enviado e faturado lado a lado (pedido do dono em 03/12/2026: "a comparação dos dois, meio a meio"). Metade da tela
 * com o enviado do mês, metade com o faturado, e embaixo os dois mês a mês, sem trocar o seletor do topo.
 *
 * Os dois lados são `api.kpi_months` lidos duas vezes (sem filtro e com `order_kind = invoiced`): a tela só junta os
 * meses pela chave e escreve, nunca soma nem subtrai (decisão 0034). No faturado, o mês com a lista do Control conta
 * pela nota, no dia da nota (decisão 0054); os outros, pelo pedido marcado faturado no app.
 */

import { rotuloMarca, type Brand } from '@csp-mkt/shared';
import { useSearchParams } from 'react-router-dom';
import type { MesDoResumo } from '../../data/queries/mes-a-mes-api';
import { Esqueleto, Tabela, type Coluna } from '../../components/ui';
import { plural, VAZIO } from '../../lib/format';
import { reais } from './textos';

export interface LadoDoMes {
  pedidos: number | null;
  valor: number | null;
  pedidosDeClientesNovos: number | null;
  valorDeClientesNovos: number | null;
  pedidosDeQuemJaComprava: number | null;
  valorDeQuemJaComprava: number | null;
}

export interface MesLadoALado {
  chave: string;
  nome: string;
  nomeCurto: string;
  parcial: boolean;
  ateODia: string;
  enviado: LadoDoMes;
  /** `null` quando a leitura do faturado não trouxe o mês. */
  faturado: LadoDoMes | null;
  /** As marcas cujo faturado do mês veio da lista do Control. */
  faturadoDoControl: Brand[];
  /** Faturado − enviado, feita no banco; ausente enquanto carrega. */
  diferenca?: Diferenca;
}

function lado(m: MesDoResumo): LadoDoMes {
  return {
    pedidos: m.pedidos,
    valor: m.valorDosPedidos,
    pedidosDeClientesNovos: m.pedidosDeClientesNovos,
    valorDeClientesNovos: m.valorDosPedidosDeClientesNovos,
    pedidosDeQuemJaComprava: m.pedidosDeQuemJaComprava,
    valorDeQuemJaComprava: m.valorDosPedidosDeQuemJaComprava,
  };
}

/** Junta os meses do enviado com os do faturado pela chave (`AAAA-MM`), na ordem do enviado. Não faz conta. */
export function mesesLadoALado(enviado: MesDoResumo[], faturado: MesDoResumo[]): MesLadoALado[] {
  const doFaturado = new Map(faturado.map((m) => [m.chave, m]));
  return enviado.map((m) => {
    const f = doFaturado.get(m.chave);
    return {
      chave: m.chave,
      nome: m.nome,
      nomeCurto: m.nomeCurto,
      parcial: m.parcial,
      ateODia: m.ateODia,
      enviado: lado(m),
      faturado: f ? lado(f) : null,
      faturadoDoControl: f?.faturadoDoControl ?? [],
    };
  });
}

export type Diferenca = { pedidos: number | null; valor: number | null };

/** A diferença que o banco fez (faturado − enviado), em palavras. Nulo = "Sem dados". */
export function fraseDaDiferenca(d: Diferenca | undefined): string | null {
  if (!d || d.valor === null) return null;
  const pedidos =
    d.pedidos === null || d.pedidos === 0
      ? ''
      : ` (${d.pedidos > 0 ? '+' : '−'}${plural(Math.abs(d.pedidos), 'pedido', 'pedidos')})`;
  if (d.valor === 0) return `Faturado igual ao enviado${pedidos}.`;
  return `Faturou ${reais(Math.abs(d.valor))} ${d.valor > 0 ? 'a mais' : 'a menos'} que o enviado${pedidos}.`;
}

/** A diferença na tabela: "+R$ 90.843" ou "−R$ 12.000". */
export function diferencaCurta(d: Diferenca | undefined): string {
  if (!d || d.valor === null) return VAZIO;
  if (d.valor === 0) return reais(0);
  return `${d.valor > 0 ? '+' : '−'}${reais(Math.abs(d.valor))}`;
}

/** De onde vem o faturado do mês, numa linha. */
export function origemDoFaturado(m: MesLadoALado): string {
  if (m.faturadoDoControl.length === 0)
    return 'Pedidos marcados como faturados no app, no dia em que saíram (sem a lista do Control neste mês).';
  const marcas = m.faturadoDoControl.map((b) => rotuloMarca(b)).join(' e ');
  return `Notas do mês pela lista do Control (${marcas}), no dia da nota.`;
}

function pedidosEValor(pedidos: number | null, valor: number | null): string {
  return pedidos === null ? VAZIO : `${plural(pedidos, 'pedido', 'pedidos')} · ${reais(valor)}`;
}

function Metade({
  titulo,
  l,
  explicacao,
  controle,
}: {
  titulo: string;
  l: LadoDoMes | null;
  explicacao: string;
  /** No faturado pela lista do Control, a lista não diz o cliente. */
  controle: boolean;
}) {
  return (
    <div className="mkt-metade">
      <p className="yn-eyebrow">{titulo}</p>
      {l === null || l.valor === null ? (
        <p className="yn-kpi__value yn-kpi__value--empty">Sem dados</p>
      ) : (
        <p className="yn-kpi__value">{reais(l.valor)}</p>
      )}
      {l !== null && l.pedidos !== null ? (
        <span className="yn-kpi__delta">{plural(l.pedidos, 'pedido', 'pedidos')}</span>
      ) : null}
      {l !== null ? (
        <dl className="yn-dl yn-dl--rows">
          <div>
            <dt>De clientes novos</dt>
            <dd>{pedidosEValor(l.pedidosDeClientesNovos, l.valorDeClientesNovos)}</dd>
          </div>
          <div>
            <dt>De quem já comprava</dt>
            <dd>{pedidosEValor(l.pedidosDeQuemJaComprava, l.valorDeQuemJaComprava)}</dd>
          </div>
        </dl>
      ) : null}
      <p className="yn-muted m-0 text-xs">{explicacao}</p>
      {controle ? (
        <p className="yn-muted m-0 text-xs">
          A lista do Control não diz o cliente: novos e quem já comprava mostram só o que o app sabe.
        </p>
      ) : null}
    </div>
  );
}

function nomeNaLinha(m: MesLadoALado): string {
  return m.parcial ? `${m.nomeCurto} (até ${m.ateODia})` : m.nomeCurto;
}

const COLUNAS: Coluna<MesLadoALado>[] = [
  { chave: 'mes', titulo: 'Mês', render: (m) => nomeNaLinha(m) },
  {
    chave: 'enviado',
    titulo: 'Enviado',
    numerica: true,
    render: (m) => pedidosEValor(m.enviado.pedidos, m.enviado.valor),
  },
  {
    chave: 'faturado',
    titulo: 'Faturado',
    numerica: true,
    render: (m) => (m.faturado ? pedidosEValor(m.faturado.pedidos, m.faturado.valor) : VAZIO),
  },
  {
    chave: 'diferenca',
    titulo: 'Diferença',
    numerica: true,
    render: (m) => diferencaCurta(m.diferenca),
  },
  {
    chave: 'fonte',
    titulo: 'Faturado por',
    render: (m) => (m.faturadoDoControl.length > 0 ? 'Lista do Control' : 'App'),
  },
];

/** O mês das metades: o de `?lado=` se existir, senão o mais novo. */
function useMesEscolhido(meses: MesLadoALado[]): [MesLadoALado | undefined, (chave: string) => void] {
  const [params, setParams] = useSearchParams();
  const pedido = params.get('lado');
  const escolhido = meses.find((m) => m.chave === pedido) ?? meses[0];
  const escolher = (chave: string) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (chave === meses[0]?.chave) p.delete('lado');
        else p.set('lado', chave);
        return p;
      },
      { replace: true },
    );
  return [escolhido, escolher];
}

export function EnviadoEFaturado({
  enviado,
  faturado,
  diferencas,
  carregandoFaturado,
}: {
  /** A diferença de cada mês, pela chave `AAAA-MM`; `null` enquanto carrega ou se falhou. */
  diferencas: Record<string, Diferenca> | null;
  /** Os meses do enviado, já sem a ponta antiga vazia. */
  enviado: MesDoResumo[];
  /** Os meses do faturado; `null` enquanto carrega ou se a leitura falhou. */
  faturado: MesDoResumo[] | null;
  carregandoFaturado: boolean;
}) {
  const meses = mesesLadoALado(enviado, faturado ?? []).map((x) => ({
    ...x,
    diferenca: diferencas?.[x.chave],
  }));
  const [m, escolher] = useMesEscolhido(meses);
  if (!m) return null;
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-lado-a-lado">
      <div className="grid gap-1">
        <h2 id="resumo-lado-a-lado">Enviado e faturado, lado a lado</h2>
        <p className="yn-muted m-0 text-sm">
          O que saiu no mês e o que foi faturado no mês. A diferença é pedido que saiu e ainda não faturou, ou
          nota de pedido que saiu em outro mês.
        </p>
      </div>
      {meses.length > 1 ? (
        <div className="yn-chips" role="group" aria-label="Mês comparado">
          {meses.map((x) => (
            <button
              key={x.chave}
              type="button"
              className="yn-chip"
              aria-pressed={x.chave === m.chave}
              onClick={() => escolher(x.chave)}
            >
              {nomeNaLinha(x)}
            </button>
          ))}
        </div>
      ) : null}
      {carregandoFaturado ? (
        <Esqueleto variante="kpis" quantidade={2} />
      ) : (
        <div className="mkt-meio-a-meio">
          <Metade
            titulo="Enviado"
            l={m.enviado}
            explicacao="Pedidos que saíram no app (CSP 360), no dia do envio."
            controle={false}
          />
          <Metade
            titulo="Faturado"
            l={m.faturado}
            explicacao={faturado === null ? 'Não deu para carregar o faturado.' : origemDoFaturado(m)}
            controle={m.faturadoDoControl.length > 0}
          />
        </div>
      )}
      {!carregandoFaturado && fraseDaDiferenca(m.diferenca) ? (
        <p className="mkt-diferenca m-0">
          <strong className="font-semibold">Diferença:</strong> {fraseDaDiferenca(m.diferenca)}
        </p>
      ) : null}
      {!carregandoFaturado && meses.length > 1 ? (
        <details className="yn-as-table">
          <summary>Ver todos os meses</summary>
          <Tabela
            colunas={COLUNAS}
            linhas={meses}
            chaveDaLinha={(x) => x.chave}
            empilhar
            legenda="Enviado e faturado de cada mês"
          />
        </details>
      ) : null}
    </section>
  );
}
