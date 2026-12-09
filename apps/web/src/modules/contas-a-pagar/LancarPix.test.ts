import { describe, expect, it } from 'vitest';
import { faltaNoPix, pedidoDoPix, type CamposDoPix } from './LancarPix';

const VAZIO: CamposDoPix = {
  empresa: '',
  beneficiario: '',
  codigoPix: '',
  valor: '',
  vencimento: '',
  categoria: '',
  observacoes: '',
  desconto: '',
};

describe('lançar Pix (decisão 0066)', () => {
  it('pede empresa, para quem e valor', () => {
    expect(faltaNoPix(VAZIO)).toEqual(['empresa', 'beneficiário', 'valor']);
    expect(faltaNoPix({ ...VAZIO, empresa: 'cs', beneficiario: 'Linhas', valor: '350,00' })).toEqual([]);
    expect(
      faltaNoPix({ ...VAZIO, empresa: 'cs', beneficiario: 'Linhas', valor: '350,00', desconto: '400,00' }),
    ).toEqual(['desconto']);
  });

  it('manda o valor em centavos, a chave e as fotos', () => {
    const p = pedidoDoPix(
      {
        ...VAZIO,
        empresa: 'cs',
        beneficiario: ' Linhas Paraná ',
        valor: '1.350,90',
        codigoPix: ' 12345678000190 ',
        observacoes: 'Linha preta',
        categoria: 'trims',
      },
      [{ file_path: 'boletos/x.jpg', file_name: 'pix.jpg' }],
    );
    expect(p).toMatchObject({
      company: 'cs',
      beneficiary: 'Linhas Paraná',
      amount_cents: 135090,
      pix_code: '12345678000190',
      notes: 'Linha preta',
      category: 'trims',
      files: [{ file_path: 'boletos/x.jpg', file_name: 'pix.jpg' }],
    });
  });
});
