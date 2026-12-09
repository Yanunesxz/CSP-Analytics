import { describe, expect, it } from 'vitest';
import { erroDoDesconto } from './AdicionarDesconto';

describe('erroDoDesconto (decisão 0069)', () => {
  it('em branco tira o desconto', () => {
    expect(erroDoDesconto('', 10000)).toBeNull();
    expect(erroDoDesconto('   ', null)).toBeNull();
  });

  it('aceita vírgula ou ponto até o valor', () => {
    expect(erroDoDesconto('50,00', 10000)).toBeNull();
    expect(erroDoDesconto('100.00', 10000)).toBeNull();
  });

  it('recusa passar do valor ou texto que não é dinheiro', () => {
    expect(erroDoDesconto('100,01', 10000)).toBe('O desconto não pode passar do valor.');
    expect(erroDoDesconto('abc', 10000)).toBe('Escreva o desconto como 50,00.');
  });
});
