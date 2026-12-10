import { describe, expect, it } from 'vitest';
import { conferenciaDaLigacao } from './ConfirmarLigacao';

const c = { valor: 15239, pagoEm: '2026-12-15', recebedor: 'SABESP S/A', agendado: false };
const b = { valor: 15239, vencimento: '2026-12-15', beneficiario: 'Sabesp', nota: 2 };

describe('confirmação antes de ligar o comprovante (pedido do dono em 10/12/2026)', () => {
  it('verde no que bate, cinza sem código igual', () => {
    const l = conferenciaDaLigacao(c, b);
    expect(l.map((x) => [x.item, x.tom])).toEqual([
      ['Código de pagamento', 'neutral'],
      ['Valor', 'success'],
      ['Nome', 'success'],
      ['Pago em / vence', 'success'],
    ]);
  });

  it('amarelo no valor, no nome e na data que não batem, dizendo a diferença', () => {
    const l = conferenciaDaLigacao(
      { ...c, valor: 15739, pagoEm: '2026-12-18', recebedor: 'Enel' },
      { ...b, nota: 3 },
    );
    expect(l.map((x) => x.tom)).toEqual(['success', 'warning', 'warning', 'warning']);
    expect(l[1]?.nota).toMatch(/^Pago R\$\s5 a mais/);
    expect(l[3]?.nota).toBe('3 dias depois do vencimento.');
  });

  it('sem valor ou nome não é diferença, é sem dado', () => {
    const l = conferenciaDaLigacao({ ...c, valor: null, recebedor: null }, b);
    expect(l[1]?.tom).toBe('neutral');
    expect(l[2]?.tom).toBe('neutral');
  });
});
