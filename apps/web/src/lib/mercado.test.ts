import { describe, expect, it } from 'vitest';
import { custoSobreTicket, fraseDeMercado, tomDeMercado, tomDoStatus } from './mercado';

describe('régua de mercado', () => {
  it('retorno: verde a partir de 3, amarelo de 1 a 3, vermelho abaixo de 1', () => {
    expect(tomDeMercado('retorno', 3.2)).toBe('bom');
    expect(tomDeMercado('retorno', 1.19)).toBe('atencao');
    expect(tomDeMercado('retorno', 0.8)).toBe('ruim');
    expect(tomDeMercado('retorno', null)).toBeNull();
  });

  it('custo sobre o 1º pedido: menor é melhor', () => {
    expect(tomDeMercado('custoSobreTicket', 0.2)).toBe('bom');
    expect(tomDeMercado('custoSobreTicket', 0.6)).toBe('atencao');
    expect(tomDeMercado('custoSobreTicket', 1.4)).toBe('ruim');
    expect(custoSobreTicket(42000, 80000, 2)).toBeCloseTo(1.05);
    expect(custoSobreTicket(null, 80000, 2)).toBeNull();
    expect(custoSobreTicket(42000, 0, 0)).toBeNull();
  });

  it('funil e frases', () => {
    expect(tomDeMercado('interessadosPorVisita', 0.0223)).toBe('atencao');
    expect(tomDeMercado('clientesPorInteressado', 0.439)).toBe('bom');
    expect(tomDeMercado('clientesPorInteressado', 0.01)).toBe('ruim');
    expect(fraseDeMercado('retorno', 'ruim')).toMatch(/^Ruim pelo mercado/);
    expect(tomDoStatus('atencao')).toBe('warning');
    expect(tomDoStatus(null)).toBeUndefined();
  });
});
