import { describe, expect, it } from 'vitest';
import { efeitoDaExclusao, type ComprovanteDaConta } from './ComprovantesDaConta';

const c = (id: string, is_scheduled = false): ComprovanteDaConta => ({
  id,
  code: `COMP-${id}`,
  is_scheduled,
  amount_cents: 1000,
  paid_on: '2026-12-09',
  file_path: `comprovantes/${id}.pdf`,
  file_name: null,
});

describe('efeitoDaExclusao (decisão 0074)', () => {
  it('o único pagamento: a conta volta a pendente', () => {
    expect(efeitoDaExclusao([c('1')], c('1'))).toBe('A conta volta a pendente.');
  });

  it('o único agendamento: deixa de ser agendada, mesmo com o pagamento ligado', () => {
    const lista = [c('1'), c('2', true)];
    expect(efeitoDaExclusao(lista, lista[1]!)).toBe('A conta deixa de ser agendada.');
  });

  it('com outro igual: a conta fica como está', () => {
    const lista = [c('1'), c('2')];
    expect(efeitoDaExclusao(lista, lista[0]!)).toMatch(/continua como está/);
  });
});
