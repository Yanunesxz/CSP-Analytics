import { describe, expect, it } from 'vitest';
import { CATEGORIAS_DE_CONTA } from '@csp-mkt/shared';
import { CATEGORIAS, MAXIMO_DA_IMAGEM, lerPedido } from './_ia';

describe('pedido de leitura pela IA', () => {
  it('as categorias são as mesmas do banco', () => {
    expect([...CATEGORIAS]).toEqual([...CATEGORIAS_DE_CONTA]);
  });

  it('aceita imagem ou texto, e só os tipos que a IA lê', () => {
    expect(lerPedido({ tipo: 'boleto', imagem: { tipo: 'image/jpeg', dados: 'QUJD' } })).toEqual({
      tipo: 'boleto',
      imagem: { tipo: 'image/jpeg', dados: 'QUJD' },
      texto: null,
    });
    expect(lerPedido({ tipo: 'comprovante', texto: ' Pix ' })?.texto).toBe('Pix');
  });

  it('recusa o que não serve', () => {
    expect(lerPedido(null)).toBeNull();
    expect(lerPedido({ tipo: 'nota', texto: 'x' })).toBeNull();
    expect(lerPedido({ tipo: 'boleto' })).toBeNull();
    expect(lerPedido({ tipo: 'boleto', imagem: { tipo: 'image/heic', dados: 'QUJD' } })).toBeNull();
    expect(lerPedido({ tipo: 'boleto', imagem: { tipo: 'image/png', dados: 'não é base64' } })).toBeNull();
    expect(
      lerPedido({ tipo: 'boleto', imagem: { tipo: 'image/png', dados: 'A'.repeat(MAXIMO_DA_IMAGEM + 1) } }),
    ).toBeNull();
  });
});
