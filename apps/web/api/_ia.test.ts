import { describe, expect, it } from 'vitest';
import { CATEGORIAS_DE_CONTA } from '@csp-mkt/shared';
import { CATEGORIAS, MAXIMO_DA_IMAGEM, lerPedido, modeloDaLeitura } from './_ia';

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

describe('modelo da leitura', () => {
  it('vale o do dono, se estiver na lista; senão a variável; senão o Sonnet 5.5', () => {
    expect(modeloDaLeitura('claude-haiku-5-5', 'claude-opus-5-5')).toBe('claude-haiku-5-5');
    expect(modeloDaLeitura('gpt-qualquer', 'claude-opus-5-5')).toBe('claude-opus-5-5');
    expect(modeloDaLeitura(undefined, undefined)).toBe('claude-sonnet-5-5');
  });
});
