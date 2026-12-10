import { describe, expect, it } from 'vitest';
import { camposDoChequeLido, errosDoCheque } from './PagarComCheque';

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

  it('a foto lida pela IA vira número, banco, valor e "bom para"; o que não veio fica de fora', () => {
    const ia = {
      linha_digitavel: null,
      valor_centavos: 561833,
      data_pagamento: '2026-12-20',
      quem_recebeu: 'Fornecedor',
      id_pix: null,
      agendado: false,
      numero_cheque: '000 123',
      banco_cheque: ' Itaú ',
    };
    expect(camposDoChequeLido(ia)).toEqual({
      numero: '000123',
      banco: 'Itaú',
      valor: 561833,
      bomPara: '2026-12-20',
    });
    expect(
      camposDoChequeLido({
        ...ia,
        numero_cheque: null,
        banco_cheque: null,
        valor_centavos: null,
        data_pagamento: '20/12',
      }),
    ).toEqual({});
  });
});
