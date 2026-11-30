/**
 * Comparar canais: Google (SEO), IA (GEO), site direto e anúncios lado a lado, numa métrica por vez.
 * Só junta o que o mês já traz (visitas do GA4 por canal e origem dos clientes no CRM); nenhuma conta nova.
 */

import { cor, type ApiGa4Channel, type LeadSource } from '@csp-mkt/shared';
import { useSearchParams } from 'react-router-dom';
import type { MesDoResumo } from '../../data/queries/mes-a-mes-api';
import { AsTable } from '../../components/ui';
import { numero, plural, VAZIO } from '../../lib/format';
import { custoSobreTicket, FAIXAS_DE_MERCADO, tomDeMercado, tomDoStatus } from '../../lib/mercado';
import { reais } from './textos';

export type MetricaDoCanal = 'visitas' | 'interessados' | 'clientes' | 'vendas' | 'gasto' | 'custo';

export const METRICAS_DO_CANAL: ReadonlyArray<{
  metrica: MetricaDoCanal;
  rotulo: string;
  dinheiro: boolean;
}> = [
  { metrica: 'clientes', rotulo: 'Clientes novos', dinheiro: false },
  { metrica: 'vendas', rotulo: 'Vendas', dinheiro: true },
  { metrica: 'custo', rotulo: 'Custo por cliente', dinheiro: true },
  { metrica: 'gasto', rotulo: 'Gasto', dinheiro: true },
  { metrica: 'interessados', rotulo: 'Interessados', dinheiro: false },
  { metrica: 'visitas', rotulo: 'Visitas no site', dinheiro: false },
];

interface Canal {
  rotulo: string;
  /** Canal do GA4 que dá as visitas; null quando o canal não passa pelo site. */
  canalDoSite: ApiGa4Channel | null;
  origem: LeadSource;
  pago: boolean;
  /** Só aparece quando teve algum número no mês. */
  opcional: boolean;
}

const CANAIS: readonly Canal[] = [
  { rotulo: 'Google (SEO)', canalDoSite: 'organic_search', origem: 'organic', pago: false, opcional: false },
  { rotulo: 'IA (GEO)', canalDoSite: 'ai_assistant', origem: 'ai_assistant', pago: false, opcional: false },
  { rotulo: 'Site direto', canalDoSite: 'direct', origem: 'site', pago: false, opcional: false },
  {
    rotulo: 'Anúncio Insta',
    canalDoSite: 'paid_social',
    origem: 'meta',
    pago: true,
    opcional: false,
  },
  { rotulo: 'Google Ads', canalDoSite: 'paid_search', origem: 'google', pago: true, opcional: true },
  { rotulo: 'TikTok (anúncios)', canalDoSite: null, origem: 'tiktok', pago: true, opcional: true },
];

export interface LinhaDoCanal {
  rotulo: string;
  origem: LeadSource;
  pago: boolean;
  visitas: number | null;
  interessados: number | null;
  clientes: number | null;
  vendas: number | null;
  /** Centavos; null em canal sem anúncio ou sem leitura do gasto. */
  gasto: number | null;
  custo: number | null;
  /** Quem comprou direto no ERP, sem pedido no app, depois do lead (decisão 0048). */
  compraramNoErp: number | null;
}

/** As linhas da comparação no mês; "null" é sem leitura (aparece "—"), nunca zero inventado. */
export function linhasDaComparacao(m: MesDoResumo): LinhaDoCanal[] {
  return CANAIS.map((c) => {
    const o = m.porOrigem?.find((x) => x.origem === c.origem);
    const doCrm = (valor: number | undefined) => (m.porOrigem === null ? null : (valor ?? 0));
    const visitas =
      c.canalDoSite === null || m.site === null
        ? null
        : (m.site.porCanal.find((x) => x.canal === c.canalDoSite)?.visitas ?? 0);
    return {
      rotulo: c.rotulo,
      origem: c.origem,
      pago: c.pago,
      visitas,
      interessados: doCrm(o?.interessados),
      // A venda do lead feita direto no ERP soma aqui: o cliente novo e o valor do retrato (decisão 0048).
      clientes: doCrm(o ? o.clientesNovos + o.peloErp.clientesNovos : undefined),
      vendas: doCrm(o ? o.valorDosPedidos + o.peloErp.valor : undefined),
      gasto: c.pago ? (o?.investimento ?? null) : null,
      custo: c.pago ? (o?.custoPorClienteNovo ?? null) : null,
      compraramNoErp: doCrm(o?.peloErp.compradores),
    };
  }).filter((l, i) => {
    if (!CANAIS[i]?.opcional) return true;
    return [l.visitas, l.interessados, l.clientes, l.vendas, l.gasto].some((v) => v !== null && v > 0);
  });
}

export function metricaDaUrl(valor: string | null): MetricaDoCanal {
  return METRICAS_DO_CANAL.some((x) => x.metrica === valor) ? (valor as MetricaDoCanal) : 'clientes';
}

export function formatoDaMetrica(metrica: MetricaDoCanal, valor: number | null): string {
  if (valor === null) return VAZIO;
  return METRICAS_DO_CANAL.find((x) => x.metrica === metrica)?.dinheiro ? reais(valor) : numero(valor);
}

/** O que aparece no lugar do número quando não há: canal sem anúncio não tem gasto nem custo. */
export function semValor(linha: LinhaDoCanal, metrica: MetricaDoCanal): string {
  if ((metrica === 'gasto' || metrica === 'custo') && !linha.pago) return 'Sem anúncio';
  if (metrica === 'visitas' && linha.origem === 'tiktok') return 'Fora do site';
  return VAZIO;
}

export function CompararCanais({ m }: { m: MesDoResumo }) {
  const [params, setParams] = useSearchParams();
  const metrica = metricaDaUrl(params.get('comparar'));
  const escolher = (proxima: MetricaDoCanal) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (proxima === 'clientes') p.delete('comparar');
        else p.set('comparar', proxima);
        return p;
      },
      { replace: true },
    );
  if (m.porOrigem === null && m.site === null) return null;
  const linhas = linhasDaComparacao(m);
  // O custo por cliente de cada canal ganha a cor da régua de mercado, contra o valor médio do 1º pedido do mês.
  const tomDoCusto = (custo: number | null) =>
    tomDeMercado(
      'custoSobreTicket',
      custoSobreTicket(custo, m.valorDosPedidosDeClientesNovos, m.pedidosDeClientesNovos),
    );
  const noErp = linhas.reduce((t, l) => t + (l.compraramNoErp ?? 0), 0);
  const valores = linhas.map((l) => l[metrica]).filter((v): v is number => v !== null);
  const teto = valores.length ? Math.max(...valores) : 0;
  const rotuloDaMetrica = METRICAS_DO_CANAL.find((x) => x.metrica === metrica)?.rotulo ?? '';
  return (
    <section className="yn-card mkt-stack min-w-0 grid-cols-[minmax(0,1fr)]" aria-labelledby="resumo-canais">
      <div className="grid gap-1">
        <p className="yn-eyebrow">{m.parcial ? `${m.nome}, até ${m.ateODia}` : m.nome}</p>
        <h2 id="resumo-canais">Comparar canais</h2>
        <p className="yn-muted text-sm">
          De onde vem quem chega e quem compra: busca do Google, assistentes de IA, site direto e anúncios.
        </p>
      </div>
      <div className="yn-chips" role="group" aria-label="Comparar por">
        {METRICAS_DO_CANAL.map((x) => (
          <button
            key={x.metrica}
            type="button"
            className="yn-chip"
            aria-pressed={x.metrica === metrica}
            onClick={() => escolher(x.metrica)}
          >
            {x.rotulo}
          </button>
        ))}
      </div>
      <ul className="yn-bars" aria-label={`${rotuloDaMetrica} por canal`}>
        {linhas.map((l) => {
          const valor = l[metrica];
          return (
            <li
              key={l.origem}
              className="yn-bars__row"
              style={{ ['--value' as string]: valor === null || teto === 0 ? 0 : (valor / teto) * 100 }}
            >
              <span className="yn-bars__label" title={l.rotulo}>
                {l.rotulo}
              </span>
              <span className="yn-bars__track">
                <span className="yn-bars__fill" style={{ background: cor('leadSource', l.origem) }} />
              </span>
              <span
                className={valor === null ? 'yn-bars__value yn-muted' : 'yn-bars__value mkt-tom'}
                data-tone={metrica === 'custo' ? tomDoStatus(tomDoCusto(valor)) : undefined}
              >
                {valor === null ? semValor(l, metrica) : formatoDaMetrica(metrica, valor)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="yn-muted text-xs">
        Visitas vêm do Google Analytics (só Corpo Sensual); interessados, clientes e vendas vêm da origem
        gravada no CRM. Por isso uma linha pode ter visita e nenhum cliente, ou o contrário. Custo por cliente
        só existe onde há anúncio, com a cor da régua do mercado ({FAIXAS_DE_MERCADO.custoSobreTicket.regua}).
        &quot;Anúncio Insta&quot; soma Instagram e Facebook.
        {noErp > 0
          ? ` Inclui ${plural(noErp, 'cliente que comprou', 'clientes que compraram')} direto no ERP, sem pedido no app, depois de chegar pelo canal; de quem já era cliente, o valor não entra porque o ERP só mostra o total.`
          : null}
      </p>
      <AsTable
        legenda="Comparar canais"
        colunas={['Canal', ...METRICAS_DO_CANAL.map((x) => x.rotulo)]}
        linhas={linhas.map((l) => [
          l.rotulo,
          ...METRICAS_DO_CANAL.map((x) =>
            l[x.metrica] === null ? semValor(l, x.metrica) : formatoDaMetrica(x.metrica, l[x.metrica]),
          ),
        ])}
      />
    </section>
  );
}
