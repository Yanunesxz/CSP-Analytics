import { describe, expect, it } from 'vitest';
import { CATEGORIAS_DE_CONTA } from '@csp-mkt/shared';
import { CATEGORIAS, MAXIMO_DA_IMAGEM, lerPedido, modeloDaLeitura } from './_ia';

describe('pedido de leitura pela IA', () => {
  it('as categorias são as mesmas do banco', () => {
    expect([...CATEGORIAS]).toEqual([...CATEGORIAS_DE_CONTA]);
  });

  it('aceita imagem ou texto, e só os tipos que a IA lê', () => {
    expect(lerPedido({ tipo: 'comprovante', pdf: 'JVBERi0=' })?.pdf).toBe('JVBERi0=');
    expect(lerPedido({ tipo: 'comprovante', pdf: 'não é base64' })).toBeNull();
    expect(lerPedido({ tipo: 'boleto', imagem: { tipo: 'image/jpeg', dados: 'QUJD' } })).toEqual({
      tipo: 'boleto',
      imagem: { tipo: 'image/jpeg', dados: 'QUJD' },
      pdf: null,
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

describe('funções da Vercel', () => {
  it('importam arquivos vizinhos com .js (o Node da Vercel não acha sem a extensão)', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const pasta = new URL('.', import.meta.url);
    for (const nome of readdirSync(pasta).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
      const texto = readFileSync(new URL(nome, pasta), 'utf8');
      const relativos = [...texto.matchAll(/from '(\.\.?\/[^']+)'/g)].map((m) => m[1]);
      for (const caminho of relativos) expect(caminho, `${nome}: ${caminho}`).toMatch(/\.js$/);
    }
  });
});
