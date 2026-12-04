// api.kpi_months, o Resumo simples no banco (docs/dados/metricas.md, seções 3.4 a 3.6, 4.3 e 6.1): os números de cada
// mês, do mais novo para o mais antigo, com as mesmas contas da Visão geral, a linha de cada marca em "As duas" e
// "Sem dados" (nulo) no mês inteiro antes do primeiro dado de uma fonte.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, usuario } from '../apoio/banco';
import { DONO, EX_GESTOR, GESTOR, SEM_PERFIL } from '../apoio/usuarios';

const CONTA = '00000000-0000-4000-8000-0000000007a1';
const CAMPANHA = '00000000-0000-4000-8000-0000000007b1';
const CAMPANHA_FUNDO = '00000000-0000-4000-8000-0000000007b2';
const PROPRIEDADE = '00000000-0000-4000-8000-0000000007d1';

interface Numeros {
  investment_cents: number | null;
  leads: number | null;
  new_customers: number | null;
  attributed_new_customers: number | null;
  cost_per_new_customer_cents: number | null;
  orders: number | null;
  orders_total_cents: number | null;
}
interface Origem {
  origin: string;
  leads: number;
  new_customers: number;
  attributed_new_customers: number;
  investment_cents: number | null;
  cost_per_new_customer_cents: number | null;
}
interface Mes extends Numeros {
  by_origin: Origem[] | null;
  site: { sessions: number; by_channel: { channel: string; sessions: number }[] } | null;
  month: string;
  from: string;
  to: string;
  is_partial: boolean;
  by_brand: (Numeros & { brand: string })[];
}
interface Resposta {
  has_data: boolean;
  months: Mes[];
  coverage: { ads: boolean; csp360: boolean; ads_since: string | null; csp360_since: string | null };
}

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
});

afterAll(async () => {
  await db.close();
});

/** Hoje é 20/11/2026, 10 h em São Paulo. A conta Meta da Corpo Sensual gastou em 10/10 e em 08, 15, 19 e 20/11. */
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
           (values ('${CAMPANHA}', '2026-10-10', 15000, 1500, 15),
                   ('${CAMPANHA}', '2026-11-08', 10000, 1000, 10),
                   ('${CAMPANHA}', '2026-11-15', 20000, 2000, 20),
                   ('${CAMPANHA_FUNDO}', '2026-11-19', 5000, 500, 5),
                   ('${CAMPANHA}', '2026-11-20', 7000, 700, 7)) as v(camp, dia, gasto, imp, cli)
     where c.id = v.camp::uuid;`);
}

/**
 * O CSP 360 em novembro (o mesmo da Visão geral):
 *   A: lead com UTM da campanha 1201 em 15/11 e 1º pedido em 17/11 (R$ 500,00): novo e atribuído;
 *   B: lead sem UTM em 16/11 e 1º pedido em 18/11 (R$ 200,00): novo, sem campanha;
 *   C: lead do SDR, sem marca, em 19/11, sem pedido;
 *   D: pedido em 18/11 (R$ 100,00), mas o ERP já o via comprando em janeiro: não é novo.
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

/** O GA4 da Corpo Sensual em novembro: 10 visitas do Instagram em 17/11 e 20 da busca em 18/11. */
async function prepararGa4(s: Sessao): Promise<void> {
  await s.exec(`
    insert into mkt.web_properties (id, brand_id, kind, source, external_id, host, first_read_at)
    select '${PROPRIEDADE}', b.id, 'ga4_property', 'ga4', '123456789', 'corposensual.example', '2026-11-20 09:00:00-03'
      from mkt.brands b where b.code = 'cs';
    update mkt.connectors set first_success_at = '2026-11-20 09:00:00-03', last_success_at = '2026-11-20 09:00:00-03'
     where code = 'ga4';
    insert into mkt.ga4_traffic_daily (web_property_id, brand_id, metric_on, session_source, session_medium,
                                       channel_group_raw, sessions, lead_events, fetched_at)
    select w.id, w.brand_id, v.dia::date, v.origem, v.meio, v.canal, v.sessoes, 0, '2026-11-20 09:00:00-03'
      from mkt.web_properties w,
           (values ('2026-11-17', 'instagram', 'social', 'Organic Social', 10),
                   ('2026-11-18', 'google', 'organic', 'Organic Search', 20)) as v(dia, origem, meio, canal, sessoes)
     where w.id = '${PROPRIEDADE}';`);
}

async function meses(s: Sessao, filtros: Record<string, unknown> = {}): Promise<Resposta> {
  return s.valor<Resposta>('select api.kpi_months($1::jsonb)', [JSON.stringify(filtros)]);
}

describe('api.kpi_months', () => {
  it('um item por mês, do mais novo ao mais antigo, com as contas da Visão geral', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await meses(s, { period: 'this_month', compare: true });
      expect(r.has_data).toBe(true);
      expect(r.months.map((m) => [m.month, m.is_partial])).toEqual([
        ['2026-11', true],
        ['2026-10', false],
      ]);
      const [nov, out] = r.months;
      expect(nov?.from).toBe('2026-11-01');
      expect(nov?.to).toBe('2026-11-20');
      expect(nov?.investment_cents).toBe(42000);
      expect(nov?.leads).toBe(3);
      expect(nov?.new_customers).toBe(2);
      expect(nov?.attributed_new_customers).toBe(1);
      expect(nov?.cost_per_new_customer_cents).toBe(42000);
      expect(nov?.orders).toBe(3);
      expect(nov?.orders_total_cents).toBe(80000);
      // Outubro: gasto lido, mas o CSP 360 só tem dado a partir de novembro: "Sem dados", nunca 0.
      expect(out?.investment_cents).toBe(15000);
      expect(out?.leads).toBeNull();
      expect(out?.new_customers).toBeNull();
      expect(out?.cost_per_new_customer_cents).toBeNull();
      expect(out?.orders).toBeNull();
      expect(r.coverage.ads_since).toBe('2026-10-10');
    });
  });

  it('começa em agosto de 2026: o gasto solto de antes não abre mês', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await s.exec(`
        insert into mkt.ad_campaign_daily (campaign_id, brand_id, platform, metric_on, spend_cents, impressions, clicks,
                                           source, fetched_at)
        select c.id, c.brand_id, c.platform, '2026-07-10', 5000, 100, 1, 'meta_ads', now()
          from mkt.campaigns c where c.id = '${CAMPANHA}';`);
      await s.como(usuario(DONO));
      const r = await meses(s);
      expect(r.months.map((m) => m.month)).toEqual(['2026-11', '2026-10', '2026-09', '2026-08']);
    });
  });

  it('em "As duas", a linha de cada marca; a marca sem conta fica sem investimento', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const nov = (await meses(s)).months[0];
      expect(nov?.by_brand.map((b) => [b.brand, b.investment_cents, b.new_customers, b.orders])).toEqual([
        ['cs', 42000, 2, 3],
        ['plumene', null, 0, 0],
      ]);
      const so = await meses(s, { brand: 'cs' });
      expect(so.months[0]?.by_brand).toEqual([]);
      expect(so.months[0]?.investment_cents).toBe(42000);
    });
  });

  it('sem nenhuma fonte, nada a mostrar', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s, { comBase: false });
      await s.como(usuario(DONO));
      const r = await meses(s);
      expect(r.has_data).toBe(false);
      expect(r.months.every((m) => m.investment_cents === null && m.leads === null)).toBe(true);
    });
  });

  it('cada mês diz de onde vieram (com o gasto da plataforma) e quantas visitas o site teve', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await prepararGa4(s);
      await s.como(usuario(DONO));
      const [nov, out] = (await meses(s)).months;
      const meta = nov?.by_origin?.find((o) => o.origin === 'meta');
      expect(meta).toMatchObject({
        origin: 'meta',
        leads: 1,
        new_customers: 1,
        attributed_new_customers: 1,
        investment_cents: 42000,
        cost_per_new_customer_cents: 42000,
      });
      // Só as origens com algum número; a soma dos interessados bate com o total do mês.
      expect(nov?.by_origin?.reduce((t, o) => t + o.leads, 0)).toBe(nov?.leads);
      expect(nov?.by_origin?.some((o) => o.origin === 'tiktok')).toBe(false);
      expect(nov?.site).toEqual({
        sessions: 30,
        by_channel: [
          { channel: 'organic_search', sessions: 20 },
          { channel: 'organic_social', sessions: 10 },
        ],
      });
      // Outubro: antes do CSP 360 e do GA4, "Sem dados".
      expect(out?.by_origin).toBeNull();
      expect(out?.site).toBeNull();
    });
  });

  it('quanto venderam os clientes de cada origem, o retorno dos anúncios e os pedidos de cliente novo', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await prepararCrm(s);
      await s.como(usuario(DONO));
      const r = await s.valor<{ months: Record<string, unknown>[] }>(`select api.kpi_months('{}')`);
      const nov = r.months[0] as Record<string, unknown> & {
        by_origin: Record<string, unknown>[];
        by_brand: Record<string, unknown>[];
      };
      // A (Meta) comprou R$ 500,00; a Meta gastou R$ 420,00 em novembro: R$ 1,19 de pedido por real.
      expect(nov.by_origin.find((o) => o.origin === 'meta')).toMatchObject({
        orders: 1,
        orders_total_cents: 50000,
        return_on_ad_spend: 1.19,
      });
      expect(nov.ads).toEqual({
        investment_cents: 42000,
        orders: 1,
        orders_total_cents: 50000,
        new_customers: 1,
        return_on_ad_spend: 1.19,
      });
      // A e B são o 1º pedido de cliente novo; D já comprava.
      expect(nov).toMatchObject({
        new_customer_orders: 2,
        new_customer_orders_cents: 70000,
        returning_orders: 1,
        returning_orders_cents: 10000,
      });
      expect(nov.by_brand.find((b) => b.brand === 'cs')).toMatchObject({
        new_customer_orders: 2,
        returning_orders: 1,
      });
      // Outubro: só a mídia; sem CSP 360, a soma dos anúncios não tem pedido nem retorno.
      const out = r.months[1] as Record<string, unknown>;
      expect(out.new_customer_orders).toBeNull();
      expect(out.ads).toBeNull();
    });
  });

  it('o funil do mês, os produtos e quem mais vendeu, separando vendedora interna (login no CRM) de representante', async () => {
    await caso(db, postgres, async (s) => {
      // Hoje fixo: sem o relógio, o mês corrente seria o de verdade, e o teste quebraria na virada do mês.
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');`);
      await prepararCrm(s);
      await prepararGa4(s);
      // O nome vem do CRM (display_name); a segunda interna veio sem nome.
      // A segunda interna (u-3) e o segundo representante (u-4) não venderam no mês: aparecem com zero ("Ver todos").
      // A gestora (u-5) não vendeu: não é vendedora nem representante, então fica fora das listas.
      const [interna, rep, semVenda, repSemVenda] = await s.linhas<{ id: string; code: string }>(`
        insert into mkt.sales_reps (external_id, crm_role, display_name, last_seen_at)
        values ('u-1', 'internal_seller', 'Ana Paula Souza', now()), ('u-2', 'field_rep', 'Carlos Lima', now()),
               ('u-3', 'internal_seller', null, now()), ('u-4', 'field_rep', 'Davi Reis', now()),
               ('u-5', 'manager', 'Gestora Sem Venda', now())
        returning id, code`);
      // O representante também é usuário do CRM: o papel decide. Sem usuário no CRM (só o login do app), representante.
      expect(
        await s.linhas(
          `select mkt.sales_rep_kind(null, null) as sem, mkt.sales_rep_kind('u-3', null) as fora`,
        ),
      ).toEqual([{ sem: 'field_rep', fora: 'internal_seller' }]);
      await s.exec(`
        update mkt.crm_orders set sales_rep_id = '${interna!.id}', is_invoiced = true where external_id = 'p-a';
        update mkt.crm_orders set sales_rep_id = '${rep!.id}' where external_id in ('p-b', 'p-d');
        insert into mkt.crm_products (external_id, brand_id, code, name, last_seen_at)
        select v.ext, b.id, v.code, v.nome, now() from mkt.brands b,
               (values ('pr-1', 'CAL-01', 'Calcinha renda'), ('pr-2', 'SUT-02', 'Sutiã básico')) as v(ext, code, nome)
         where b.code = 'cs';
        insert into mkt.crm_order_items (order_id, product_id, quantity, unit_price_cents, total_cents)
        select o.id, p.id, v.qtd, v.preco, v.qtd * v.preco
          from (values ('p-a', 'pr-1', 2, 25000), ('p-b', 'pr-1', 1, 10000), ('p-b', 'pr-2', 1, 10000))
                 as v(pedido, produto, qtd, preco)
          join mkt.crm_orders o on o.external_id = v.pedido
          join mkt.crm_products p on p.external_id = v.produto;
        insert into mkt.crm_order_items (order_id, product_id, quantity, unit_price_cents, total_cents)
        select o.id, null, 1, 10000, 10000 from mkt.crm_orders o where o.external_id = 'p-d';`);
      await s.como(usuario(DONO));
      expect(await s.valor(`select api.set_sales_rep_nickname($1, '  Ana  ')`, [interna!.code])).toBe('Ana');

      const r = await s.valor<{ months: Record<string, unknown>[] }>(`select api.kpi_months('{}')`);
      const nov = r.months[0]!;
      // 3 interessados em 30 visitas; 2 clientes novos em 3 interessados.
      expect(nov.funnel).toEqual({ lead_rate: 0.1, new_customer_rate: 0.6667 });
      expect(nov.by_seller).toEqual([
        {
          code: interna!.code,
          nickname: 'Ana',
          name: 'Ana Paula Souza',
          kind: 'internal_seller',
          orders: 1,
          orders_total_cents: 50000,
          new_customer_orders: 1,
          invoiced_orders: 1,
          invoiced_total_cents: 50000,
          invoiced_new_customer_orders: 1,
        },
        {
          code: rep!.code,
          nickname: null,
          name: 'Carlos Lima',
          kind: 'field_rep',
          orders: 2,
          orders_total_cents: 30000,
          new_customer_orders: 1,
          invoiced_orders: 0,
          invoiced_total_cents: 0,
          invoiced_new_customer_orders: 0,
        },
        {
          code: semVenda!.code,
          nickname: null,
          name: null,
          kind: 'internal_seller',
          orders: 0,
          orders_total_cents: 0,
          new_customer_orders: 0,
          invoiced_orders: 0,
          invoiced_total_cents: 0,
          invoiced_new_customer_orders: 0,
        },
        {
          code: repSemVenda!.code,
          nickname: null,
          name: 'Davi Reis',
          kind: 'field_rep',
          orders: 0,
          orders_total_cents: 0,
          new_customer_orders: 0,
          invoiced_orders: 0,
          invoiced_total_cents: 0,
          invoiced_new_customer_orders: 0,
        },
      ]);

      // O item sem produto no cadastro (p-d) fica fora.
      expect(nov.by_product).toEqual([
        { code: 'CAL-01', name: 'Calcinha renda', quantity: 3, orders: 2, total_cents: 60000 },
        { code: 'SUT-02', name: 'Sutiã básico', quantity: 1, orders: 1, total_cents: 10000 },
      ]);

      const lista = await s.linhas(`select * from api.list_sellers()`);
      expect(lista).toEqual([
        {
          code: interna!.code,
          kind: 'internal_seller',
          nickname: 'Ana',
          name: 'Ana Paula Souza',
          orders_90d: 1,
          orders_90d_cents: 50000,
        },
        {
          code: rep!.code,
          kind: 'field_rep',
          nickname: null,
          name: 'Carlos Lima',
          orders_90d: 2,
          orders_90d_cents: 30000,
        },
        {
          code: semVenda!.code,
          kind: 'internal_seller',
          nickname: null,
          name: null,
          orders_90d: 0,
          orders_90d_cents: 0,
        },
        {
          code: repSemVenda!.code,
          kind: 'field_rep',
          nickname: null,
          name: 'Davi Reis',
          orders_90d: 0,
          orders_90d_cents: 0,
        },
      ]);
      // Vazio apaga; e-mail ou telefone no apelido é recusado; código que não existe, REP-404.
      expect(await s.valor(`select api.set_sales_rep_nickname($1, '')`, [interna!.code])).toBeNull();
      expect(
        (await s.erro('PT422', `select api.set_sales_rep_nickname('${rep!.code}', 'ana@exemplo.com')`))
          .message,
      ).toBe('REP-422');
      expect((await s.erro('PT404', `select api.set_sales_rep_nickname('REP-9999', 'Bia')`)).message).toBe(
        'REP-404',
      );
    });
    // O gestor de tráfego vê a lista, mas não dá apelido.
    await caso(db, usuario(GESTOR), async (s) => {
      expect((await s.erro('PT403', `select api.set_sales_rep_nickname('REP-0001', 'Bia')`)).message).toBe(
        'REP-403',
      );
    });
  });

  it('faturado: só os pedidos faturados, no mesmo dia do enviado; clientes novos não mudam', async () => {
    await caso(db, postgres, async (s) => {
      // Hoje fixo: sem o relógio, o mês corrente seria o de verdade, e o teste quebraria na virada do mês.
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');`);
      await prepararCrm(s);
      await s.exec(`update mkt.crm_orders set is_invoiced = true where external_id = 'p-a'`);
      await s.como(usuario(DONO));
      const enviado = (await meses(s, { order_kind: 'sent' })).months[0];
      expect([enviado?.orders, enviado?.orders_total_cents]).toEqual([3, 80000]);
      const r = await meses(s, { order_kind: 'invoiced' });
      const nov = r.months[0];
      expect([nov?.orders, nov?.orders_total_cents]).toEqual([1, 50000]);
      expect(nov?.new_customers).toBe(2);
      const e400 = await s.erro('PT400', `select api.kpi_months('{"order_kind": "billed"}')`);
      expect(e400.message).toBe('KPI-400');
    });
  });

  it('faturado pela lista do Control: o mês com lista conta as notas, no dia da nota; sem lista, o app (decisão 0054)', async () => {
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');`);
      await prepararCrm(s);
      // No app, p-a (novembro) está faturado; a lista do Control de novembro tem duas notas, uma de pedido de outubro.
      await s.exec(`
        update mkt.crm_orders set is_invoiced = true where external_id = 'p-a';
        insert into mkt.erp_invoice_months (brand_id, month, orders, total_cents)
        select b.id, '2026-11-01', 2, 95000 from mkt.brands b where b.code = 'cs';
        insert into mkt.erp_invoiced_orders (invoice_month_id, brand_id, month, order_number, invoiced_on, total_cents, pieces)
        select m.id, m.brand_id, m.month, v.num, v.dia::date, v.valor, v.pecas
          from mkt.erp_invoice_months m,
               (values ('CS90001', '2026-11-04', 70000, 20), ('CS90002', '2026-11-06', 25000, 9)) as v(num, dia, valor, pecas);`);
      await s.como(usuario(DONO));
      const nov = (await meses(s, { order_kind: 'invoiced' })).months[0] as
        Record<string, unknown> | undefined;
      expect([nov?.orders, nov?.orders_total_cents]).toEqual([2, 95000]);
      expect(nov?.invoiced_control_brands).toEqual(['cs']);
      // A nota não diz o cliente: novo e recompra ficam "Sem dados"; os clientes novos do mês não mudam.
      expect([nov?.new_customer_orders, nov?.returning_orders, nov?.returning_orders_cents]).toEqual([
        null,
        null,
        null,
      ]);
      expect(nov?.new_customers).toBe(2);
      expect((nov?.by_brand as Record<string, unknown>[]).find((b) => b.brand === 'cs')).toMatchObject({
        orders: 2,
        orders_total_cents: 95000,
      });
      // O enviado não muda, e não diz de onde veio o faturado.
      const enviado = (await meses(s, { order_kind: 'sent' })).months[0] as
        Record<string, unknown> | undefined;
      expect([enviado?.orders, enviado?.orders_total_cents, enviado?.invoiced_control_brands]).toEqual([
        3,
        80000,
        null,
      ]);
      // Nota fora do mês da lista é recusada.
      await s.como(postgres);
      const e = await s.erro(
        '23514',
        `insert into mkt.erp_invoiced_orders (invoice_month_id, brand_id, month, order_number, invoiced_on, total_cents)
         select m.id, m.brand_id, m.month, 'CS99999', '2026-12-01', 1 from mkt.erp_invoice_months m`,
      );
      expect(e.code).toBe('23514');
    });
    // Ninguém grava a lista pela API, nem o dono.
    await caso(db, usuario(DONO), async (s) => {
      await s.erro('42501', `delete from mkt.erp_invoice_months`);
    });
  });

  it('enviado × faturado: o banco dá a diferença do mês, com o faturado da lista do Control', async () => {
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');`);
      await prepararCrm(s);
      await s.exec(`
        insert into mkt.erp_invoice_months (brand_id, month, orders, total_cents)
        select b.id, '2026-11-01', 2, 95000 from mkt.brands b where b.code = 'cs';
        insert into mkt.erp_invoiced_orders (invoice_month_id, brand_id, month, order_number, invoiced_on, total_cents, pieces)
        select m.id, m.brand_id, m.month, v.num, v.dia::date, v.valor, v.pecas
          from mkt.erp_invoice_months m,
               (values ('CS90001', '2026-11-04', 70000, 20), ('CS90002', '2026-11-06', 25000, 9)) as v(num, dia, valor, pecas);`);
      await s.como(usuario(DONO));
      const r = await s.valor<{ has_data: boolean; months: Record<string, unknown>[] }>(
        `select api.kpi_months_compare('{"order_kind": "sent"}')`,
      );
      expect(r.has_data).toBe(true);
      expect(r.months[0]).toMatchObject({
        month: '2026-11',
        sent_orders: 3,
        sent_total_cents: 80000,
        invoiced_orders: 2,
        invoiced_total_cents: 95000,
        invoiced_control_brands: ['cs'],
        difference_orders: -1,
        difference_cents: 15000,
      });
    });
    // Quem não vê os números recebe o mesmo KPI-403 da api.kpi_months.
    await caso(db, usuario(SEM_PERFIL), async (s) => {
      expect((await s.erro('PT403', `select api.kpi_months_compare('{}')`)).message).toBe('KPI-403');
    });
  });

  it('venda do lead feita direto no ERP, sem pedido no app, entra na origem do lead (decisão 0048)', async () => {
    await caso(db, postgres, async (s) => {
      // Hoje fixo: sem o relógio, o mês corrente seria o de verdade, e o teste quebraria na virada do mês.
      await s.exec(`insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');`);
      await prepararCrm(s);
      // E: lead do ChatGPT em 05/11, prospecto, comprou no ERP em 12/11 (primeira compra vista): novo, R$ 800,00.
      // F: lead do Google em 06/11, já comprava no ERP desde 2025; comprou de novo em 14/11: compra, sem valor.
      // G: lead do site em 13/11, a última compra do ERP é de 10/11, antes do lead: não conta.
      await s.exec(`
        insert into mkt.crm_customers (id, external_id, code, crm_status, source_created_at, last_seen_at)
        values ('00000000-0000-4000-8000-0000000007c5', 'e', 'CLI-E', 'prospect', '2026-11-05 10:00:00-03', now()),
               ('00000000-0000-4000-8000-0000000007c6', 'f', 'CLI-F', 'active', '2025-01-01 10:00:00-03', now()),
               ('00000000-0000-4000-8000-0000000007c7', 'g', 'CLI-G', 'active', '2025-01-01 10:00:00-03', now());
        insert into mkt.crm_leads (kind, external_id, code, brand_id, customer_id, utm_source, utm_medium,
                                   source_created_at, last_seen_at)
        select 'deal', v.ext, v.code, b.id, v.cli::uuid, v.src, v.med, v.em::timestamptz, now()
          from mkt.brands b,
               (values ('n-e', 'NEG-E', '00000000-0000-4000-8000-0000000007c5', 'chatgpt.com', null,
                        '2026-11-05 10:00:00-03'),
                       ('n-f', 'NEG-F', '00000000-0000-4000-8000-0000000007c6', 'google', 'organic',
                        '2026-11-06 10:00:00-03'),
                       ('n-g', 'NEG-G', '00000000-0000-4000-8000-0000000007c7', 'google', 'organic',
                        '2026-11-13 10:00:00-03')) as v(ext, code, cli, src, med, em)
         where b.code = 'cs';
        insert into mkt.crm_customer_brands (customer_id, brand_id, erp_last_purchase_on, erp_earliest_purchase_on,
                                             erp_total_purchased_cents, last_seen_at)
        select v.cli::uuid, b.id, v.ultima::date, v.antiga::date, v.total, now()
          from mkt.brands b,
               (values ('00000000-0000-4000-8000-0000000007c5', '2026-11-12', '2026-11-12', 80000),
                       ('00000000-0000-4000-8000-0000000007c6', '2026-11-14', '2025-05-01', 300000),
                       ('00000000-0000-4000-8000-0000000007c7', '2026-11-10', '2025-05-01', 90000))
                 as v(cli, ultima, antiga, total)
         where b.code = 'cs';`);
      await s.como(usuario(DONO));
      const r = await s.valor<{ months: Array<{ by_origin: Record<string, unknown>[] }> }>(
        `select api.kpi_months('{}')`,
      );
      const nov = r.months[0]!;
      expect(nov.by_origin.find((o) => o.origin === 'ai_assistant')).toMatchObject({
        erp_buyers: 1,
        erp_new_customers: 1,
        erp_total_cents: 80000,
        new_customers: 0,
        orders: 0,
      });
      expect(nov.by_origin.find((o) => o.origin === 'organic')).toMatchObject({
        leads: 2,
        erp_buyers: 1,
        erp_new_customers: 0,
        erp_total_cents: 0,
      });
      // Quem já tinha pedido no app não entra pelo ERP: a Meta segue só com o pedido do CRM.
      expect(nov.by_origin.find((o) => o.origin === 'meta')).toMatchObject({ erp_buyers: 0, orders: 1 });
      // H: lead do ChatGPT na Corpo Sensual em 04/11, comprou Plumene no ERP em 10/11: conta em "As duas", não na CS.
      await s.como(postgres);
      await s.exec(`
        insert into mkt.crm_customers (id, external_id, code, crm_status, source_created_at, last_seen_at)
        values ('00000000-0000-4000-8000-0000000007c8', 'h', 'CLI-H', 'prospect', '2026-11-04 10:00:00-03', now());
        insert into mkt.crm_leads (kind, external_id, code, brand_id, customer_id, utm_source, source_created_at,
                                   last_seen_at)
        select 'deal', 'n-h', 'NEG-H', b.id, '00000000-0000-4000-8000-0000000007c8', 'chatgpt.com',
               '2026-11-04 10:00:00-03', now() from mkt.brands b where b.code = 'cs';
        insert into mkt.crm_customer_brands (customer_id, brand_id, erp_last_purchase_on, erp_earliest_purchase_on,
                                             erp_total_purchased_cents, last_seen_at)
        select '00000000-0000-4000-8000-0000000007c8', b.id, '2026-11-10', '2026-11-10', 215200, now()
          from mkt.brands b where b.code = 'plumene';`);
      await s.como(usuario(DONO));
      const geo = async (filtro: string) =>
        (
          await s.valor<{ months: Array<{ by_origin: Record<string, unknown>[] }> }>(
            `select api.kpi_months('${filtro}')`,
          )
        ).months[0]!.by_origin.find((o) => o.origin === 'ai_assistant');
      expect(await geo('{}')).toMatchObject({ erp_new_customers: 2, erp_total_cents: 295200 });
      expect(await geo('{"brand": "cs"}')).toMatchObject({ erp_new_customers: 1, erp_total_cents: 80000 });
    });
  });

  it('o gestor de tráfego lê; sem perfil ativo é KPI-403; filtro desconhecido é KPI-400', async () => {
    await caso(db, postgres, async (s) => {
      await prepararMeta(s);
      await s.como(usuario(GESTOR));
      expect((await meses(s)).months[0]?.investment_cents).toBe(42000);
      const e400 = await s.erro('PT400', `select api.kpi_months('{"marca": "cs"}')`);
      expect(e400.message).toBe('KPI-400');
    });
    for (const quem of [usuario(EX_GESTOR), usuario(SEM_PERFIL)]) {
      await caso(db, quem, async (s) => {
        const e = await s.erro('PT403', `select api.kpi_months('{}')`);
        expect(e.message).toBe('KPI-403');
      });
    }
  });
});
