import { describe, expect, it } from 'vitest';
import type { DiaDoResumo } from '../../data/queries/dia-a-dia-api';
import { internasDoDia, parteDoTotal } from './DiaADia';

const DIA = {
  vendedores: [
    { codigo: 'REP-0001', apelido: null, nomeNoCrm: 'Ana', tipo: 'internal_seller', interessados: 3 },
    { codigo: 'REP-0002', apelido: null, nomeNoCrm: 'Carlos', tipo: 'field_rep', interessados: 2 },
  ],
} as unknown as DiaDoResumo;

describe('Dia a dia', () => {
  it('mostra só as vendedoras internas', () => {
    expect(internasDoDia(DIA).map((v) => v.codigo)).toEqual(['REP-0001']);
    expect(internasDoDia({ vendedores: null } as unknown as DiaDoResumo)).toEqual([]);
  });

  it('"2 de 4" só com base', () => {
    expect(parteDoTotal(2, 4)).toBe('2 de 4');
    expect(parteDoTotal(0, 0)).toBeNull();
    expect(parteDoTotal(null, 4)).toBeNull();
  });
});
