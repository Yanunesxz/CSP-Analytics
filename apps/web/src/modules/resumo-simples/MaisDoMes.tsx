/**
 * O que o Resumo mês a mês mostra além das frases: a marca no topo (fácil de trocar no celular), o gráfico de meses, o
 * funil do mês e quem mais vendeu. A tela só escreve: os números e as taxas vêm prontos de `api.kpi_months`
 * (decisão 0034); aqui só se escolhe o que desenhar.
 */

import { rotulo } from '@csp-mkt/shared';
import { useSearchParams } from 'react-router-dom';
import type { MesDoResumo, ProdutoNoMes, VendedorNoMes } from '../../data/queries/mes-a-mes-api';
import { GraficoColunas, type ColunaDoGrafico } from '../../components/ui';
import { numero, plural, VAZIO } from '../../lib/format';
import { useFiltros, type Marca } from '../../lib/url-state';
import {
  PALAVRAS_DO_PEDIDO,
  SeletorDaVenda,
  useTipoDaVenda,
  useTipoDePedido,
  type TipoDePedido,
} from './pedido';
import { FAIXAS_DE_MERCADO, tomDeMercado, tomDoStatus, type TomDeMercado } from '../../lib/mercado';
import { reais } from './textos';

const PALAVRA_DO_TOM = { bom: 'bom', atencao: 'atenção', ruim: 'ruim' } as const;

/* ---------- Marca ---------- */

const MARCAS: Array<{ marca: Marca; rotulo: string }> = [
  { marca: 'todas', rotulo: 'As duas' },
  { marca: 'cs', rotulo: rotulo('brand', 'cs') },
  { marca: 'plumene', rotulo: rotulo('brand', 'plumene') },
];

/** A marca no topo do Resumo: a mesma de `?marca=` e do menu, mas à mão no celular, sem abrir a gaveta. */
export function SeletorDeMarca() {
  const { filtros, definir } = useFiltros();
  return (
    <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="Marca">
      {MARCAS.map((m) => (
        <button
          key={m.marca}
          type="button"
          aria-pressed={filtros.marca === m.marca}
          onClick={() => definir({ marca: m.marca })}
        >
          {m.rotulo}
        </button>
      ))}
    </div>
  );
}

/* ---------- Gráfico mês a mês ---------- */

export type SerieDoGrafico = 'gasto' | 'novos' | 'pedidos';

const SERIES: Array<{ serie: SerieDoGrafico; rotulo: string; descricao: string }> = [
  { serie: 'gasto', rotulo: 'Gasto', descricao: 'O que foi pago às plataformas de anúncio em cada mês.' },
  { serie: 'novos', rotulo: 'Clientes novos', descricao: 'Quem fez o primeiro pedido em cada mês.' },
  {
    serie: 'pedidos',
    rotulo: 'Valor dos pedidos',
    descricao: 'O valor dos pedidos em cada mês, enviados ou faturados, como escolhido no topo.',
  },
];

function serieDaUrl(valor: string | null): SerieDoGrafico {
  return valor === 'novos' || valor === 'pedidos' ? valor : 'gasto';
}

/** As colunas do gráfico, do mês mais antigo ao mais novo; o mês aberto fica apagado (ainda não fechou). */
export function colunasDoGrafico(meses: MesDoResumo[], serie: SerieDoGrafico): ColunaDoGrafico[] {
  return [...meses].reverse().map((m) => ({
    rotulo: m.nomeCurto.split('/')[0] ?? m.nomeCurto,
    valor: serie === 'gasto' ? m.investimento : serie === 'novos' ? m.clientesNovos : m.valorDosPedidos,
    tom: m.parcial ? 'muted' : undefined,
  }));
}

export function GraficoDosMeses({ meses }: { meses: MesDoResumo[] }) {
  const [params, setParams] = useSearchParams();
  const serie = serieDaUrl(params.get('grafico'));
  const escolhida = SERIES.find((s) => s.serie === serie) ?? SERIES[0]!;
  const escolher = (proxima: SerieDoGrafico) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (proxima === 'gasto') p.delete('grafico');
        else p.set('grafico', proxima);
        return p;
      },
      { replace: true },
    );
  if (meses.length < 2) return null;
  return (
    <section className="mkt-stack" aria-label="Gráfico mês a mês">
      <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="O que mostrar no gráfico">
        {SERIES.map((s) => (
          <button
            key={s.serie}
            type="button"
            aria-pressed={s.serie === serie}
            onClick={() => escolher(s.serie)}
          >
            {s.rotulo}
          </button>
        ))}
      </div>
      <GraficoColunas
        titulo={`${escolhida.rotulo} mês a mês`}
        descricao={`${escolhida.descricao} O mês atual aparece mais claro: ainda não fechou.`}
        colunas={colunasDoGrafico(meses, serie)}
        formato={serie === 'novos' ? (v) => numero(v) : (v) => reais(v)}
        rotuloValor={escolhida.rotulo}
        altura={140}
      />
    </section>
  );
}

/* ---------- Funil do mês ---------- */

/** `0.1` → "10 de cada 100"; abaixo de 1 em 100, com uma casa ("0,5 de cada 100"). */
export function deCada100(taxa: number | null): string {
  if (taxa === null) return VAZIO;
  const em100 = taxa * 100;
  return `${numero(em100, em100 > 0 && em100 < 1 ? 1 : 0)} de cada 100`;
}

export interface EtapaDoFunil {
  titulo: string;
  meta: string | null;
  /** A cor da taxa pela régua de mercado (lib/mercado.ts). */
  tom?: TomDeMercado;
}

/** As etapas do funil, só com o que existe; sem base nenhuma, vazio. */
export function etapasDoFunil(m: MesDoResumo, tipo: TipoDePedido = 'enviado'): EtapaDoFunil[] {
  const etapas: EtapaDoFunil[] = [];
  if (m.site)
    etapas.push({ titulo: plural(m.site.visitas, 'visita no site', 'visitas no site'), meta: null });
  if (m.interessados !== null)
    etapas.push({
      titulo: plural(m.interessados, 'interessado', 'interessados'),
      meta:
        m.funil.interessadosPorVisita !== null
          ? `${deCada100(m.funil.interessadosPorVisita)} visitas (aproximado)`
          : null,
      tom: tomDeMercado('interessadosPorVisita', m.funil.interessadosPorVisita),
    });
  if (m.clientesNovos !== null)
    etapas.push({
      titulo: plural(m.clientesNovos, 'cliente novo', 'clientes novos'),
      meta:
        m.funil.clientesPorInteressado !== null
          ? `${deCada100(m.funil.clientesPorInteressado)} interessados (aproximado)`
          : null,
      tom: tomDeMercado('clientesPorInteressado', m.funil.clientesPorInteressado),
    });
  if (m.pedidos !== null)
    etapas.push({
      titulo: plural(m.pedidos, PALAVRAS_DO_PEDIDO[tipo].um, PALAVRAS_DO_PEDIDO[tipo].varios),
      meta: m.valorDosPedidos !== null ? reais(m.valorDosPedidos) : null,
    });
  return etapas;
}

export function FunilDoMes({ m }: { m: MesDoResumo }) {
  const etapas = etapasDoFunil(m, useTipoDePedido());
  if (etapas.length < 2) return null;
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-funil">
      <div className="grid gap-1">
        <p className="yn-eyebrow">{m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome}</p>
        <h2 id="resumo-funil">Do site ao pedido</h2>
      </div>
      <ol className="yn-steps">
        {etapas.map((e) => (
          <li key={e.titulo} className="yn-step" data-state="done">
            <span className="yn-step__dot" />
            <div>
              <p className="yn-step__title">{e.titulo}</p>
              {e.meta ? (
                <p className="yn-step__meta mkt-tom" data-tone={tomDoStatus(e.tom ?? null)}>
                  {e.meta}
                  {e.tom ? ` · ${PALAVRA_DO_TOM[e.tom]}` : ''}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <p className="yn-muted m-0 text-xs">
        Aproximado: conta o que aconteceu no mês, não a mesma pessoa passo a passo. Interessado também chega
        pelo WhatsApp e por indicação, sem passar pelo site. Cor pela régua do mercado: visita que vira
        interessado,
        {` ${FAIXAS_DE_MERCADO.interessadosPorVisita.regua}`}; interessado que vira cliente,
        {` ${FAIXAS_DE_MERCADO.clientesPorInteressado.regua}`}.
      </p>
    </section>
  );
}

/* ---------- Quem mais vendeu ---------- */

export type FiltroDeVendedor = 'todos' | 'internas' | 'representantes';

const FILTROS_DE_VENDEDOR: Array<{ filtro: FiltroDeVendedor; rotulo: string }> = [
  { filtro: 'todos', rotulo: 'Todos' },
  { filtro: 'internas', rotulo: 'Internas' },
  { filtro: 'representantes', rotulo: 'Representantes' },
];

function filtroDaUrl(valor: string | null): FiltroDeVendedor {
  return valor === 'internas' || valor === 'representantes' ? valor : 'todos';
}

/** O apelido que o dono deu, senão o nome no CRM, senão o código. */
export function nomeDoVendedor(v: VendedorNoMes): string {
  return v.apelido ?? v.nomeNoCrm ?? v.codigo ?? 'Sem vendedor';
}

/**
 * Os vendedores com os números do tipo escolhido no card: no faturado, troca pelos faturados e reordena pelo valor
 * (o banco manda na ordem do enviado). Só escolhe e ordena o que veio pronto; nada é somado aqui.
 */
export function vendedoresNaVenda(vendedores: VendedorNoMes[], tipo: TipoDePedido): VendedorNoMes[] {
  if (tipo === 'enviado') return vendedores;
  return vendedores
    .map((v) => ({ ...v, ...v.faturado }))
    .sort((a, b) => b.valorDosPedidos - a.valorDosPedidos || (a.codigo ?? '').localeCompare(b.codigo ?? ''));
}

/**
 * Os vendedores do filtro, na ordem do banco (por valor); os pedidos sem vendedor ficam fora do ranking.
 * Fechada, a lista mostra os 5 primeiros: em Internas a equipe toda, com zero quem não vendeu; em Todos e
 * Representantes, só quem vendeu. "Ver todos" mostra todo vendedor ativo do filtro, inclusive com zero.
 */
export function vendedoresDoFiltro(
  vendedores: VendedorNoMes[],
  filtro: FiltroDeVendedor,
  verTodos = false,
): VendedorNoMes[] {
  const doTipo = vendedores.filter((v) =>
    filtro === 'internas'
      ? v.tipo === 'internal_seller'
      : filtro === 'representantes'
        ? v.tipo === 'field_rep'
        : v.tipo !== 'none',
  );
  if (verTodos) return doTipo;
  return doTipo.filter((v) => filtro === 'internas' || v.pedidos > 0).slice(0, 5);
}

const TIPO_DO_VENDEDOR: Record<VendedorNoMes['tipo'], string> = {
  internal_seller: 'Vendedora interna',
  field_rep: 'Representante',
  none: 'Sem vendedor',
};

export function QuemMaisVendeu({ m }: { m: MesDoResumo }) {
  const [params, setParams] = useSearchParams();
  const filtro = filtroDaUrl(params.get('vendedor'));
  const verTodos = params.get('vendedores') === 'todos';
  const tipo = useTipoDaVenda();
  const mudar = (chave: string, valor: string | null) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (valor === null) p.delete(chave);
        else p.set(chave, valor);
        return p;
      },
      { replace: true },
    );
  const escolher = (proximo: FiltroDeVendedor) => mudar('vendedor', proximo === 'todos' ? null : proximo);
  if (m.vendedores === null) return null;
  const vendedores = vendedoresNaVenda(m.vendedores, tipo);
  const lista = vendedoresDoFiltro(vendedores, filtro, verTodos);
  const total = vendedoresDoFiltro(vendedores, filtro, true).length;
  const fechada = vendedoresDoFiltro(vendedores, filtro).length;
  const sem = filtro === 'todos' ? vendedores.find((v) => v.tipo === 'none' && v.pedidos > 0) : undefined;
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-vendedores">
      <div className="grid gap-1">
        <p className="yn-eyebrow">{m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome}</p>
        <h2 id="resumo-vendedores">Quem mais vendeu</h2>
      </div>
      <SeletorDaVenda />
      <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="Tipo de vendedor">
        {FILTROS_DE_VENDEDOR.map((f) => (
          <button
            key={f.filtro}
            type="button"
            aria-pressed={f.filtro === filtro}
            onClick={() => escolher(f.filtro)}
          >
            {f.rotulo}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="yn-muted m-0 text-sm">
          Nenhum {PALAVRAS_DO_PEDIDO[tipo].um} deste tipo de vendedor no mês.
        </p>
      ) : (
        <ol className="yn-ranking mkt-vendedores">
          {lista.map((v) => (
            <li key={v.codigo ?? 'sem'}>
              <span className="mkt-vendedores__nome">
                <span className="yn-ranking__name">{nomeDoVendedor(v)}</span>
                <span className="yn-muted text-xs">
                  {TIPO_DO_VENDEDOR[v.tipo]}
                  {(v.apelido ?? v.nomeNoCrm) && v.codigo ? ` · ${v.codigo}` : ''} ·{' '}
                  {plural(v.pedidos, 'pedido', 'pedidos')}
                  {v.pedidosDeClientesNovos > 0
                    ? `, ${plural(v.pedidosDeClientesNovos, 'de cliente novo', 'de clientes novos')}`
                    : ''}
                </span>
              </span>
              <span className="yn-ranking__value">{reais(v.valorDosPedidos)}</span>
            </li>
          ))}
        </ol>
      )}
      {total > fechada ? (
        <button
          type="button"
          className="yn-btn yn-btn--secondary yn-btn--sm justify-self-start"
          aria-expanded={verTodos}
          onClick={() => mudar('vendedores', verTodos ? null : 'todos')}
        >
          {verTodos ? 'Ver só os primeiros' : `Ver todos (${total})`}
        </button>
      ) : null}
      {sem ? (
        <p className="yn-muted m-0 text-sm">
          Sem vendedor do app no pedido: {plural(sem.pedidos, 'pedido', 'pedidos')},{' '}
          {reais(sem.valorDosPedidos)}.
        </p>
      ) : null}
      <p className="yn-muted m-0 text-xs">
        {PALAVRAS_DO_PEDIDO[tipo].aviso} Vendedora interna é quem tem esse papel no CRM (aparece mesmo sem
        venda no mês); o resto é representante. O nome vem do CRM, ou o que você deu em Configurações; sem
        nenhum, aparece o código.
      </p>
    </section>
  );
}

/* ---------- O que mais saiu ---------- */

/** "3 unidades em 2 pedidos"; quantidade quebrada (metro, quilo) com até 3 casas. */
export function quantidadeDoProduto(p: ProdutoNoMes): string {
  const inteira = Number.isInteger(p.quantidade);
  const qtd = inteira
    ? plural(p.quantidade, 'unidade', 'unidades')
    : `${numero(p.quantidade, 3).replace(/,?0+$/, '')} unidades`;
  return `${qtd} em ${plural(p.pedidos, 'pedido', 'pedidos')}`;
}

export function ProdutosMaisVendidos({ m }: { m: MesDoResumo }) {
  const tipo = useTipoDePedido();
  if (m.produtos === null) return null;
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-produtos">
      <div className="grid gap-1">
        <p className="yn-eyebrow">{m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome}</p>
        <h2 id="resumo-produtos">Produtos mais vendidos</h2>
      </div>
      {m.produtos.length === 0 ? (
        <p className="yn-muted m-0 text-sm">
          Os itens dos pedidos chegam na próxima leitura completa do CRM, de madrugada.
        </p>
      ) : (
        <ol className="yn-ranking mkt-vendedores">
          {m.produtos.map((p) => (
            <li key={p.codigo}>
              <span className="mkt-vendedores__nome">
                <span className="yn-ranking__name">{p.nome}</span>
                <span className="yn-muted text-xs">
                  {p.codigo} · {quantidadeDoProduto(p)}
                </span>
              </span>
              <span className="yn-ranking__value">{reais(p.valor)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="yn-muted m-0 text-xs">
        Valor dos itens nos {PALAVRAS_DO_PEDIDO[tipo].varios} do mês
        {tipo === 'faturado' ? ' (em ajuste no app)' : ', não faturado'}. Item digitado à mão, fora do
        cadastro de produtos, não entra.
      </p>
    </section>
  );
}
