import { describe, expect, it } from 'vitest';
import { verDaUrl } from './Filtros';

describe('o que o Resumo mostra embaixo das frases (?ver=)', () => {
  it('abre no dia a dia; só "mes" mostra o mês', () => {
    expect(verDaUrl(null)).toBe('dia');
    expect(verDaUrl('dia')).toBe('dia');
    expect(verDaUrl('mes')).toBe('mes');
    expect(verDaUrl('qualquer')).toBe('dia');
  });
});
