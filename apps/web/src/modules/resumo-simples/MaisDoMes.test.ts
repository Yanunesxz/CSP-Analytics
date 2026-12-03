import { describe, expect, it } from 'vitest';
import type { MesDoResumo, VendedorNoMes } from '../../data/queries/mes-a-mes-api';
import {
  colunasDoGrafico,
  deCada100,
  etapasDoFunil,
  nomeDoVendedor,
  quantidadeDoProduto,
  vendedoresDoFiltro,
  vendedoresNaVenda,
} from './MaisDoMes';

const MES: MesDoResumo = {
  chave: '2026-11',
  nome: 'novembro de 2026',
  nomeCurto: 'nov/2026',
  parcial: true,
  ateODia: '30/11',
  investimento: 42000,
  interessados: 3,
  clientesNovos: 2,
  clientesDeAnuncio: 1,
  custoPorClienteNovo: 42000,
  pedidos: 3,
  valorDosPedidos: 80000,
  porMarca: [],
  pedidosDeClientesNovos: 2,
  valorDosPedidosDeClientesNovos: 70000,
  pedidosDeQuemJaComprava: 1,
  valorDosPedidosDeQuemJaComprava: 10000,
  porOrigem: null,
  anuncios: null,
  site: { visitas: 30, porCanal: [] },
  vendedores: null,
  produtos: null,
  faturadoDoControl: [],
  funil: { interessadosPorVisita: 0.1, clientesPorInteressado: 0.6667 },
};

function vendedor(
  codigo: string | null,
  tipo: VendedorNoMes['tipo'],
  valor: number,
  apelido: string | null = null,
  nomeNoCrm: string | null = null,
  valorFaturado = 0,
): VendedorNoMes {
  return {
    codigo,
    apelido,
    nomeNoCrm,
    tipo,
    pedidos: valor > 0 ? 1 : 0,
    valorDosPedidos: valor,
    pedidosDeClientesNovos: 0,
    faturado: {
      pedidos: valorFaturado > 0 ? 1 : 0,
      valorDosPedidos: valorFaturado,
      pedidosDeClientesNovos: 0,
    },
  };
}

describe('gráfico mês a mês', () => {
  it('do mais antigo ao mais novo, com o mês aberto apagado e nulo como nulo', () => {
    const outubro = { ...MES, chave: '2026-10', nomeCurto: 'out/2026', parcial: false, clientesNovos: null };
    expect(colunasDoGrafico([MES, outubro], 'novos')).toEqual([
      { rotulo: 'out', valor: null, tom: undefined },
      { rotulo: 'nov', valor: 2, tom: 'muted' },
    ]);
    expect(colunasDoGrafico([MES], 'pedidos')[0]?.valor).toBe(80000);
  });
});

describe('funil do mês', () => {
  it('escreve a taxa em "de cada 100"', () => {
    expect(deCada100(0.1)).toBe('10 de cada 100');
    expect(deCada100(0.6667)).toBe('67 de cada 100');
    expect(deCada100(0.005)).toBe('0,5 de cada 100');
    expect(deCada100(null)).toBe('—');
  });

  it('as etapas só com o que existe', () => {
    expect(etapasDoFunil(MES)).toEqual([
      { titulo: '30 visitas no site', meta: null },
      { titulo: '3 interessados', meta: '10 de cada 100 visitas (aproximado)', tom: 'bom' },
      { titulo: '2 clientes novos', meta: '67 de cada 100 interessados (aproximado)', tom: 'bom' },
      { titulo: '3 pedidos enviados', meta: expect.stringMatching(/^R\$\s800$/) },
    ]);
    expect(
      etapasDoFunil({ ...MES, site: null, interessados: null, clientesNovos: null, pedidos: null }),
    ).toEqual([]);
  });
});

describe('quem mais vendeu', () => {
  const lista = [
    vendedor('REP-0002', 'field_rep', 90000),
    vendedor('REP-0001', 'internal_seller', 50000, 'Ana'),
    vendedor(null, 'none', 40000),
    vendedor('REP-0003', 'field_rep', 10000, null, 'Carlos Lima'),
    vendedor('REP-0004', 'internal_seller', 0, 'Bia', 'Beatriz Rocha'),
  ];

  it('o apelido do dono vale antes do nome do CRM, e o nome antes do código', () => {
    expect(nomeDoVendedor(vendedor('REP-0004', 'internal_seller', 0, 'Bia', 'Beatriz Rocha'))).toBe('Bia');
    expect(nomeDoVendedor(vendedor('REP-0003', 'field_rep', 0, null, 'Carlos Lima'))).toBe('Carlos Lima');
    expect(nomeDoVendedor(vendedor('REP-0002', 'field_rep', 0))).toBe('REP-0002');
    expect(nomeDoVendedor(vendedor(null, 'none', 0))).toBe('Sem vendedor');
  });

  it('filtra por tipo e deixa os pedidos sem vendedor fora do ranking', () => {
    expect(vendedoresDoFiltro(lista, 'todos').map(nomeDoVendedor)).toEqual([
      'REP-0002',
      'Ana',
      'Carlos Lima',
    ]);
    // A interna que não vendeu aparece em Internas, com zero, mas não em Todos.
    expect(vendedoresDoFiltro(lista, 'internas').map(nomeDoVendedor)).toEqual(['Ana', 'Bia']);
    expect(vendedoresDoFiltro(lista, 'representantes').map(nomeDoVendedor)).toEqual([
      'REP-0002',
      'Carlos Lima',
    ]);
  });

  it('"Ver todos" abre todo vendedor do filtro, inclusive com zero', () => {
    expect(vendedoresDoFiltro(lista, 'todos', true).map(nomeDoVendedor)).toEqual([
      'REP-0002',
      'Ana',
      'Carlos Lima',
      'Bia',
    ]);
    const muitos = Array.from({ length: 8 }, (_, i) =>
      vendedor(`REP-000${i}`, 'field_rep', i < 6 ? 1000 - i : 0),
    );
    expect(vendedoresDoFiltro(muitos, 'representantes', true)).toHaveLength(8);
    expect(vendedoresDoFiltro(muitos, 'representantes')).toHaveLength(5);
  });

  it('no faturado, troca pelos números faturados e reordena; quem não faturou sai de Todos', () => {
    const lista2 = [
      vendedor('REP-0002', 'field_rep', 90000, null, null, 10000),
      vendedor('REP-0001', 'internal_seller', 50000, 'Ana', null, 40000),
      vendedor('REP-0003', 'field_rep', 10000),
    ];
    const fat = vendedoresNaVenda(lista2, 'faturado');
    expect(vendedoresDoFiltro(fat, 'todos').map((v) => [nomeDoVendedor(v), v.valorDosPedidos])).toEqual([
      ['Ana', 40000],
      ['REP-0002', 10000],
    ]);
    expect(vendedoresNaVenda(lista2, 'enviado')).toBe(lista2);
  });

  it('até 5 por lista', () => {
    const muitos = Array.from({ length: 8 }, (_, i) => vendedor(`REP-000${i}`, 'field_rep', 1000 - i));
    expect(vendedoresDoFiltro(muitos, 'representantes')).toHaveLength(5);
  });
});

describe('produtos mais vendidos', () => {
  it('quantidade inteira em unidades e quebrada com as casas que tem', () => {
    const p = { codigo: 'CAL-01', nome: 'Calcinha', quantidade: 3, pedidos: 2, valor: 60000 };
    expect(quantidadeDoProduto(p)).toBe('3 unidades em 2 pedidos');
    expect(quantidadeDoProduto({ ...p, quantidade: 1, pedidos: 1 })).toBe('1 unidade em 1 pedido');
    expect(quantidadeDoProduto({ ...p, quantidade: 2.5 })).toBe('2,5 unidades em 2 pedidos');
  });
});
