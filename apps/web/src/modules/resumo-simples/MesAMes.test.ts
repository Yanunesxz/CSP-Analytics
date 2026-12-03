import { describe, expect, it } from 'vitest';
import type { MesDoResumo } from '../../data/queries/mes-a-mes-api';
import {
  frasesDoMes,
  linhaDoMes,
  mesesComDado,
  nomeDaOrigem,
  notaDoControl,
  temAlgumNumero,
} from './MesAMes';

const BASE: MesDoResumo = {
  chave: '2026-11',
  nome: 'novembro de 2026',
  nomeCurto: 'nov/2026',
  parcial: true,
  ateODia: '30/11',
  investimento: 67752,
  interessados: 3,
  clientesNovos: 2,
  clientesDeAnuncio: 1,
  custoPorClienteNovo: 67752,
  pedidos: 3,
  valorDosPedidos: 80000,
  porMarca: [],
  pedidosDeClientesNovos: 2,
  valorDosPedidosDeClientesNovos: 70000,
  pedidosDeQuemJaComprava: 50,
  valorDosPedidosDeQuemJaComprava: 2314000,
  porOrigem: null,
  anuncios: null,
  site: null,
  vendedores: null,
  produtos: null,
  faturadoDoControl: [],
  funil: { interessadosPorVisita: null, clientesPorInteressado: null },
};

describe('frasesDoMes', () => {
  it('escreve o mês parcial com o que existe', () => {
    const f = frasesDoMes(BASE);
    expect(f[0]).toMatch(/^Em novembro, até 30\/11, foram \*\*R\$/);
    expect(f[1]).toBe('Chegaram **2 clientes novos**, 1 veio de anúncio.');
    expect(f[4]?.replace(/\s/g, ' ')).toBe(
      'Desses, 2 foram de clientes novos (R$ 700) e 50 de quem já comprava (R$ 23.140).',
    );
    expect(f).toHaveLength(5);
  });

  it('diz quanto venderam os clientes de anúncio, como estimado', () => {
    const f = frasesDoMes({
      ...BASE,
      anuncios: { investimento: 67752, pedidos: 3, valorDosPedidos: 150000, clientesNovos: 1, retorno: 2.21 },
    });
    expect(f.at(-1)?.replace(/\s/g, ' ')).toBe(
      'Quem chegou por anúncio comprou **R$ 1.500** no mês: **R$ 2,21** para cada R$ 1 gasto (estimado).',
    );
  });

  it('não inventa zero para o que não chegou', () => {
    const f = frasesDoMes({
      ...BASE,
      parcial: false,
      investimento: null,
      clientesNovos: null,
      custoPorClienteNovo: null,
      pedidos: null,
      valorDosPedidos: null,
    });
    expect(f).toEqual(['Em novembro de 2026, o gasto em anúncios ainda não chegou.']);
  });
});

describe('temAlgumNumero', () => {
  it('a marca só com "Sem dados" sai da tabela por marca', () => {
    const vazio = {
      ...BASE,
      investimento: null,
      interessados: null,
      clientesNovos: null,
      pedidos: null,
      valorDosPedidos: null,
    };
    expect(temAlgumNumero(vazio)).toBe(false);
    expect(temAlgumNumero({ ...vazio, pedidos: 0 })).toBe(true);
  });
});

describe('linhaDoMes e nomeDaOrigem', () => {
  it('a linha do mês fechado só diz o que existe', () => {
    expect(linhaDoMes(BASE)).toMatch(/em anúncios · 18 clientes novos|em anúncios · 2 clientes novos/);
    expect(linhaDoMes({ ...BASE, investimento: null, clientesNovos: null, valorDosPedidos: null })).toBe(
      'Sem dados',
    );
  });

  it('a Meta Ads aparece como Instagram e Facebook', () => {
    expect(nomeDaOrigem('meta')).toBe('Instagram e Facebook (Meta Ads)');
    expect(nomeDaOrigem('site')).toBe('Site');
  });
});

describe('mesesComDado', () => {
  const zerado = (chave: string) => ({
    ...BASE,
    chave,
    parcial: false,
    investimento: 0,
    interessados: null,
    clientesNovos: null,
    pedidos: null,
    valorDosPedidos: null,
  });
  it('tira a ponta antiga zerada ou sem dados, e mantém o zero no meio da série', () => {
    const meses = [
      BASE,
      zerado('2026-10'),
      { ...BASE, chave: '2026-09' },
      zerado('2026-08'),
      zerado('2026-07'),
    ];
    expect(mesesComDado(meses).map((m) => m.chave)).toEqual(['2026-11', '2026-10', '2026-09']);
  });
  it('o mês corrente fica mesmo zerado', () => {
    expect(mesesComDado([zerado('2026-11'), zerado('2026-10')]).map((m) => m.chave)).toEqual(['2026-11']);
  });
});

describe('pedido faturado', () => {
  it('a frase dos pedidos diz faturaram; o resto fica igual', () => {
    const enviado = frasesDoMes(BASE);
    const faturado = frasesDoMes(BASE, 'faturado');
    expect(faturado.some((f) => f.startsWith('Faturaram **'))).toBe(true);
    expect(enviado.some((f) => f.startsWith('Saíram **'))).toBe(true);
    expect(faturado).toHaveLength(enviado.length);
  });
});

describe('notaDoControl', () => {
  it('só no faturado e só no mês que veio da lista do Control', () => {
    const doControl: MesDoResumo = { ...BASE, faturadoDoControl: ['cs'] };
    expect(notaDoControl(BASE, 'faturado')).toBeNull();
    expect(notaDoControl(doControl, 'enviado')).toBeNull();
    expect(notaDoControl(doControl, 'faturado')).toMatch(/^Faturado de Corpo Sensual pela lista do Control/);
  });
});
