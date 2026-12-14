import type { ApiKpiDay, ApiKpiDays } from '@csp-mkt/shared';
import { describe, expect, it } from 'vitest';
import { diaADiaDaApi, nomeDoDia } from './dia-a-dia-api';

const HOJE: ApiKpiDay = {
  day: '2026-12-01',
  is_today: true,
  leads: 4,
  leads_internal_seller: 2,
  leads_field_rep: 1,
  leads_unassigned: 1,
  leads_contacted: 3,
  first_contact_minutes_median: 42,
  new_customers: 1,
  orders: 2,
  orders_total_cents: 50000,
  investment_cents: null,
  by_origin: [{ origin: 'meta', leads: 4 }],
  by_seller: [
    {
      code: 'REP-0001',
      nickname: null,
      name: 'Ana Souza',
      kind: 'internal_seller',
      leads: 2,
      leads_contacted: 1,
      orders: 1,
      orders_total_cents: 30000,
    },
  ],
};

function resposta(lidoEm: string | null): ApiKpiDays {
  return {
    days: [
      HOJE,
      { ...HOJE, day: '2026-11-30', is_today: false },
      { ...HOJE, day: '2026-11-24', is_today: false },
    ],
    today: '2026-12-01',
    coverage: { csp360: true, ads: false, contacts: true },
    has_data: true,
    crm_read_at: lidoEm,
    updated_at: lidoEm,
  };
}

describe('diaADiaDaApi', () => {
  it('só troca nomes e escreve o dia', () => {
    const r = diaADiaDaApi(resposta('2026-12-01T13:55:00Z'), {}, new Date('2026-12-01T14:00:00Z'));
    expect(r.dias.map((d) => d.nome)).toEqual(['Hoje', 'Ontem', 'ter, 24/11']);
    expect(r.dias[0]).toMatchObject({
      interessados: 4,
      comInterna: 2,
      comRepresentante: 1,
      semVendedor: 1,
      atendidos: 3,
      minutosAte1oContato: 42,
      investimento: null,
      vendedores: [
        {
          codigo: 'REP-0001',
          nomeNoCrm: 'Ana Souza',
          tipo: 'internal_seller',
          interessados: 2,
          atendidos: 1,
          pedidos: 1,
          valorDosPedidos: 30000,
        },
      ],
    });
    expect(r.leituraAntiga).toBe(false);
  });

  it('avisa só quando uma leitura agendada (03:00, 07:00, 12:30, 17:30) não rodou', () => {
    // 14:00 em São Paulo: a última leitura esperada foi a das 12:30 (15:30 UTC).
    const agora = new Date('2026-12-01T17:00:00Z');
    expect(diaADiaDaApi(resposta('2026-12-01T15:32:00Z'), {}, agora)).toMatchObject({
      leituraAntiga: false,
      proximaLeitura: '17:30',
    });
    expect(diaADiaDaApi(resposta('2026-12-01T10:05:00Z'), {}, agora).leituraAntiga).toBe(true);
    // 12:40: a das 12:30 ainda pode estar rodando; vale a das 07:00.
    expect(
      diaADiaDaApi(resposta('2026-12-01T10:05:00Z'), {}, new Date('2026-12-01T15:40:00Z')).leituraAntiga,
    ).toBe(false);
    // 01:00: vale a das 17:30 de ontem, e a próxima é a das 03:00.
    expect(
      diaADiaDaApi(resposta('2026-11-30T20:35:00Z'), {}, new Date('2026-12-01T04:00:00Z')),
    ).toMatchObject({
      leituraAntiga: false,
      proximaLeitura: '03:00',
    });
    expect(diaADiaDaApi(resposta(null), {}, agora).leituraAntiga).toBe(false);
  });

  it('nomeDoDia vira o mês e o ano sem fuso', () => {
    expect(nomeDoDia('2026-12-31', '2027-01-01')).toBe('Ontem');
    expect(nomeDoDia('2026-11-30', '2026-12-02')).toBe('seg, 30/11');
  });
});
