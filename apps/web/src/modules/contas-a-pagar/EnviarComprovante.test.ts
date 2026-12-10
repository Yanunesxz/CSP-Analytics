import { describe, expect, it } from 'vitest';
import { ajusteDoComprovante } from './EnviarComprovante';

const vazio = { valor: null, pagoEm: null, recebedor: null, agendado: false };
const lido = {
  idPix: null,
  valorCentavos: 48731,
  pagoEm: '2026-12-09',
  recebedor: 'Enel',
  linha: '83640000000487310048100012345678901234567890',
  agendado: false,
};

describe('ajusteDoComprovante (decisão 0071: Reler os sem valor)', () => {
  it('preenche o que faltava com o que a releitura achou', () => {
    expect(ajusteDoComprovante(vazio, lido)).toEqual({
      amount_cents: 48731,
      paid_on: '2026-12-09',
      payee: 'Enel',
      digitable_line: lido.linha,
    });
  });

  it('não troca o que já estava preenchido', () => {
    const c = { valor: 100, pagoEm: '2026-12-01', recebedor: 'Outro', agendado: false };
    expect(ajusteDoComprovante(c, { ...lido, linha: null })).toBeNull();
  });

  it('Reler todos com a IA (0082): corrige o que estava gravado errado e deixa o que bate', () => {
    const c = { valor: 100, pagoEm: '2026-12-09', recebedor: 'Enel', agendado: false };
    expect(ajusteDoComprovante(c, { ...lido, linha: null }, true)).toEqual({ amount_cents: 48731 });
    expect(ajusteDoComprovante({ ...c, valor: 48731 }, { ...lido, linha: null }, true)).toBeNull();
    expect(ajusteDoComprovante(c, { ...lido, valorCentavos: null, linha: null }, true)).toBeNull();
  });

  it('marca agendamento quando a releitura acha', () => {
    expect(
      ajusteDoComprovante(vazio, {
        ...lido,
        valorCentavos: null,
        pagoEm: null,
        recebedor: null,
        linha: null,
        agendado: true,
      }),
    ).toEqual({
      is_scheduled: true,
    });
  });

  it('sem nada lido, não muda nada', () => {
    expect(
      ajusteDoComprovante(vazio, {
        idPix: null,
        valorCentavos: null,
        pagoEm: null,
        recebedor: null,
        linha: null,
        agendado: false,
      }),
    ).toBeNull();
  });
});
