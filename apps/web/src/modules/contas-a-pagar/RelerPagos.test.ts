import { describe, expect, it } from 'vitest';
import { correcaoDoPago } from './RelerPagos';

describe('correcaoDoPago (decisão 0072: valor líquido)', () => {
  const ligado = { amount_cents: 102142, paid_on: '2026-12-09', bill_paid_cents: 102142 };

  it('troca o valor do título pelo líquido lido', () => {
    expect(correcaoDoPago(ligado, { valorCentavos: 85432, pagoEm: '2026-12-09' })).toEqual({
      amount_cents: 85432,
    });
  });

  it('já certo: não muda nada', () => {
    const certo = { amount_cents: 85432, paid_on: '2026-12-09', bill_paid_cents: 85432 };
    expect(correcaoDoPago(certo, { valorCentavos: 85432, pagoEm: '2026-12-10' })).toBeNull();
  });

  it('o comprovante certo e a conta com outro pago: corrige a conta', () => {
    const conta = { amount_cents: 85432, paid_on: '2026-12-09', bill_paid_cents: 102142 };
    expect(correcaoDoPago(conta, { valorCentavos: 85432, pagoEm: null })).toEqual({ amount_cents: 85432 });
  });

  it('sem valor lido não mexe; data só se faltava', () => {
    expect(correcaoDoPago(ligado, { valorCentavos: null, pagoEm: '2026-12-01' })).toBeNull();
    expect(
      correcaoDoPago({ ...ligado, paid_on: null }, { valorCentavos: 102142, pagoEm: '2026-12-01' }),
    ).toEqual({ paid_on: '2026-12-01' });
  });
});
