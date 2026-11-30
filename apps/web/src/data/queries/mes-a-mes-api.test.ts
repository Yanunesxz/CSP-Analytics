import type { ApiKpiMonths } from '@csp-mkt/shared';
import { describe, expect, it } from 'vitest';
import { mesAMesDaApi, nomeDoMes } from './mes-a-mes-api';

const NUMEROS = {
  investment_cents: 42000,
  leads: 3,
  new_customers: 2,
  attributed_new_customers: 1,
  cost_per_new_customer_cents: 42000,
  orders: 3,
  orders_total_cents: 80000,
};

const RESPOSTA: ApiKpiMonths = {
  has_data: true,
  updated_at: '2026-11-30T12:00:00Z',
  coverage: { ads: true, csp360: true, ads_since: '2026-10-10', csp360_since: '2026-11-15' },
  months: [
    {
      ...NUMEROS,
      month: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      is_partial: true,
      by_brand: [{ ...NUMEROS, brand: 'cs' }],
    },
    {
      investment_cents: 15000,
      leads: null,
      new_customers: null,
      attributed_new_customers: null,
      cost_per_new_customer_cents: null,
      orders: null,
      orders_total_cents: null,
      month: '2026-10',
      from: '2026-10-01',
      to: '2026-10-31',
      is_partial: false,
      by_brand: [],
    },
  ],
};

describe('mesAMesDaApi', () => {
  it('só troca nomes e escreve o mês; nulo continua nulo', () => {
    const r = mesAMesDaApi(RESPOSTA);
    expect(r.meses.map((m) => [m.nome, m.nomeCurto, m.parcial, m.ateODia])).toEqual([
      ['novembro de 2026', 'nov/2026', true, '30/11'],
      ['outubro de 2026', 'out/2026', false, '31/10'],
    ]);
    expect(r.meses[0]?.custoPorClienteNovo).toBe(42000);
    expect(r.meses[0]?.porMarca[0]).toMatchObject({ marca: 'cs', clientesNovos: 2, valorDosPedidos: 80000 });
    expect(r.meses[1]?.interessados).toBeNull();
  });

  it('nome do mês sem fuso', () => {
    expect(nomeDoMes('2026-03')).toEqual({ nome: 'março de 2026', nomeCurto: 'mar/2026' });
  });
});
