import { describe, expect, it } from 'vitest';
import type { MesDoResumo } from '../../data/queries/mes-a-mes-api';
import { mesesLadoALado, origemDoFaturado } from './EnviadoEFaturado';

function mes(
  chave: string,
  pedidos: number,
  valor: number,
  controle: MesDoResumo['faturadoDoControl'] = [],
): MesDoResumo {
  return {
    chave,
    nome: chave,
    nomeCurto: chave,
    parcial: false,
    ateODia: '30/11',
    investimento: null,
    interessados: null,
    clientesNovos: null,
    clientesDeAnuncio: null,
    custoPorClienteNovo: null,
    pedidos,
    valorDosPedidos: valor,
    pedidosDeClientesNovos: 1,
    valorDosPedidosDeClientesNovos: 100,
    pedidosDeQuemJaComprava: pedidos - 1,
    valorDosPedidosDeQuemJaComprava: valor - 100,
    porMarca: [],
    porOrigem: null,
    anuncios: null,
    site: null,
    vendedores: null,
    produtos: null,
    faturadoDoControl: controle,
    funil: { interessadosPorVisita: null, clientesPorInteressado: null },
  };
}

describe('mesesLadoALado', () => {
  it('junta enviado e faturado pelo mês, na ordem do enviado, sem fazer conta', () => {
    const r = mesesLadoALado(
      [mes('2026-12', 10, 5000), mes('2026-11', 137, 44776435)],
      [mes('2026-11', 158, 53860717, ['cs']), mes('2026-12', 8, 4000)],
    );
    expect(r.map((m) => m.chave)).toEqual(['2026-12', '2026-11']);
    expect(r[1]!.enviado).toMatchObject({ pedidos: 137, valor: 44776435 });
    expect(r[1]!.faturado).toMatchObject({ pedidos: 158, valor: 53860717 });
    expect(r[1]!.faturadoDoControl).toEqual(['cs']);
    expect(r[0]!.faturadoDoControl).toEqual([]);
  });

  it('deixa o faturado vazio quando o mês não veio na leitura do faturado', () => {
    const [m] = mesesLadoALado([mes('2026-10', 3, 300)], []);
    expect(m!.faturado).toBeNull();
  });
});

describe('origemDoFaturado', () => {
  it('diz quando o faturado vem da lista do Control e quando vem do app', () => {
    const [comLista, semLista] = mesesLadoALado(
      [mes('2026-11', 1, 1), mes('2026-12', 1, 1)],
      [mes('2026-11', 1, 1, ['cs']), mes('2026-12', 1, 1)],
    );
    expect(origemDoFaturado(comLista!)).toContain('lista do Control');
    expect(origemDoFaturado(semLista!)).toContain('marcados como faturados no app');
  });
});
