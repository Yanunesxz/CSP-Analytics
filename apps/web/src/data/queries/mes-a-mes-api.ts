/**
 * O Resumo simples mês a mês, a partir de `api.kpi_months` (modo Supabase). Pura, com teste em `mes-a-mes-api.test.ts`:
 * só muda o formato e escreve o nome do mês; nunca soma, conta ou divide (decisão 0034; o banco faz a conta).
 */

import type {
  ApiGa4Channel,
  ApiKpiMonthNumbers,
  ApiKpiMonths,
  ApiKpiMonthsCompare,
  ApiSellerKind,
  Brand,
  LeadSource,
} from '@csp-mkt/shared';

export interface NumerosDoMes {
  investimento: number | null;
  interessados: number | null;
  clientesNovos: number | null;
  clientesDeAnuncio: number | null;
  custoPorClienteNovo: number | null;
  pedidos: number | null;
  valorDosPedidos: number | null;
  pedidosDeClientesNovos: number | null;
  valorDosPedidosDeClientesNovos: number | null;
  pedidosDeQuemJaComprava: number | null;
  valorDosPedidosDeQuemJaComprava: number | null;
}

export interface MesDoResumo extends NumerosDoMes {
  /** `AAAA-MM` */
  chave: string;
  /** "novembro de 2026" */
  nome: string;
  /** "nov/2026" */
  nomeCurto: string;
  /** O mês corrente, ainda aberto: os números vão até `ateODia`. */
  parcial: boolean;
  /** "30/11" */
  ateODia: string;
  porMarca: Array<NumerosDoMes & { marca: Brand }>;
  /** De onde vieram; `null` = "Sem dados" (antes do CSP 360). */
  porOrigem: OrigemNoMes[] | null;
  /** Visitas do site; `null` = "Sem dados" (sem GA4 no mês). */
  site: { visitas: number; porCanal: Array<{ canal: ApiGa4Channel; visitas: number }> } | null;
  /** Os anúncios somados; `null` = "Sem dados". */
  anuncios: {
    investimento: number | null;
    pedidos: number;
    valorDosPedidos: number;
    clientesNovos: number;
    retorno: number | null;
  } | null;
  /** Quem mais vendeu; `null` = "Sem dados" (antes do CSP 360). */
  vendedores: VendedorNoMes[] | null;
  /** O que mais saiu; `null` = "Sem dados" (antes do CSP 360). */
  produtos: ProdutoNoMes[] | null;
  /** No faturado, as marcas cujo mês veio da lista do Control, pelo dia da nota (decisão 0054); vazio = pelo app. */
  faturadoDoControl: Brand[];
  /** Taxas aproximadas: interessados por visita e clientes novos por interessado (0 a 1). */
  funil: { interessadosPorVisita: number | null; clientesPorInteressado: number | null };
}

export interface VendedorNoMes {
  /** `REP-0001`; nulo nos pedidos sem vendedor. */
  codigo: string | null;
  /** O nome que o dono deu em Configurações; vale antes do nome do CRM. */
  apelido: string | null;
  /** O nome da pessoa no CSP 360 (decisão 0047). */
  nomeNoCrm: string | null;
  tipo: ApiSellerKind;
  pedidos: number;
  valorDosPedidos: number;
  pedidosDeClientesNovos: number;
  /** Os mesmos números só dos faturados. */
  faturado: { pedidos: number; valorDosPedidos: number; pedidosDeClientesNovos: number };
}

export interface ProdutoNoMes {
  codigo: string;
  nome: string;
  quantidade: number;
  pedidos: number;
  valor: number;
}

export interface OrigemNoMes {
  origem: LeadSource;
  interessados: number;
  clientesNovos: number;
  clientesDeAnuncio: number;
  investimento: number | null;
  custoPorClienteNovo: number | null;
  pedidos: number;
  valorDosPedidos: number;
  /** Valor dos pedidos ÷ gasto (R$ de pedido por R$ gasto); só nas origens pagas. */
  retorno: number | null;
  /** Venda do lead feita direto no ERP, sem pedido no app (decisão 0048). */
  peloErp: { compradores: number; clientesNovos: number; valor: number };
}

export interface MesAMes {
  meses: MesDoResumo[];
}

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** `2026-11` → "novembro de 2026" e "nov/2026", sem passar por Date (nada de fuso). */
export function nomeDoMes(chave: string): { nome: string; nomeCurto: string } {
  const [ano, mes] = chave.split('-');
  const nome = MESES[Number(mes) - 1] ?? chave;
  return { nome: `${nome} de ${ano}`, nomeCurto: `${nome.slice(0, 3)}/${ano}` };
}

/** `2026-11-30` → "30/11" */
function diaEMes(data: string): string {
  const [, mes, dia] = data.split('-');
  return `${dia}/${mes}`;
}

function numeros(n: ApiKpiMonthNumbers): NumerosDoMes {
  return {
    investimento: n.investment_cents,
    interessados: n.leads,
    clientesNovos: n.new_customers,
    clientesDeAnuncio: n.attributed_new_customers,
    custoPorClienteNovo: n.cost_per_new_customer_cents,
    pedidos: n.orders,
    valorDosPedidos: n.orders_total_cents,
    pedidosDeClientesNovos: n.new_customer_orders,
    valorDosPedidosDeClientesNovos: n.new_customer_orders_cents,
    pedidosDeQuemJaComprava: n.returning_orders,
    valorDosPedidosDeQuemJaComprava: n.returning_orders_cents,
  };
}

export function mesAMesDaApi(r: ApiKpiMonths): MesAMes {
  return {
    meses: r.months.map((m) => ({
      ...numeros(m),
      chave: m.month,
      ...nomeDoMes(m.month),
      parcial: m.is_partial,
      ateODia: diaEMes(m.to),
      porMarca: m.by_brand.map((b) => ({ ...numeros(b), marca: b.brand })),
      porOrigem:
        m.by_origin?.map((o) => ({
          origem: o.origin,
          interessados: o.leads,
          clientesNovos: o.new_customers,
          clientesDeAnuncio: o.attributed_new_customers,
          investimento: o.investment_cents,
          custoPorClienteNovo: o.cost_per_new_customer_cents,
          pedidos: o.orders,
          valorDosPedidos: o.orders_total_cents,
          retorno: o.return_on_ad_spend,
          peloErp: {
            compradores: o.erp_buyers ?? 0,
            clientesNovos: o.erp_new_customers ?? 0,
            valor: o.erp_total_cents ?? 0,
          },
        })) ?? null,
      anuncios: m.ads
        ? {
            investimento: m.ads.investment_cents,
            pedidos: m.ads.orders,
            valorDosPedidos: m.ads.orders_total_cents,
            clientesNovos: m.ads.new_customers,
            retorno: m.ads.return_on_ad_spend,
          }
        : null,
      site: m.site
        ? {
            visitas: m.site.sessions,
            porCanal: m.site.by_channel.map((c) => ({ canal: c.channel, visitas: c.sessions })),
          }
        : null,
      vendedores:
        m.by_seller?.map((v) => ({
          codigo: v.code,
          apelido: v.nickname,
          nomeNoCrm: v.name,
          tipo: v.kind,
          pedidos: v.orders,
          valorDosPedidos: v.orders_total_cents,
          pedidosDeClientesNovos: v.new_customer_orders,
          faturado: {
            pedidos: v.invoiced_orders,
            valorDosPedidos: v.invoiced_total_cents,
            pedidosDeClientesNovos: v.invoiced_new_customer_orders,
          },
        })) ?? null,
      produtos:
        m.by_product?.map((p) => ({
          codigo: p.code,
          nome: p.name,
          quantidade: p.quantity,
          pedidos: p.orders,
          valor: p.total_cents,
        })) ?? null,
      faturadoDoControl: m.invoiced_control_brands ?? [],
      funil: {
        interessadosPorVisita: m.funnel?.lead_rate ?? null,
        clientesPorInteressado: m.funnel?.new_customer_rate ?? null,
      },
    })),
  };
}

/** A diferença faturado − enviado de cada mês, feita no banco (`api.kpi_months_compare`), pela chave `AAAA-MM`. */
export interface DiferencasDosMeses {
  porMes: Record<string, { pedidos: number | null; valor: number | null }>;
}

export function diferencasDaApi(r: ApiKpiMonthsCompare): DiferencasDosMeses {
  return {
    porMes: Object.fromEntries(
      r.months.map((m) => [m.month, { pedidos: m.difference_orders, valor: m.difference_cents }]),
    ),
  };
}
