import { describe, expect, it } from 'vitest';
import { descricaoDoExcluido } from './Lixeira';

const base = {
  id: '1',
  code: 'CAP-0001',
  deleted_at: '2026-12-09T12:00:00Z',
  deleted_by: null,
  file_path: null,
};

describe('descricaoDoExcluido (decisão 0070)', () => {
  it('boleto: empresa, beneficiário, valor e vencimento', () => {
    expect(
      descricaoDoExcluido('bill', {
        ...base,
        company: 'cs',
        beneficiary: 'Sabesp',
        amount_cents: 12345,
        due_on: '2026-12-20',
      }),
    ).toMatch(/Sabesp · R\$\s?123,45 · vence 20\/12\/2026$/);
  });

  it('comprovante sem recebedor e repetido de outro', () => {
    expect(descricaoDoExcluido('receipt', { ...base, amount_cents: null, kept_code: 'COMP-0002' })).toBe(
      'Recebedor a cadastrar · valor a cadastrar · repetido de COMP-0002',
    );
  });
});
