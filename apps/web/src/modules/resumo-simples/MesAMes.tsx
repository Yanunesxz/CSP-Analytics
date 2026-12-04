/**
 * O Resumo simples no banco (modo Supabase), mês a mês, pensado para abrir no celular: primeiro o mês corrente em
 * frases e cinco números, depois uma linha por mês (no celular, um cartão por mês) e, em "As duas", o mesmo por marca.
 * Os números vêm prontos de `api.kpi_months`: a tela só escreve (decisão 0034). Nulo é "Sem dados", nunca 0.
 */

import { cor, rotulo, rotuloMarca, type LeadSource } from '@csp-mkt/shared';
import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import type { MesAMes, MesDoResumo, NumerosDoMes, OrigemNoMes } from '../../data/queries/mes-a-mes-api';
import { ROTULO_CANAL_GA4 } from '../../data/queries/seo-geo';
import { PontoDeSerie, Tabela, type Coluna } from '../../components/ui';
import { numero, plural, VAZIO } from '../../lib/format';
import type { Filtros } from '../../lib/url-state';
import {
  FunilDoMes,
  GraficoDosMeses,
  nomeDoVendedor,
  vendedoresNaVenda,
  ProdutosMaisVendidos,
  QuemMaisVendeu,
} from './MaisDoMes';
import { PALAVRAS_DO_PEDIDO, useTipoDaVenda, useTipoDePedido, type TipoDePedido } from './pedido';
import { CompararCanais } from './Canais';
import { classeDoValor, ReguaDeMercado, tomDoNumeroDoMes, ValorDeMercado } from './mercado';
import { marcaDoResumo, porReal, reais } from './textos';

const SEM_DADOS = 'Sem dados';

function contagem(valor: number | null): string {
  return valor === null ? VAZIO : numero(valor);
}

/** As frases do mês corrente, só com o que existe (nada de "R$ 0" para o que não chegou). */
export function frasesDoMes(m: MesDoResumo, tipo: TipoDePedido = 'enviado'): string[] {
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
      (tipo === 'faturado' ? 'Faturaram' : 'Saíram') +
        ` **${plural(m.pedidos, 'pedido', 'pedidos')}**, somando **${reais(m.valorDosPedidos)}**.`,
    );
  if (m.pedidosDeClientesNovos !== null && m.pedidosDeQuemJaComprava !== null && (m.pedidos ?? 0) > 0)
    frases.push(
      `Desses, ${plural(m.pedidosDeClientesNovos, 'foi de cliente novo', 'foram de clientes novos')} ` +
        `(${reais(m.valorDosPedidosDeClientesNovos)}) e ${numero(m.pedidosDeQuemJaComprava)} de quem já comprava ` +
        `(${reais(m.valorDosPedidosDeQuemJaComprava)}).`,
    );
  if (m.anuncios && m.anuncios.valorDosPedidos > 0)
    frases.push(
      `Quem chegou por anúncio comprou **${reais(m.anuncios.valorDosPedidos)}** no mês` +
        (m.anuncios.retorno !== null
          ? `: **${porReal(m.anuncios.retorno)}** para cada R$ 1 gasto (estimado).`
          : ' (estimado).'),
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
  /** A contagem de pedidos que vai embaixo do valor. */
  contagem?: keyof NumerosDoMes;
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
    contagem: 'pedidos',
  },
  {
    chave: 'valorDosPedidosDeClientesNovos',
    titulo: 'Pedidos de clientes novos',
    dinheiro: true,
    explicacao: 'Dos pedidos enviados, os de quem comprou pela primeira vez.',
    contagem: 'pedidosDeClientesNovos',
  },
];

/**
 * De onde vem o faturado do mês (decisão 0054): com a lista do Control, as notas do mês, no dia da nota. A lista não
 * diz o cliente, então o resto do mês segue o que o app sabe.
 */
export function notaDoControl(m: MesDoResumo, tipo: TipoDePedido): string | null {
  if (tipo !== 'faturado' || m.faturadoDoControl.length === 0) return null;
  const marcas = m.faturadoDoControl.map((b) => rotuloMarca(b)).join(' e ');
  return (
    `Faturado de ${marcas} pela lista do Control: as notas do mês, no dia da nota, com o valor da nota. ` +
    'A lista não diz o cliente: clientes novos, origem, vendedor e produto mostram só o que o app sabe.'
  );
}

function NotaDoControl({ m }: { m: MesDoResumo }) {
  const nota = notaDoControl(m, useTipoDePedido());
  return nota ? <p className="yn-muted m-0 text-sm">{nota}</p> : null;
}

/** "Em poucas palavras": o mês corrente em frases. É o primeiro bloco do Resumo, antes do dia a dia e do mês. */
export function EmPoucasPalavrasDoBanco({ r, filtros }: { r: MesAMes; filtros: Filtros }) {
  const tipo = useTipoDePedido();
  const [m] = mesesComDado(r.meses);
  if (!m) return null;
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-mes">
      <div className="grid gap-1">
        <p className="yn-eyebrow">
          {m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome} · {marcaDoResumo(filtros.marca)}
        </p>
        <h2 id="resumo-mes">Em poucas palavras</h2>
      </div>
      <div className="grid gap-2 text-lg">
        {frasesDoMes(m, tipo).map((frase) => (
          <p key={frase} className="m-0">
            <Destaque texto={frase} />
          </p>
        ))}
      </div>
      <NotaDoControl m={m} />
    </section>
  );
}

function NumerosDoMesCorrente({ m }: { m: MesDoResumo }) {
  const tipo = useTipoDePedido();
  return (
    <section aria-labelledby="resumo-numeros-mes">
      <h2 id="resumo-numeros-mes" className="yn-sr-only">
        Os números de {m.nome}
      </h2>
      <div className="mkt-grid-kpis">
        {NUMEROS_DO_MES.map((n) => {
          const valor = m[n.chave];
          const regua = tomDoNumeroDoMes(m, n.chave);
          return (
            <div key={n.chave} className="yn-card yn-kpi">
              <p className="yn-eyebrow">
                {n.chave === 'valorDosPedidos' ? PALAVRAS_DO_PEDIDO[tipo].titulo : n.titulo}
              </p>
              {valor === null ? (
                <p className="yn-kpi__value yn-kpi__value--empty">{SEM_DADOS}</p>
              ) : (
                <p className={classeDoValor(regua)} data-tone={regua?.status}>
                  {n.dinheiro ? reais(valor) : numero(valor)}
                </p>
              )}
              {regua && valor !== null ? <ReguaDeMercado regua={regua} /> : null}
              {n.contagem && valor !== null && m[n.contagem] !== null ? (
                <span className="yn-kpi__delta">{plural(m[n.contagem]!, 'pedido', 'pedidos')}</span>
              ) : null}
              <p className="yn-muted m-0 text-sm">
                {tipo === 'faturado' && n.chave === 'valorDosPedidos'
                  ? m.faturadoDoControl.length > 0
                    ? 'O valor das notas do mês, pela lista do Control.'
                    : 'O valor dos pedidos faturados, no dia em que saíram.'
                  : tipo === 'faturado' && n.chave === 'valorDosPedidosDeClientesNovos'
                    ? 'Dos pedidos faturados, os de quem comprou pela primeira vez.'
                    : n.explicacao}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function nomeNaTabela(m: MesDoResumo): string {
  return m.parcial ? `${m.nomeCurto} (até ${m.ateODia})` : m.nomeCurto;
}

export function temAlgumNumero(n: NumerosDoMes): boolean {
  return [n.investimento, n.interessados, n.clientesNovos, n.pedidos, n.valorDosPedidos].some(
    (v) => v !== null,
  );
}

/** O mês tem algum número acima de zero (gasto, interessados, clientes novos ou pedidos). */
function temMovimento(n: NumerosDoMes): boolean {
  return [n.investimento, n.interessados, n.clientesNovos, n.pedidos, n.valorDosPedidos].some(
    (v) => (v ?? 0) > 0,
  );
}

/**
 * Os meses do mais novo ao mais antigo, sem a ponta antiga zerada ou sem dados (antes de os dados começarem, em
 * agosto de 2026). O mês corrente fica sempre; um mês zerado no meio da série fica, porque zero ali é resultado.
 */
export function mesesComDado(meses: MesDoResumo[]): MesDoResumo[] {
  let fim = meses.length;
  while (fim > 1 && !temMovimento(meses[fim - 1]!)) fim--;
  return meses.slice(0, fim);
}

/** A Meta Ads é por onde vêm os anúncios do Instagram e do Facebook: o nome diz isso a quem não é de marketing. */
export function nomeDaOrigem(origem: LeadSource): string {
  return origem === 'meta' ? 'Instagram e Facebook (Meta Ads)' : rotulo('leadSource', origem);
}

/** A linha do mês fechado: o que mais importa, numa frase curta, só com o que existe. */
export function linhaDoMes(m: MesDoResumo): string {
  const partes: string[] = [];
  if (m.investimento !== null) partes.push(`${reais(m.investimento)} em anúncios`);
  if (m.clientesNovos !== null) partes.push(plural(m.clientesNovos, 'cliente novo', 'clientes novos'));
  if (m.valorDosPedidos !== null) partes.push(`${reais(m.valorDosPedidos)} em pedidos`);
  return partes.length > 0 ? partes.join(' · ') : SEM_DADOS;
}

const OS_NUMEROS: Array<{ chave: keyof NumerosDoMes; titulo: string; dinheiro: boolean }> = [
  { chave: 'investimento', titulo: 'Gastou em anúncios', dinheiro: true },
  { chave: 'interessados', titulo: 'Interessados', dinheiro: false },
  { chave: 'clientesNovos', titulo: 'Clientes novos', dinheiro: false },
  { chave: 'clientesDeAnuncio', titulo: 'Clientes novos de anúncio (pela campanha)', dinheiro: false },
  { chave: 'custoPorClienteNovo', titulo: 'Custo por cliente novo', dinheiro: true },
  { chave: 'pedidos', titulo: 'Pedidos enviados', dinheiro: false },
  { chave: 'valorDosPedidos', titulo: 'Valor dos pedidos', dinheiro: true },
];

function pedidosEValor(pedidos: number | null, valor: number | null): string {
  return pedidos === null ? VAZIO : `${plural(pedidos, 'pedido', 'pedidos')} · ${reais(valor)}`;
}

function NumerosDoMesEmLista({ m }: { m: NumerosDoMes }) {
  const tipo = useTipoDePedido();
  return (
    <dl className="yn-dl yn-dl--rows">
      {OS_NUMEROS.map((n) => {
        const valor = m[n.chave];
        return (
          <div key={n.chave}>
            <dt>{n.chave === 'pedidos' ? PALAVRAS_DO_PEDIDO[tipo].titulo : n.titulo}</dt>
            <dd className={valor === null ? 'yn-muted' : undefined}>
              {valor === null ? VAZIO : n.dinheiro ? reais(valor) : numero(valor)}
            </dd>
          </div>
        );
      })}
      <div>
        <dt>De clientes novos</dt>
        <dd>{pedidosEValor(m.pedidosDeClientesNovos, m.valorDosPedidosDeClientesNovos)}</dd>
      </div>
      <div>
        <dt>De quem já comprava</dt>
        <dd>{pedidosEValor(m.pedidosDeQuemJaComprava, m.valorDosPedidosDeQuemJaComprava)}</dd>
      </div>
    </dl>
  );
}

const COLUNAS_DA_ORIGEM: Coluna<OrigemNoMes>[] = [
  {
    chave: 'origem',
    titulo: 'Origem',
    render: (o) => (
      <span className="inline-flex items-center gap-2">
        <PontoDeSerie cor={cor('leadSource', o.origem)} />
        {nomeDaOrigem(o.origem)}
      </span>
    ),
  },
  { chave: 'interessados', titulo: 'Interessados', numerica: true, render: (o) => numero(o.interessados) },
  { chave: 'novos', titulo: 'Clientes novos', numerica: true, render: (o) => numero(o.clientesNovos) },
  { chave: 'gastou', titulo: 'Gastou', numerica: true, render: (o) => reais(o.investimento) },
  {
    chave: 'custo',
    titulo: 'Custo por cliente',
    numerica: true,
    render: (o) => reais(o.custoPorClienteNovo),
  },
  { chave: 'vendas', titulo: 'Vendas (estimado)', numerica: true, render: (o) => reais(o.valorDosPedidos) },
  {
    chave: 'retorno',
    titulo: 'Retorno por R$ 1',
    numerica: true,
    render: (o) => <ValorDeMercado indicador="retorno" valor={o.retorno} texto={porReal(o.retorno)} />,
  },
];

function DeOndeVieram({ m }: { m: MesDoResumo }) {
  return (
    <div className="mkt-mes__bloco">
      <h4>De onde vieram</h4>
      {m.porOrigem === null ? (
        <p className="yn-muted m-0 text-sm">O CRM ainda não tinha dado neste mês.</p>
      ) : m.porOrigem.length === 0 ? (
        <p className="yn-muted m-0 text-sm">Nenhum interessado nem cliente novo neste mês.</p>
      ) : (
        <>
          <Tabela
            colunas={COLUNAS_DA_ORIGEM}
            linhas={m.porOrigem}
            chaveDaLinha={(o) => o.origem}
            empilhar
            legenda={`De onde vieram os interessados e os clientes novos de ${m.nome}`}
          />
          <p className="yn-muted m-0 text-xs">
            Vendas: o valor dos pedidos do mês (enviados ou faturados, como escolhido no topo) pelos clientes
            que chegaram por aquela origem. É estimado: a origem é a do primeiro contato do cliente no CRM
            (UTM, site de onde veio ou a origem escrita lá). É valor de pedido, não faturado. O gasto, o custo
            e o retorno só existem nos anúncios.
          </p>
        </>
      )}
    </div>
  );
}

function OsAnuncios({ m }: { m: MesDoResumo }) {
  const a = m.anuncios;
  if (a === null) return null;
  const semRastro = (a.investimento ?? 0) > 0 && a.clientesNovos === 0 && a.pedidos === 0;
  return (
    <div className="mkt-mes__bloco">
      <h4>Quanto os anúncios renderam</h4>
      <dl className="yn-dl yn-dl--rows">
        <div>
          <dt>Gastou</dt>
          <dd>{reais(a.investimento)}</dd>
        </div>
        <div>
          <dt>Clientes novos que chegaram por anúncio (estimado)</dt>
          <dd>{numero(a.clientesNovos)}</dd>
        </div>
        <div>
          <dt>Vendas desses clientes (estimado)</dt>
          <dd>{pedidosEValor(a.pedidos, a.valorDosPedidos)}</dd>
        </div>
        <div>
          <dt>Retorno para cada R$ 1 gasto</dt>
          <dd>
            <ValorDeMercado indicador="retorno" valor={a.retorno} texto={porReal(a.retorno)} />
          </dd>
        </div>
      </dl>
      {semRastro ? (
        <div className="yn-alert" data-tone="warning">
          <div>
            <strong className="yn-alert__title">Nenhum cliente do mês veio marcado como de anúncio</strong>
            Para o retorno aparecer, o link do anúncio precisa levar a UTM até o site e o CRM precisa guardar
            a origem do negócio. Enquanto isso, o retorno fica zerado mesmo com venda.
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OSite({ m }: { m: MesDoResumo }) {
  const doSite = m.porOrigem?.find((o) => o.origem === 'site') ?? null;
  return (
    <div className="mkt-mes__bloco">
      <h4>Site</h4>
      {m.site === null ? (
        <p className="yn-muted m-0 text-sm">O Google Analytics ainda não tinha dado neste mês.</p>
      ) : (
        <>
          <p className="m-0">
            <strong className="font-bold">{plural(m.site.visitas, 'visita', 'visitas')}</strong> no site no
            mês.
          </p>
          {doSite ? (
            <p className="m-0">
              Quem chegou pelo site comprou{' '}
              <strong className="font-bold">{reais(doSite.valorDosPedidos)}</strong> (estimado), com{' '}
              {plural(doSite.clientesNovos, 'cliente novo', 'clientes novos')}. O site não tem gasto de
              anúncio: o Google Ads aparece na linha do Google.
            </p>
          ) : null}
          {m.site.porCanal.length > 0 ? (
            <dl className="yn-dl yn-dl--rows">
              {m.site.porCanal.map((c) => (
                <div key={c.canal}>
                  <dt>
                    {c.canal === 'organic_social'
                      ? 'Redes sociais (Instagram e outras)'
                      : ROTULO_CANAL_GA4[c.canal]}
                  </dt>
                  <dd>{numero(c.visitas)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </>
      )}
    </div>
  );
}

function OsVendedores({ m }: { m: MesDoResumo }) {
  const tipo = useTipoDaVenda();
  const lista = vendedoresNaVenda(m.vendedores ?? [], tipo)
    .filter((v) => v.tipo !== 'none' && v.pedidos > 0)
    .slice(0, 5);
  if (lista.length === 0) return null;
  return (
    <div className="mkt-mes__bloco">
      <h4>Quem mais vendeu ({tipo === 'faturado' ? 'faturado' : 'enviado'})</h4>
      <dl className="yn-dl yn-dl--rows">
        {lista.map((v) => (
          <div key={v.codigo ?? 'sem'}>
            <dt>
              {nomeDoVendedor(v)}{' '}
              <span className="yn-muted text-xs">
                {v.tipo === 'internal_seller' ? 'interna' : 'representante'}
              </span>
            </dt>
            <dd>{pedidosEValor(v.pedidos, v.valorDosPedidos)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function OsProdutos({ m }: { m: MesDoResumo }) {
  const lista = m.produtos?.slice(0, 5) ?? [];
  if (lista.length === 0) return null;
  return (
    <div className="mkt-mes__bloco">
      <h4>Produtos mais vendidos</h4>
      <dl className="yn-dl yn-dl--rows">
        {lista.map((p) => (
          <div key={p.codigo}>
            <dt>{p.nome}</dt>
            <dd>{reais(p.valor)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type LinhaDaMarca = MesDoResumo['porMarca'][number];

const COLUNAS_DA_MARCA: Coluna<LinhaDaMarca>[] = [
  {
    chave: 'marca',
    titulo: 'Marca',
    render: (l) => (
      <span className="inline-flex items-center gap-2">
        <PontoDeSerie cor={cor('brand', l.marca)} />
        {rotulo('brand', l.marca)}
      </span>
    ),
  },
  { chave: 'gastou', titulo: 'Gastou', numerica: true, render: (l) => reais(l.investimento) },
  { chave: 'novos', titulo: 'Clientes novos', numerica: true, render: (l) => contagem(l.clientesNovos) },
  { chave: 'pedidos', titulo: 'Pedidos', numerica: true, render: (l) => contagem(l.pedidos) },
  { chave: 'valor', titulo: 'Valor dos pedidos', numerica: true, render: (l) => reais(l.valorDosPedidos) },
];

function PorMarca({ m }: { m: MesDoResumo }) {
  // A marca sem nenhum número no mês (nem gasto, nem CRM) só ocuparia a tela do celular com "—".
  const linhas = m.porMarca.filter((b) => temAlgumNumero(b));
  if (linhas.length === 0) return null;
  return (
    <div className="mkt-mes__bloco">
      <h4>Por marca</h4>
      <Tabela
        colunas={COLUNAS_DA_MARCA}
        linhas={linhas}
        chaveDaLinha={(l) => l.marca}
        empilhar
        legenda={`Cada marca em ${m.nome}`}
      />
      <p className="yn-muted m-0 text-xs">
        Aqui o cliente novo é o da marca: quem já comprava da outra marca conta como novo nesta.
      </p>
    </div>
  );
}

function OsMeses({ meses }: { meses: MesDoResumo[] }) {
  const [params, setParams] = useSearchParams();
  const aberto = params.get('mes');
  const alternar = (chave: string, abrir: boolean) => {
    if (abrir === (aberto === chave)) return;
    setParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        if (abrir) proximo.set('mes', chave);
        else proximo.delete('mes');
        return proximo;
      },
      { replace: true },
    );
  };
  return (
    <section className="mkt-stack" aria-labelledby="resumo-meses">
      <div className="grid gap-1">
        <h2 id="resumo-meses">Mês a mês</h2>
        <p className="yn-muted m-0 text-sm">
          Toque num mês para ver de onde vieram os clientes, o site e cada marca. "—" quer dizer que aquela
          fonte ainda não tinha dado no mês.
        </p>
      </div>
      <div className="mkt-meses">
        {meses.map((m) => (
          <details
            key={m.chave}
            className="yn-card mkt-mes"
            open={aberto === m.chave}
            onToggle={(e) => alternar(m.chave, e.currentTarget.open)}
          >
            <summary>
              <span className="mkt-mes__titulo">
                <strong>{nomeNaTabela(m)}</strong>
                <span className="yn-muted text-sm">{linhaDoMes(m)}</span>
              </span>
              <ChevronDown className="mkt-mes__seta" strokeWidth={1.75} aria-hidden="true" />
            </summary>
            <div className="yn-container mkt-mes__corpo">
              <NumerosDoMesEmLista m={m} />
              <NotaDoControl m={m} />
              <OsAnuncios m={m} />
              <DeOndeVieram m={m} />
              <OSite m={m} />
              <OsVendedores m={m} />
              <OsProdutos m={m} />
              <PorMarca m={m} />
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

/** O que aparece em "Ver: Mês": os números do mês corrente, o gráfico, o funil, os canais, quem vendeu e mês a mês. */
export function MesAMesDoBanco({ r }: { r: MesAMes }) {
  const meses = mesesComDado(r.meses);
  const [corrente] = meses;
  return (
    <>
      {corrente ? <NumerosDoMesCorrente m={corrente} /> : null}
      <GraficoDosMeses meses={meses} />
      {corrente ? <FunilDoMes m={corrente} /> : null}
      {corrente ? <CompararCanais m={corrente} /> : null}
      {corrente ? <QuemMaisVendeu m={corrente} /> : null}
      {corrente ? <ProdutosMaisVendidos m={corrente} /> : null}
      <OsMeses meses={meses} />
    </>
  );
}
