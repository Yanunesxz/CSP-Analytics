/**
 * A tela "Vendas do mês" (/vendas), a partir de `api.kpi_month_sales` (modo Supabase). Pura, com teste em
 * `vendas-do-mes-api.test.ts`: só muda o formato; os totais vêm do banco (decisão 0034).
 */

import type { ApiMonthSales, ApiSellerKind, Brand, LeadSource } from '@csp-mkt/shared';

export type TipoDaVenda = 'enviado' | 'faturado';

export interface VendaDoMes {
  chave: string;
  /** `AAAA-MM-DD`: o dia do envio ou, na nota do Control, o dia da nota. */
  dia: string;
  fonte: 'app' | 'control';
  /** Número do pedido no ERP (só na nota do Control). */
  numeroDoPedido: string | null;
  marca: Brand;
  /** Código do cliente no CSP 360. */
  cliente: string | null;
  /** Nulo: não se sabe (nota do Control). */
  clienteNovo: boolean | null;
  origem: LeadSource | null;
  vendedor: {
    codigo: string;
    apelido: string | null;
    nomeNoCrm: string | null;
    tipo: Exclude<ApiSellerKind, 'none'>;
  } | null;
  valor: number;
  pecas: number | null;
  faturado: boolean;
}

export interface TotaisDoMes {
  pedidos: number;
  valor: number;
  /** Nulo = "Sem dados" (mês com nota do Control). */
  deClientesNovos: number | null;
  valorDeClientesNovos: number | null;
  faturados: number;
  valorFaturado: number;
}

export interface VendasDoMes {
  /** `AAAA-MM` */
  mes: string;
  meses: string[];
  /** O mês ainda não acabou. */
  parcial: boolean;
  tipo: TipoDaVenda;
  /** Marcas cujo faturado do mês veio da lista do Control (decisão 0054). */
  marcasDoControl: Brand[];
  /** Nulo = "Sem dados" (o CSP 360 ainda não foi lido). */
  totais: TotaisDoMes | null;
  vendas: VendaDoMes[] | null;
}

/** O nome que aparece: o apelido do dono, senão o nome do CRM, senão o código (decisões 0046 e 0047). */
export function nomeDoVendedor(v: VendaDoMes['vendedor']): string {
  if (!v) return 'Sem vendedor';
  return v.apelido ?? v.nomeNoCrm ?? v.codigo;
}

export function vendasDaApi(r: ApiMonthSales): VendasDoMes {
  return {
    mes: r.month,
    meses: r.months,
    parcial: r.is_partial,
    tipo: r.order_kind === 'invoiced' ? 'faturado' : 'enviado',
    marcasDoControl: r.control_brands,
    totais: r.totals && {
      pedidos: r.totals.orders,
      valor: r.totals.total_cents,
      deClientesNovos: r.totals.new_customer_orders,
      valorDeClientesNovos: r.totals.new_customer_total_cents,
      faturados: r.totals.invoiced_orders,
      valorFaturado: r.totals.invoiced_total_cents,
    },
    vendas:
      r.orders?.map((p, i) => ({
        // O banco não manda o id do pedido: a posição na lista, que vem sempre na mesma ordem, faz a chave.
        chave: `${p.day}-${p.order_number ?? p.customer_code ?? ''}-${i}`,
        dia: p.day,
        fonte: p.source,
        numeroDoPedido: p.order_number,
        marca: p.brand,
        cliente: p.customer_code,
        clienteNovo: p.is_new_customer,
        origem: p.origin,
        vendedor: p.seller && {
          codigo: p.seller.code,
          apelido: p.seller.nickname,
          nomeNoCrm: p.seller.name,
          tipo: p.seller.kind,
        },
        valor: p.total_cents,
        pecas: p.pieces,
        faturado: p.is_invoiced,
      })) ?? null,
  };
}
