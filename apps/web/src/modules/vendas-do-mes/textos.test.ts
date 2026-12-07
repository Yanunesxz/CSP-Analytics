import { describe, expect, it } from 'vitest';
import { diaDaVenda, nomeDoMes, textoDoControl } from './textos';

describe('palavras de Vendas do mês', () => {
  it('nome do mês e dia, sem fuso', () => {
    expect(nomeDoMes('2026-12')).toBe('dezembro de 2026');
    expect(nomeDoMes('2026-08')).toBe('agosto de 2026');
    expect(diaDaVenda('2026-12-05')).toBe('05/12');
  });

  it('o aviso do Control diz a marca e o mês', () => {
    expect(textoDoControl(['cs'], '2026-11')).toContain('novembro de 2026');
    expect(textoDoControl(['cs'], '2026-11')).toContain('Corpo Sensual');
  });
});
