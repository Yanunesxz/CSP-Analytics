// api.kpi_acquisition, a Chegada de clientes (docs/dados/metricas.md, seção 6.2): as contas da Visão geral, a conversão
// por lead, a matriz marca × canal do custo, o funil acumulado, as quebras e as opções. Os dados são os mesmos do teste da
// Visão geral (overview.test.ts): a conta Meta da Corpo Sensual e quatro clientes do CSP 360.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, usuario } from '../apoio/banco';
import { DONO, SEM_PERFIL } from '../apoio/usuarios';

const CONTA = '00000000-0000-4000-8000-0000000007a1';
const CAMPANHA = '00000000-0000-4000-8000-0000000007b1';
const CAMPANHA_FUNDO = '00000000-0000-4000-8000-0000000007b2';

type Metrica = { current: number | null; previous: number | null; variation: number | null };
interface Celula {
  platform: string | null;
  cost_per_new_customer: Metrica;
  new_customers: Metrica;
}
interface Resposta {
  has_data: boolean;
  leads: Metrica;
  new_customers: Metrica;
  cost_per_new_customer: Metrica;
  cost_not_applicable: string | null;
  lead_to_customer_rate: Metrica;
  converted_leads: number | null;
  matrix: { platforms: (string | null)[]; rows: { brand: string | null; cells: Celula[] }[] } | null;
  funnel: { stage: string; total: Metrica; from_previous: number | null; from_total: number | null }[];
  days_to_first_order: number | null;
  leads_without_brand: number | null;
  by_origin: { origin: string; leads: number; converted: number; rate: number | null }[];
  by_brand: { brand: string; leads: number; converted: number }[];
  cohort: { month: string; leads: number; converted: number }[];
  by_sales_rep: unknown[];
  leads_without_sales_rep: number | null;
  options: { campaigns: { value: string; label: string }[]; sales_reps: unknown[] };
}

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
});

afterAll(async () => {
  await db.close();
});

/** Hoje é 20/11/2026, 10 h em São Paulo. A conta Meta da Corpo Sensual gastou em 08, 15, 19 e 20/11. */
async function prepararMeta(s: Sessao, opcoes: { comBase?: boolean } = {}): Promise<void> {
  const comBase = opcoes.comBase ?? true;
  await s.exec(`
    insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');
    insert into mkt.ad_accounts (id, brand_id, platform, source, external_id, name, first_read_at)
    select '${CONTA}', b.id, 'meta', 'meta_ads', '900000000000777', 'Conta CS', ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'}
      from mkt.brands b where b.code = 'cs';
    update mkt.connectors set first_success_at = ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'},
                              last_success_at = ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'}
     where code = 'meta';
    insert into mkt.campaigns (id, ad_account_id, brand_id, platform, source, external_id, name, status, managed_by)
    select v.id::uuid, a.id, a.brand_id, a.platform, a.source, v.ext, v.nome, 'active', v.op::mkt.operator
      from mkt.ad_accounts a,
           (values ('${CAMPANHA}', '1201', 'cs-topo', 'human'), ('${CAMPANHA_FUNDO}', '1202', 'cs-fundo', 'human'))
             as v(id, ext, nome, op)
     where a.id = '${CONTA}';
    insert into mkt.ad_campaign_daily (campaign_id, brand_id, platform, metric_on, spend_cents, impressions, clicks,
                                       source, fetched_at)
    select c.id, c.brand_id, c.platform, v.dia::date, v.gasto, v.imp, v.cli, 'meta_ads', now()
      from mkt.campaigns c,
           (values ('${CAMPANHA}', '2026-11-08', 10000, 1000, 10),
                   ('${CAMPANHA}', '2026-11-15', 20000, 2000, 20),
                   ('${CAMPANHA_FUNDO}', '2026-11-19', 5000, 500, 5),
                   ('${CAMPANHA}', '2026-11-20', 7000, 700, 7)) as v(camp, dia, gasto, imp, cli)
     where c.id = v.camp::uuid;`);
}

/**
 * O CSP 360 sobre a mídia de prepararMeta (hoje 20/11). Quatro clientes da Corpo Sensual:
 *   A: lead do site com UTM da campanha 1201 em 15/11 e 1º pedido enviado em 17/11 (R$ 500,00): novo e atribuído;
 *   B: lead sem UTM em 16/11 e 1º pedido enviado em 18/11 (R$ 200,00): novo, sem campanha;
 *   C: lead do SDR, sem marca, em 19/11, sem pedido;
 *   D: pedido enviado em 18/11 (R$ 100,00), mas o ERP já o via comprando a marca em janeiro: não é novo.
 */
async function prepararCrm(s: Sessao): Promise<void> {
  await s.exec(`
    update mkt.connectors set first_success_at = '2026-11-20 09:00:00-03', last_success_at = '2026-11-20 09:00:00-03'
     where code = 'csp360';
    insert into mkt.crm_customers (id, external_id, code, crm_status, source_created_at, last_seen_at)
    values ('00000000-0000-4000-8000-0000000007c1', 'a', 'CLI-A', 'active', '2026-11-15 10:00:00-03', now()),
           ('00000000-0000-4000-8000-0000000007c2', 'b', 'CLI-B', 'active', '2026-11-16 10:00:00-03', now()),
           ('00000000-0000-4000-8000-0000000007c3', 'c', 'CLI-C', 'prospect', '2026-11-19 10:00:00-03', now()),
           ('00000000-0000-4000-8000-0000000007c4', 'd', 'CLI-D', 'active', '2025-01-01 10:00:00-03', now());
    insert into mkt.crm_leads (kind, external_id, code, brand_id, customer_id, utm_source, utm_medium, utm_campaign,
                               source_created_at, last_seen_at)
    select v.kind::mkt.lead_kind, v.ext, v.code, case when v.marca then b.id end, v.cli::uuid, v.src, v.med, v.camp,
           v.em::timestamptz, now()
      from mkt.brands b,
           (values ('deal', 'n-a', 'NEG-A', true, '00000000-0000-4000-8000-0000000007c1', 'facebook', 'cpc', '1201',
                    '2026-11-15 10:00:00-03'),
                   ('deal', 'n-b', 'NEG-B', true, '00000000-0000-4000-8000-0000000007c2', null, null, null,
                    '2026-11-16 10:00:00-03'),
                   ('sdr', 's-c', 'SDR-C', false, '00000000-0000-4000-8000-0000000007c3', null, null, null,
                    '2026-11-19 10:00:00-03'))
             as v(kind, ext, code, marca, cli, src, med, camp, em)
     where b.code = 'cs';
    insert into mkt.crm_orders (external_id, brand_id, customer_id, status, total_cents, sent_at, source_created_at,
                                last_seen_at)
    select v.ext, b.id, v.cli::uuid, 'sent', v.total, v.em::timestamptz, v.em::timestamptz, now()
      from mkt.brands b,
           (values ('p-a', '00000000-0000-4000-8000-0000000007c1', 50000, '2026-11-17 10:00:00-03'),
                   ('p-b', '00000000-0000-4000-8000-0000000007c2', 20000, '2026-11-18 10:00:00-03'),
                   ('p-d', '00000000-0000-4000-8000-0000000007c4', 10000, '2026-11-18 11:00:00-03'))
             as v(ext, cli, total, em)
     where b.code = 'cs';
    insert into mkt.crm_customer_brands (customer_id, brand_id, erp_earliest_purchase_on, last_seen_at)
    select '00000000-0000-4000-8000-0000000007c4', b.id, '2026-01-10', now() from mkt.brands b where b.code = 'cs';`);
}

async function kpi(s: Sessao, filtros: Record<string, unknown>): Promise<Resposta> {
  return s.valor<Resposta>('select api.kpi_acquisition($1::jsonb)', [JSON.stringify(filtros)]);
}

describe('api.kpi_acquisition', () => {
  it('bate com a Visão geral e conta a conversão por lead', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days', compare: false });
      expect(r.has_data).toBe(true);
      expect(r.leads.current).toBe(3);
      expect(r.new_customers.current).toBe(2);
      expect(r.cost_per_new_customer.current).toBe(32000);
      expect(r.cost_not_applicable).toBeNull();
      expect(r.converted_leads).toBe(2);
      expect(r.lead_to_customer_rate.current).toBeCloseTo(0.6667, 4);
      expect(r.leads_without_brand).toBe(1);
      expect(r.days_to_first_order).toBe(2);
      expect(r.leads_without_sales_rep).toBe(3);
    });
  });

  it('funil acumulado pela ordem das etapas, com as taxas', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days', compare: false });
      expect(r.funnel.map((e) => e.stage)).toEqual([
        'lead',
        'prospect',
        'registered',
        'first_order',
        'invoiced',
      ]);
      expect(r.funnel.map((e) => e.total.current)).toEqual([3, 3, 2, 2, 0]);
      expect(r.funnel[0]?.from_previous).toBeNull();
      expect(r.funnel[3]?.from_total).toBeCloseTo(0.6667, 4);
    });
  });

  it('matriz marca × canal com "As duas" e "Todos os canais" por último', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days', compare: false });
      expect(r.matrix?.platforms).toEqual(['meta', 'tiktok', 'google', null]);
      expect(r.matrix?.rows.map((l) => l.brand)).toEqual(['cs', 'plumene', null]);
      const cs = r.matrix?.rows[0];
      expect(cs?.cells.find((c) => c.platform === 'meta')?.cost_per_new_customer.current).toBe(32000);
      expect(cs?.cells.at(-1)?.platform).toBeNull();
    });
  });

  it('origem paga vira canal no custo; origem sem mídia e representante: "Não se aplica"', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const meta = await kpi(s, { period: 'last_7_days', compare: false, origin: 'meta' });
      expect(meta.cost_not_applicable).toBeNull();
      expect(meta.cost_per_new_customer.current).toBe(32000);
      expect(meta.leads.current).toBe(1);
      const sdr = await kpi(s, { period: 'last_7_days', compare: false, origin: 'sdr' });
      expect(sdr.cost_not_applicable).toBe('origin');
      expect(sdr.cost_per_new_customer.current).toBeNull();
      expect(sdr.matrix).toBeNull();
    });
  });

  it('por origem, por marca (só em "As duas"), coorte de 4 meses e opções de campanha', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days', compare: false });
      expect(r.by_origin.reduce((t, o) => t + o.leads, 0)).toBe(3);
      expect(r.by_brand.map((b) => [b.brand, b.leads])).toEqual([
        ['cs', 3],
        ['plumene', 1],
      ]);
      expect(r.cohort.map((c) => c.month)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
      expect(r.cohort.at(-1)?.leads).toBe(3);
      expect(r.options.campaigns.map((c) => c.label)).toEqual(['cs-fundo', 'cs-topo']);
      const soCs = await kpi(s, { period: 'last_7_days', compare: false, brand: 'cs' });
      expect(soCs.by_brand).toEqual([]);
    });
  });

  it('sem o CSP 360, tudo "Sem dados"; sem perfil é KPI-403', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days', compare: false });
      expect(r.has_data).toBe(false);
      expect(r.leads.current).toBeNull();
      expect(r.converted_leads).toBeNull();
      expect(r.funnel).toEqual([]);
    });
    await caso(db, usuario(SEM_PERFIL), async (s) => {
      const e = await s.erro('PT403', `select api.kpi_acquisition('{}')`);
      expect(e.message).toBe('KPI-403');
    });
  });
});
