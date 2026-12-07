import type { ApiMonthSales } from '@csp-mkt/shared';
import { describe, expect, it } from 'vitest';
import { DADOS_VAZIOS, type Dados } from '../dados';
import { FILTROS_PADRAO } from '../../lib/url-state';
import { vendasDaDemonstracao } from './vendas-do-mes';
import { nomeDoVendedor, vendasDaApi } from './vendas-do-mes-api';

const RESPOSTA: ApiMonthSales = {
  month: '2026-12',
  months: ['2026-12', '2026-11'],
  today: '2026-12-07',
  is_partial: true,
  order_kind: 'sent',
  has_data: true,
  coverage: { csp360: true },
  control_brands: [],
  totals: {
    orders: 2,
    total_cents: 40000,
    new_customer_orders: 1,
    new_customer_total_cents: 30000,
    invoiced_orders: 1,
    invoiced_total_cents: 30000,
  },
  orders: [
    {
      day: '2026-12-06',
      source: 'app',
      order_number: null,
      brand: 'cs',
      customer_code: 'CLI-2',
      is_new_customer: false,
      origin: null,
      seller: null,
      total_cents: 10000,
      pieces: null,
      is_invoiced: false,
    },
    {
      day: '2026-12-05',
      source: 'app',
      order_number: null,
      brand: 'plumene',
      customer_code: 'CLI-1',
      is_new_customer: true,
      origin: 'meta',
      seller: { code: 'REP-0001', nickname: null, name: 'Ana Souza', kind: 'internal_seller' },
      total_cents: 30000,
      pieces: 3,
      is_invoiced: true,
    },
  ],
  crm_read_at: '2026-12-07T10:00:00Z',
  updated_at: '2026-12-07T10:00:00Z',
};

describe('vendasDaApi', () => {
  it('só troca os nomes: os totais e a ordem vêm do banco', () => {
    const v = vendasDaApi(RESPOSTA);
    expect(v).toMatchObject({ mes: '2026-12', parcial: true, tipo: 'enviado', marcasDoControl: [] });
    expect(v.totais).toEqual({
      pedidos: 2,
      valor: 40000,
      deClientesNovos: 1,
      valorDeClientesNovos: 30000,
      faturados: 1,
      valorFaturado: 30000,
    });
    expect(v.vendas?.map((x) => [x.dia, x.cliente, x.clienteNovo, x.valor])).toEqual([
      ['2026-12-06', 'CLI-2', false, 10000],
      ['2026-12-05', 'CLI-1', true, 30000],
    ]);
    expect(new Set(v.vendas?.map((x) => x.chave)).size).toBe(2);
    expect(nomeDoVendedor(v.vendas![1]!.vendedor)).toBe('Ana Souza');
    expect(nomeDoVendedor(v.vendas![0]!.vendedor)).toBe('Sem vendedor');
  });

  it('sem o CSP 360 lido, totais e lista "Sem dados"; faturado vira "faturado"', () => {
    const v = vendasDaApi({
      ...RESPOSTA,
      has_data: false,
      totals: null,
      orders: null,
      order_kind: 'invoiced',
    });
    expect([v.totais, v.vendas, v.tipo]).toEqual([null, null, 'faturado']);
  });

  it('o apelido vence o nome do CRM, que vence o código', () => {
    expect(
      nomeDoVendedor({ codigo: 'REP-1', apelido: 'Aninha', nomeNoCrm: 'Ana', tipo: 'internal_seller' }),
    ).toBe('Aninha');
    expect(nomeDoVendedor({ codigo: 'REP-1', apelido: null, nomeNoCrm: null, tipo: 'field_rep' })).toBe(
      'REP-1',
    );
  });
});

describe('vendasDaDemonstracao', () => {
  const dados: Dados = {
    ...DADOS_VAZIOS,
    customers: [
      {
        id: 'c1',
        code: 'CLI-1',
        brands: ['cs'],
        situation: null,
        firstOrderAt: null,
        lastOrderAt: null,
        ordersCount: 2,
        revenueCents: 0,
        repId: null,
      },
    ],
    orders: [
      {
        id: 'o1',
        brandId: 'cs',
        customerId: 'c1',
        status: 'sent',
        isInvoiced: true,
        totalCents: 30000,
        invoicedTotalCents: null,
        createdAt: '2026-12-02T13:00:00Z',
      },
      {
        id: 'o2',
        brandId: 'cs',
        customerId: 'c1',
        status: 'sent',
        isInvoiced: false,
        totalCents: 10000,
        invoicedTotalCents: null,
        createdAt: '2026-12-05T13:00:00Z',
      },
      {
        id: 'o3',
        brandId: 'cs',
        customerId: 'c1',
        status: 'cancelled',
        isInvoiced: false,
        totalCents: 9000,
        invoicedTotalCents: null,
        createdAt: '2026-12-06T13:00:00Z',
      },
      {
        id: 'o4',
        brandId: 'plumene',
        customerId: 'c1',
        status: 'sent',
        isInvoiced: false,
        totalCents: 5000,
        invoicedTotalCents: null,
        createdAt: '2026-11-20T13:00:00Z',
      },
    ],
  };
  const agora = new Date('2026-12-07T15:00:00Z');

  it('os enviados do mês, do mais novo ao mais antigo, com o 1º pedido do cliente marcado', () => {
    const v = vendasDaDemonstracao(dados, FILTROS_PADRAO, agora, null, 'enviado');
    expect(v.mes).toBe('2026-12');
    expect(v.meses[0]).toBe('2026-12');
    expect(v.vendas?.map((x) => [x.chave, x.clienteNovo])).toEqual([
      ['o2', false],
      ['o1', false],
    ]);
    expect(v.totais).toMatchObject({ pedidos: 2, valor: 40000, faturados: 1, valorFaturado: 30000 });
  });

  it('o mês, a marca e o faturado recortam', () => {
    expect(
      vendasDaDemonstracao(dados, FILTROS_PADRAO, agora, '2026-11', 'enviado').vendas?.map((x) => x.chave),
    ).toEqual(['o4']);
    const cs = vendasDaDemonstracao(dados, { ...FILTROS_PADRAO, marca: 'cs' }, agora, null, 'enviado');
    expect(cs.vendas?.map((x) => [x.chave, x.clienteNovo])).toEqual([
      ['o2', false],
      ['o1', true],
    ]);
    expect(
      vendasDaDemonstracao(dados, FILTROS_PADRAO, agora, null, 'faturado').vendas?.map((x) => x.chave),
    ).toEqual(['o1']);
  });
});
