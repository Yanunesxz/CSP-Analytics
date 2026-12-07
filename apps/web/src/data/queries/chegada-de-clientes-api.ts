/**
 * Chegada de clientes a partir de `api.kpi_acquisition` (modo Supabase). Pura, com teste em
 * `chegada-de-clientes-api.test.ts`: só muda o formato, nunca soma, conta ou divide (decisão 0034; o banco faz a conta).
 *
 * Humano × Claude (visão Gestor) fica nulo até existir a `api.kpi_operators`.
 */

import { rotulo, type ApiKpiAcquisition, type ApiKpiAcquisitionCell } from '@csp-mkt/shared';
import type { Filtros } from '../../lib/url-state';
import type { LinhaCusto } from '../queries';
import type { ChegadaDeClientes, MotivoSemCusto } from './chegada-de-clientes';
import { intervaloDaApi, metricaDaApi } from './seo-geo-api';

const MOTIVO: Record<NonNullable<ApiKpiAcquisition['cost_not_applicable']>, MotivoSemCusto> = {
  origin: 'origem',
  sales_rep: 'representante',
};

function celula(marca: LinhaCusto['marca'], c: ApiKpiAcquisitionCell): LinhaCusto {
  return {
    marca,
    canal: c.platform,
    investimento: metricaDaApi(c.investment),
    leads: metricaDaApi(c.leads),
    custoPorLead: metricaDaApi(c.cost_per_lead),
    clientesNovos: metricaDaApi(c.new_customers),
    custo: metricaDaApi(c.cost_per_new_customer),
  };
}

export function chegadaDaApi(
  r: ApiKpiAcquisition,
  filtros: Filtros,
  agora: Date = new Date(),
): ChegadaDeClientes {
  return {
    intervalo: intervaloDaApi(r, filtros, agora),
    leads: metricaDaApi(r.leads),
    clientesNovos: metricaDaApi(r.new_customers),
    conversao: metricaDaApi(r.lead_to_customer_rate),
    custoPorClienteNovo: metricaDaApi(r.cost_per_new_customer),
    motivoSemCusto: r.cost_not_applicable ? MOTIVO[r.cost_not_applicable] : null,
    custo: r.matrix
      ? {
          canais: r.matrix.platforms,
          linhas: r.matrix.rows.map((l) => ({
            marca: l.brand,
            celulas: l.cells.map((c) => celula(l.brand, c)),
          })),
        }
      : null,
    funil: {
      etapas: r.funnel.map((e) => ({
        etapa: e.stage,
        rotulo: rotulo('leadStage', e.stage),
        total: metricaDaApi(e.total),
        daAnterior: e.from_previous,
        doTotal: e.from_total,
      })),
      diasAtePedido: r.days_to_first_order,
      semMarca: r.leads_without_brand,
    },
    porOrigem: r.by_origin.map((o) => ({
      origem: o.origin,
      leads: o.leads,
      viraramCliente: o.converted,
      conversao: o.rate,
    })),
    porRepresentante: r.by_sales_rep.map((s) => ({
      representante: s.name,
      leads: s.leads,
      viraramCliente: s.converted,
      conversao: s.rate,
      diasAtePedido: s.days ?? null,
    })),
    semRepresentante: r.leads_without_sales_rep,
    porMarca: r.by_brand.map((b) => ({
      marca: b.brand,
      leads: b.leads,
      viraramCliente: b.converted,
      conversao: b.rate,
      diasAtePedido: b.days ?? null,
    })),
    coorte: r.cohort.map((c) => ({
      mes: c.month,
      leads: c.leads,
      viraramCliente: c.converted,
      conversao: c.rate,
    })),
    operador: null,
    opcoes: {
      campanhas: r.options.campaigns.map((c) => ({ valor: c.value, rotulo: c.label })),
      representantes: r.options.sales_reps.map((s) => ({ valor: s.value, rotulo: s.label })),
    },
  };
}
