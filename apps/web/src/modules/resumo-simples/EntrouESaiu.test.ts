import { describe, expect, it } from 'vitest';
import { entrouESaiuDaApi, textoDaDiferenca } from './EntrouESaiu';

describe('quanto entrou e quanto saiu (decisão 0088)', () => {
  it('lê o que o banco mandou, sem somar nada', () => {
    const meses = entrouESaiuDaApi({
      has_data: true,
      updated_at: null,
      months: [
        {
          month: '2026-12',
          is_partial: true,
          in_cents: 50000,
          out_cents: 60000,
          balance_cents: -10000,
          out_by_company: [{ company: 'cs', out_cents: 60000 }],
        },
      ],
    });
    expect(meses).toEqual([
      {
        mes: '2026-12',
        parcial: true,
        entrou: 50000,
        saiu: 60000,
        diferenca: -10000,
        saiuPorEmpresa: [{ empresa: 'cs', saiu: 60000 }],
      },
    ]);
  });

  it('diz se sobrou ou faltou', () => {
    expect(textoDaDiferenca(1000)).toBe('Sobrou R$\u00a010');
    expect(textoDaDiferenca(-1000)).toBe('Faltou R$\u00a010');
    expect(textoDaDiferenca(0)).toBe('Empatou');
  });
});
