// api.kpi_days, o card "Dia a dia" do Resumo (decisão 0053): os últimos 14 dias, de hoje para trás, com os leads do dia
// e com quem estão (vendedora interna, representante ou ninguém), os clientes novos, os pedidos e o gasto.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, usuario } from '../apoio/banco';
import { DONO, EX_GESTOR, GESTOR, SEM_PERFIL } from '../apoio/usuarios';

interface Dia {
  day: string;
  is_today: boolean;
  leads: number | null;
  leads_internal_seller: number | null;
  leads_field_rep: number | null;
  leads_unassigned: number | null;
  leads_contacted: number | null;
  first_contact_minutes_median: number | null;
  new_customers: number | null;
  orders: number | null;
  orders_total_cents: number | null;
  investment_cents: number | null;
  by_origin: { origin: string; leads: number }[] | null;
  by_seller:
    | {
        code: string;
        nickname: string | null;
        name: string | null;
        kind: string;
        leads: number;
        leads_contacted: number | null;
        orders: number;
        orders_total_cents: number;
      }[]
    | null;
}
interface Resposta {
  days: Dia[];
  today: string;
  has_data: boolean;
  crm_read_at: string | null;
  coverage: { csp360: boolean; ads: boolean };
}

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
});

afterAll(async () => {
  await db.close();
});

const C1 = '00000000-0000-4000-8000-0000000009c1';
const C2 = '00000000-0000-4000-8000-0000000009c2';
const C3 = '00000000-0000-4000-8000-0000000009c3';
const C4 = '00000000-0000-4000-8000-0000000009c4';

/**
 * Hoje é 20/11/2026, 15 h em São Paulo; o CRM foi lido às 14:55.
 *   NEG-1 (hoje, 09 h): com a interna Ana;  NEG-2 (hoje, 10 h): com o representante Carlos;
 *   SDR-3 (hoje, 11 h): virou o negócio "SDR WhatsApp" NEG-3 (hoje, data pura), com a interna Bia;
 *   NEG-4 (hoje, 12 h): sem responsável;  NEG-5 (ontem): com a Ana, e o 1º pedido dele saiu hoje (R$ 300,00).
 */
async function preparar(s: Sessao): Promise<{ ana: string; bia: string }> {
  const [ana, carlos, bia] = await s.linhas<{ id: string; code: string }>(`
    insert into mkt.sales_reps (external_id, crm_role, display_name, last_seen_at)
    values ('u-1', 'internal_seller', 'Ana Souza', now()), ('u-2', 'field_rep', 'Carlos Lima', now()),
           ('u-3', 'internal_seller', 'Bia Reis', now())
    returning id, code`);
  await s.exec(`
    insert into test.clock (now_at) values ('2026-11-20 15:00:00-03');
    update mkt.connectors set first_success_at = '2026-11-20 14:55:00-03', last_success_at = '2026-11-20 14:55:00-03'
     where code = 'csp360';
    insert into mkt.crm_customers (id, external_id, code, crm_status, source_created_at, last_seen_at)
    values ('${C1}', 'c1', 'CLI-1', 'prospect', '2026-11-20 09:00:00-03', now()),
           ('${C2}', 'c2', 'CLI-2', 'prospect', '2026-11-20 10:00:00-03', now()),
           ('${C3}', 'c3', 'CLI-3', 'prospect', '2026-11-20 11:00:00-03', now()),
           ('${C4}', 'c4', 'CLI-4', 'active', '2026-11-19 10:00:00-03', now());
    insert into mkt.crm_leads (kind, external_id, code, brand_id, customer_id, crm_origin_raw, assigned_rep_id,
                               source_created_at, last_seen_at)
    select v.kind::mkt.lead_kind, v.ext, v.code, case when v.marca then b.id end, v.cli::uuid, v.origem,
           v.rep::uuid, v.em::timestamptz, now()
      from mkt.brands b,
           (values ('deal', 'n1', 'NEG-1', true, '${C1}', null, '${ana!.id}', '2026-11-20 09:00:00-03'),
                   ('deal', 'n2', 'NEG-2', true, '${C2}', null, '${carlos!.id}', '2026-11-20 10:00:00-03'),
                   ('sdr', 's3', 'SDR-3', false, '${C3}', null, null, '2026-11-20 11:00:00-03'),
                   ('deal', 'n3', 'NEG-3', true, '${C3}', 'sdr whatsapp', '${bia!.id}', '2026-11-20 00:00:00+00'),
                   ('deal', 'n4', 'NEG-4', true, '${C1}', null, null, '2026-11-20 12:00:00-03'),
                   ('deal', 'n5', 'NEG-5', true, '${C4}', null, '${ana!.id}', '2026-11-19 10:00:00-03'))
             as v(kind, ext, code, marca, cli, origem, rep, em)
     where b.code = 'cs';
    insert into mkt.crm_orders (external_id, brand_id, customer_id, sales_rep_id, status, total_cents, sent_at,
                                source_created_at, last_seen_at)
    select 'p5', b.id, '${C4}', '${bia!.id}', 'sent', 30000, '2026-11-20 13:00:00-03', '2026-11-20 13:00:00-03', now()
      from mkt.brands b where b.code = 'cs';`);
  return { ana: ana!.code, bia: bia!.code };
}

async function dias(s: Sessao, filtros: Record<string, unknown> = {}): Promise<Resposta> {
  return s.valor<Resposta>('select api.kpi_days($1::jsonb)', [JSON.stringify(filtros)]);
}

describe('api.kpi_days', () => {
  it('14 dias de hoje para trás, com os leads do dia e com quem estão', async () => {
    await caso(db, postgres, async (s) => {
      const { ana, bia } = await preparar(s);
      await s.como(usuario(DONO));
      const r = await dias(s);
      expect(r.today).toBe('2026-11-20');
      expect(r.has_data).toBe(true);
      expect(r.days).toHaveLength(14);
      expect(r.days[0]?.day).toBe('2026-11-20');
      expect(r.days[13]?.day).toBe('2026-11-07');
      const [hoje, ontem] = r.days;
      expect(hoje).toMatchObject({
        is_today: true,
        // O negócio da conversão do SDR conta uma vez, como o lead do SDR.
        leads: 4,
        leads_internal_seller: 2,
        leads_field_rep: 1,
        leads_unassigned: 1,
        new_customers: 1,
        orders: 1,
        orders_total_cents: 30000,
        // Sem conta de anúncio lida: "Sem dados", nunca 0.
        investment_cents: null,
      });
      // O lead do SDR fica com quem tem o negócio da conversão. Por vendedor: quem atendeu e quem vendeu (pedido
      // enviado); as internas primeiro, quem vendeu mais em cima.
      expect(hoje?.by_seller?.map((v) => [v.code, v.kind, v.leads, v.orders, v.orders_total_cents])).toEqual([
        [bia, 'internal_seller', 1, 1, 30000],
        [ana, 'internal_seller', 1, 0, 0],
        [expect.any(String), 'field_rep', 1, 0, 0],
      ]);
      expect(hoje?.by_seller?.[1]?.name).toBe('Ana Souza');
      expect(hoje?.by_origin?.reduce((t, o) => t + o.leads, 0)).toBe(4);
      expect(ontem).toMatchObject({ is_today: false, leads: 1, leads_internal_seller: 1, new_customers: 0 });
      // Dia parado: as internas aparecem com zero; o representante, não.
      expect(r.days[5]).toMatchObject({ leads: 0, by_origin: [] });
      expect(r.days[5]?.by_seller?.map((v) => [v.code, v.leads, v.orders])).toEqual([
        [ana, 0, 0],
        [bia, 0, 0],
      ]);
    });
  });

  it('a marca recorta; sem o CSP 360 lido, tudo "Sem dados"', async () => {
    await caso(db, postgres, async (s) => {
      await preparar(s);
      await s.como(usuario(DONO));
      const plumene = await dias(s, { brand: 'plumene' });
      // Tudo é da Corpo Sensual (o lead do SDR ganha a marca do negócio da conversão).
      expect(plumene.days[0]).toMatchObject({ leads: 0, new_customers: 0, orders: 0 });
      expect(plumene.days[0]?.by_seller?.every((v) => v.leads === 0 && v.orders === 0)).toBe(true);
      expect((await dias(s, { brand: 'cs' })).days[0]).toMatchObject({ leads: 4, orders: 1 });
    });
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 15:00:00-03');`);
      await s.como(usuario(DONO));
      const r = await dias(s);
      expect(r.has_data).toBe(false);
      expect(r.days[0]).toMatchObject({ leads: null, by_seller: null, investment_cents: null });
    });
  });

  it('atendeu: o contato da equipe depois da chegada, por WhatsApp ou atividade (decisão 0087)', async () => {
    await caso(db, postgres, async (s) => {
      const { ana, bia } = await preparar(s);
      await s.como(usuario(DONO));
      // Sem nenhum contato lido: "Sem dados", nunca 0.
      const antes = await dias(s);
      expect(antes.days[0]).toMatchObject({ leads_contacted: null, first_contact_minutes_median: null });
      expect(antes.days[0]?.by_seller?.[0]?.leads_contacted).toBeNull();

      await s.como(postgres);
      // CLI-1 (NEG-1 às 09 h e NEG-4 às 12 h): WhatsApp de 08 h às 09h30 nesse dia. Para o NEG-1, o 1º depois da
      //   chegada sai pela última do dia (09h30, 30 min); para o NEG-4, nada depois das 12 h: não atendido.
      // CLI-3 (SDR-3 às 11 h, com a Bia): ligação registrada no NEG-3 às 11h20 (20 min).
      // CLI-2 (NEG-2, do representante): WhatsApp só de ontem, antes da chegada: não atendido.
      await s.exec(`
        insert into mkt.crm_contacts (kind, external_id, customer_id, lead_id, activity_type, first_at, last_at, sent,
                                      last_seen_at)
        values ('whatsapp_day', 'k1:2026-11-20', '${C1}', null, null, '2026-11-20 08:00:00-03',
                '2026-11-20 09:30:00-03', 3, now()),
               ('whatsapp_day', 'k2:2026-11-19', '${C2}', null, null, '2026-11-19 16:00:00-03',
                '2026-11-19 16:00:00-03', 1, now()),
               ('deal_activity', 'a1', null, (select id from mkt.crm_leads where external_id = 'n3'), 'ligacao',
                '2026-11-20 11:20:00-03', '2026-11-20 11:20:00-03', null, now());`);
      await s.como(usuario(DONO));
      const r = await dias(s);
      expect(r.days[0]).toMatchObject({ leads: 4, leads_contacted: 2, first_contact_minutes_median: 25 });
      const porCodigo = Object.fromEntries(
        (r.days[0]?.by_seller ?? []).map((v) => [v.code, v.leads_contacted]),
      );
      expect(porCodigo[ana]).toBe(1);
      expect(porCodigo[bia]).toBe(1);
      // O NEG-5 de ontem, de outro cliente, não foi procurado.
      expect(r.days[1]).toMatchObject({ leads: 1, leads_contacted: 0, first_contact_minutes_median: null });
    });
  });

  it('o gestor de tráfego lê; sem perfil ativo é KPI-403; filtro desconhecido é KPI-400', async () => {
    await caso(db, usuario(GESTOR), async (s) => {
      expect((await dias(s)).days).toHaveLength(14);
      const e = await s.erro('PT400', `select api.kpi_days('{"dia": "2026-11-20"}')`);
      expect(e.message).toBe('KPI-400');
    });
    for (const quem of [usuario(EX_GESTOR), usuario(SEM_PERFIL)]) {
      await caso(db, quem, async (s) => {
        const e = await s.erro('PT403', `select api.kpi_days('{}')`);
        expect(e.message).toBe('KPI-403');
      });
    }
  });
});
