import { describe, expect, it } from 'vitest';
import { errosDoCheque } from './PagarComCheque';

describe('Pagar com cheque (decisão 0083)', () => {
  it('pede número, valor e "bom para"', () => {
    expect(errosDoCheque({ numero: '', valor: '', bomPara: '' })).toEqual({
      numero: 'Informe o número do cheque.',
      valor: 'Escreva o valor como 1.234,56.',
      bomPara: 'Escolha a data em que o cheque cai.',
    });
  });

  it('aceita o valor com vírgula ou ponto', () => {
    expect(errosDoCheque({ numero: '000123', valor: '1.234,56', bomPara: '2026-12-20' })).toEqual({});
    expect(errosDoCheque({ numero: '9', valor: '99.45', bomPara: '2026-12-20' })).toEqual({});
  });
});
