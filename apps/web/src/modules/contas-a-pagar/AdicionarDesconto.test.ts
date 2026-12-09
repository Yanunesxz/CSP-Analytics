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

describe('desconto em % (pedido do dono)', () => {
  it('calcula sobre o valor e arredonda ao centavo', async () => {
    const { descontoDigitado } = await import('../../data/queries/contas');
    expect(descontoDigitado('5%', 100000)).toBe(5000);
    expect(descontoDigitado('2,5 %', 12345)).toBe(309);
    expect(descontoDigitado('100%', 5000)).toBe(5000);
    expect(descontoDigitado('101%', 5000)).toBeNull();
    expect(descontoDigitado('5%', null)).toBeNull();
    expect(descontoDigitado('50,00', null)).toBe(5000);
  });

  it('avisa quando falta o valor ou a % passa de 100', () => {
    expect(erroDoDesconto('5%', null)).toBe('Sem o valor da conta não dá para calcular a %.');
    expect(erroDoDesconto('150%', 10000)).toBe('Escreva a % como 5 ou 2,5 (até 100).');
    expect(erroDoDesconto('10%', 10000)).toBeNull();
  });
});
