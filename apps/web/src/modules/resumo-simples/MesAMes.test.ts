import { describe, expect, it } from 'vitest';
import type { MesDoResumo } from '../../data/queries/mes-a-mes-api';
import { frasesDoMes, linhaDoMes, nomeDaOrigem, temAlgumNumero } from './MesAMes';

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
  porOrigem: null,
  site: null,
};

describe('frasesDoMes', () => {
  it('escreve o mês parcial com o que existe', () => {
    const f = frasesDoMes(BASE);
    expect(f[0]).toMatch(/^Em novembro, até 30\/11, foram \*\*R\$/);
    expect(f[1]).toBe('Chegaram **2 clientes novos**, 1 veio de anúncio.');
    expect(f).toHaveLength(4);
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
    expect(linhaDoMes({ ...BASE, investimento: null, clientesNovos: null, valorDosPedidos: null })).toBe('Sem dados');
  });

  it('a Meta Ads aparece como Instagram e Facebook', () => {
    expect(nomeDaOrigem('meta')).toBe('Instagram e Facebook (Meta Ads)');
    expect(nomeDaOrigem('site')).toBe('Site');
  });
});
