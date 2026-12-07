import type { ApiKpiAcquisition } from '@csp-mkt/shared';
import { describe, expect, it } from 'vitest';
import { FILTROS_PADRAO } from '../../lib/url-state';
import { chegadaDaApi } from './chegada-de-clientes-api';

const M = (current: number | null, previous: number | null = null, variation: number | null = null) => ({
  current,
  previous,
  variation,
});

const celula = (platform: 'meta' | null, custo: number | null) => ({
  platform,
  investment: M(32000),
  leads: M(3),
  cost_per_lead: M(10667),
  new_customers: M(2),
  cost_per_new_customer: M(custo),
});

const RESPOSTA: ApiKpiAcquisition = {
  period: {
    start_on: '2026-11-14',
    end_on: '2026-11-20',
    compared_through_on: '2026-11-19',
    previous_start_on: '2026-11-07',
    previous_end_on: '2026-11-12',
    days: 7,
  },
  coverage: { ads: true, csp360: true },
  has_data: true,
  updated_at: '2026-11-20T12:00:00Z',
  leads: M(3, 2, 0.5),
  new_customers: M(2),
  cost_per_new_customer: M(32000),
  cost_not_applicable: null,
  lead_to_customer_rate: M(0.6667),
  converted_leads: 2,
  matrix: {
    platforms: ['meta', null],
    rows: [{ brand: 'cs', cells: [celula('meta', 32000), celula(null, 32000)] }],
  },
  funnel: [
    { stage: 'lead', total: M(3, 2, 0.5), from_previous: null, from_total: 1 },
    { stage: 'prospect', total: M(2), from_previous: 0.6667, from_total: 0.6667 },
  ],
  days_to_first_order: 2,
  leads_without_brand: 1,
  by_origin: [{ origin: 'meta', leads: 1, converted: 1, rate: 1 }],
  by_brand: [{ brand: 'cs', leads: 3, converted: 2, rate: 0.6667, days: 2 }],
  cohort: [{ month: '2026-11', leads: 3, converted: 2, rate: 0.6667 }],
  by_sales_rep: [{ sales_rep: 'REP-1', name: 'Carla', leads: 2, converted: 1, rate: 0.5, days: 3 }],
  leads_without_sales_rep: 1,
  options: {
    campaigns: [{ value: 'c1', label: 'cs-topo' }],
    sales_reps: [{ value: 'REP-1', label: 'Carla' }],
  },
};

describe('chegadaDaApi', () => {
  it('só muda o formato: números, matriz, funil e quebras como o banco mandou', () => {
    const c = chegadaDaApi(RESPOSTA, FILTROS_PADRAO, new Date('2026-11-20T13:00:00Z'));
    expect(c.leads).toEqual({ atual: 3, anterior: 2, variacao: 0.5 });
    expect(c.conversao.atual).toBe(0.6667);
    expect(c.motivoSemCusto).toBeNull();
    expect(c.custo?.canais).toEqual(['meta', null]);
    expect(c.custo?.linhas[0]?.celulas[1]?.custo.atual).toBe(32000);
    expect(c.funil.etapas.map((e) => e.rotulo)).toHaveLength(2);
    expect(c.funil.etapas[1]?.daAnterior).toBe(0.6667);
    expect(c.porRepresentante[0]).toMatchObject({ representante: 'Carla', diasAtePedido: 3 });
    expect(c.opcoes.representantes).toEqual([{ valor: 'REP-1', rotulo: 'Carla' }]);
    expect(c.operador).toBeNull();
  });

  it('custo que não se aplica vira o motivo da tela, sem matriz', () => {
    const c = chegadaDaApi(
      { ...RESPOSTA, cost_not_applicable: 'sales_rep', matrix: null, cost_per_new_customer: M(null) },
      FILTROS_PADRAO,
    );
    expect(c.motivoSemCusto).toBe('representante');
    expect(c.custo).toBeNull();
    expect(c.custoPorClienteNovo.atual).toBeNull();
  });
});
