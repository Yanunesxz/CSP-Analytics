import { describe, expect, it } from 'vitest';
import type { DiaDoResumo } from '../../data/queries/dia-a-dia-api';
import {
  internasDoDia,
  leadsDoVendedor,
  parteDoTotal,
  representantesDoDia,
  tempoAte,
  vendaDoDia,
} from './DiaADia';

const DIA = {
  vendedores: [
    {
      codigo: 'REP-0001',
      apelido: null,
      nomeNoCrm: 'Ana',
      tipo: 'internal_seller',
      interessados: 3,
      atendidos: 2,
      pedidos: 0,
      valorDosPedidos: 0,
    },
    {
      codigo: 'REP-0002',
      apelido: null,
      nomeNoCrm: 'Carlos',
      tipo: 'field_rep',
      interessados: 2,
      atendidos: null,
      pedidos: 2,
      valorDosPedidos: 45000,
    },
  ],
} as unknown as DiaDoResumo;

describe('Dia a dia', () => {
  it('mostra só as vendedoras internas', () => {
    expect(internasDoDia(DIA).map((v) => v.codigo)).toEqual(['REP-0001']);
    expect(internasDoDia({ vendedores: null } as unknown as DiaDoResumo)).toEqual([]);
  });

  it('os representantes na outra página, e a venda é pedido enviado', () => {
    const [carlos] = representantesDoDia(DIA);
    expect(carlos?.codigo).toBe('REP-0002');
    expect(vendaDoDia(carlos!)).toMatch(/^Vendeu 2 pedidos · R\$\s450$/);
    expect(vendaDoDia(internasDoDia(DIA)[0]!)).toBe('Sem venda');
  });

  it('"2 de 4" só com base', () => {
    expect(parteDoTotal(2, 4)).toBe('2 de 4');
    expect(parteDoTotal(0, 0)).toBeNull();
    expect(parteDoTotal(null, 4)).toBeNull();
  });

  it('atendidos só quando o contato foi lido, e o tempo em texto curto', () => {
    const [ana] = internasDoDia(DIA);
    const [carlos] = representantesDoDia(DIA);
    expect(leadsDoVendedor(ana!)).toBe('Recebeu 3 leads · 2 atendidos');
    expect(leadsDoVendedor(carlos!)).toBe('Recebeu 2 leads');
    expect(tempoAte(40)).toBe('40 min');
    expect(tempoAte(130)).toBe('2 h 10 min');
    expect(tempoAte(120)).toBe('2 h');
    expect(tempoAte(27 * 60)).toBe('1 dia e 3 h');
  });
});
