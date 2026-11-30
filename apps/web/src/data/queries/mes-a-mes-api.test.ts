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
  new_customer_orders: 2,
  new_customer_orders_cents: 70000,
  returning_orders: 1,
  returning_orders_cents: 10000,
};

const RESPOSTA: ApiKpiMonths = {
  has_data: true,
  updated_at: '2026-11-30T12:00:00Z',
  coverage: {
    ads: true,
    csp360: true,
    ga4: true,
    ads_since: '2026-10-10',
    csp360_since: '2026-11-15',
    ga4_since: '2026-11-17',
  },
  months: [
    {
      ...NUMEROS,
      month: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      is_partial: true,
      by_brand: [{ ...NUMEROS, brand: 'cs' }],
      by_origin: [
        {
          origin: 'meta',
          leads: 1,
          new_customers: 1,
          attributed_new_customers: 1,
          investment_cents: 42000,
          cost_per_new_customer_cents: 42000,
          orders: 1,
          orders_total_cents: 50000,
          return_on_ad_spend: 1.19,
        },
      ],
      ads: {
        investment_cents: 42000,
        orders: 1,
        orders_total_cents: 50000,
        new_customers: 1,
        return_on_ad_spend: 1.19,
      },
      site: { sessions: 30, by_channel: [{ channel: 'organic_social', sessions: 10 }] },
      by_seller: [
        {
          code: 'REP-0001',
          nickname: 'Ana',
          name: 'Ana Paula Souza',
          kind: 'internal_seller',
          orders: 1,
          orders_total_cents: 50000,
          new_customer_orders: 1,
          invoiced_orders: 1,
          invoiced_total_cents: 40000,
          invoiced_new_customer_orders: 0,
        },
        {
          code: null,
          nickname: null,
          name: null,
          kind: 'none',
          orders: 2,
          orders_total_cents: 30000,
          new_customer_orders: 1,
          invoiced_orders: 0,
          invoiced_total_cents: 0,
          invoiced_new_customer_orders: 0,
        },
      ],
      funnel: { lead_rate: 0.1, new_customer_rate: 0.6667 },
      by_product: [{ code: 'CAL-01', name: 'Calcinha renda', quantity: 3, orders: 2, total_cents: 60000 }],
    },
    {
      investment_cents: 15000,
      leads: null,
      new_customers: null,
      attributed_new_customers: null,
      cost_per_new_customer_cents: null,
      orders: null,
      orders_total_cents: null,
      new_customer_orders: null,
      new_customer_orders_cents: null,
      returning_orders: null,
      returning_orders_cents: null,
      month: '2026-10',
      from: '2026-10-01',
      to: '2026-10-31',
      is_partial: false,
      by_brand: [],
      by_origin: null,
      ads: null,
      site: null,
      by_seller: null,
      by_product: null,
      funnel: { lead_rate: null, new_customer_rate: null },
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
    expect(r.meses[0]?.porOrigem?.[0]).toEqual({
      origem: 'meta',
      interessados: 1,
      clientesNovos: 1,
      clientesDeAnuncio: 1,
      investimento: 42000,
      custoPorClienteNovo: 42000,
      pedidos: 1,
      valorDosPedidos: 50000,
      retorno: 1.19,
      peloErp: { compradores: 0, clientesNovos: 0, valor: 0 },
    });
    expect(r.meses[0]?.anuncios?.retorno).toBe(1.19);
    expect(r.meses[0]?.pedidosDeQuemJaComprava).toBe(1);
    expect(r.meses[1]?.anuncios).toBeNull();
    expect(r.meses[0]?.site).toEqual({ visitas: 30, porCanal: [{ canal: 'organic_social', visitas: 10 }] });
    expect(r.meses[1]?.porOrigem).toBeNull();
    expect(r.meses[1]?.site).toBeNull();
    expect(r.meses[0]?.vendedores?.[0]).toEqual({
      codigo: 'REP-0001',
      apelido: 'Ana',
      nomeNoCrm: 'Ana Paula Souza',
      tipo: 'internal_seller',
      pedidos: 1,
      valorDosPedidos: 50000,
      pedidosDeClientesNovos: 1,
      faturado: { pedidos: 1, valorDosPedidos: 40000, pedidosDeClientesNovos: 0 },
    });
    expect(r.meses[0]?.funil).toEqual({ interessadosPorVisita: 0.1, clientesPorInteressado: 0.6667 });
    expect(r.meses[1]?.vendedores).toBeNull();
    expect(r.meses[0]?.produtos).toEqual([
      { codigo: 'CAL-01', nome: 'Calcinha renda', quantidade: 3, pedidos: 2, valor: 60000 },
    ]);
    expect(r.meses[1]?.produtos).toBeNull();
  });

  it('nome do mês sem fuso', () => {
    expect(nomeDoMes('2026-03')).toEqual({ nome: 'março de 2026', nomeCurto: 'mar/2026' });
  });
});
