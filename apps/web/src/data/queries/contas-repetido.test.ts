import { describe, expect, it } from 'vitest';
import { emOrdemDeCodigo, mensagemDoErro, repetidoDoErro } from './contas';

describe('comprovante repetido e ordem (decisão 0077)', () => {
  it('ordena pelo número do código, não pelo texto', () => {
    const lista = ['COMP-0010', 'COMP-0002', 'COMP-0100', 'COMP-0001'].map((codigo) => ({ codigo }));
    expect(emOrdemDeCodigo(lista).map((c) => c.codigo)).toEqual([
      'COMP-0001',
      'COMP-0002',
      'COMP-0010',
      'COMP-0100',
    ]);
  });

  it('separa o repetido certo da dúvida e ignora os outros 409', () => {
    expect(repetidoDoErro('CAP-409', 'COMP-0003')).toEqual({ de: 'COMP-0003', duvida: false });
    expect(repetidoDoErro('CAP-409', 'doubt:COMP-0003')).toEqual({ de: 'COMP-0003', duvida: true });
    expect(repetidoDoErro('CAP-409', 'stale')).toBeNull();
    expect(repetidoDoErro('CAP-422', 'COMP-0003')).toBeNull();
    expect(mensagemDoErro('CAP-409', 'doubt:COMP-0003')).toMatch(
      /^Parece o COMP-0003: .*outra data ou outro valor/,
    );
  });
});
