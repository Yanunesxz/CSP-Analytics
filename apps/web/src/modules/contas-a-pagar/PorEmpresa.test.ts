import { describe, expect, it } from 'vitest';
import { alertaDaEmpresa, empresasDaApi } from './PorEmpresa';
import { POR_EMPRESA_DE_EXEMPLO } from './exemplo';

describe('resumo por empresa (decisão 0088)', () => {
  it('a Plumene vem primeiro e os meses ficam do mais antigo ao mais novo', () => {
    const e = empresasDaApi(POR_EMPRESA_DE_EXEMPLO);
    expect(e[0]?.empresa).toBe('plumene');
    expect(e[0]?.meses[0]?.mes).toBe('2026-01');
    expect(e[0]?.meses.at(-1)?.mes).toBe('2026-12');
  });

  it('avisa a vencida antes da que vence na semana', () => {
    const [plumene, alune, natural] = empresasDaApi(POR_EMPRESA_DE_EXEMPLO);
    expect(plumene && alertaDaEmpresa(plumene)).toEqual({
      tom: 'danger',
      texto: '1 conta vencida sem pagar: R$\u00a02.100.',
    });
    expect(alune && alertaDaEmpresa(alune).tom).toBe('warning');
    expect(natural && alertaDaEmpresa(natural).tom).toBeNull();
  });
});
