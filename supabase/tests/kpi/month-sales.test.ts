// api.kpi_month_sales, a tela "Vendas do mês": todos os pedidos de um mês, um por linha, com os totais feitos no banco.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, usuario } from '../apoio/banco';
import { DONO, EX_GESTOR, GESTOR, SEM_PERFIL } from '../apoio/usuarios';

interface Pedido {
  day: string;
  source: 'app' | 'control';
  order_number: string | null;
  brand: string;
  customer_code: string | null;
  is_new_customer: boolean | null;
  origin: string | null;
  seller: { code: string; nickname: string | null; name: string | null; kind: string } | null;
  total_cents: number;
  pieces: number | null;
  is_invoiced: boolean;
}
interface Resposta {
  month: string;
  months: string[];
  is_partial: boolean;
  order_kind: string;
  has_data: boolean;
  control_brands: string[];
  totals: {
    orders: number;
    total_cents: number;
    new_customer_orders: number | null;
    new_customer_total_cents: number | null;
    invoiced_orders: number;
    invoiced_total_cents: number;
  } | null;
  orders: Pedido[] | null;
}

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
});

afterAll(async () => {
  await db.close();
});

const C1 = '00000000-0000-4000-8000-000000000ac1';
const C2 = '00000000-0000-4000-8000-000000000ac2';

/**
 * Hoje é 20/12/2026, 15 h em São Paulo; o CRM foi lido às 14:55.
 *   CLI-1 (cliente novo): 1º pedido p1 em 05/12 (R$ 300,00, 3 peças, pela interna Ana, faturado) e p2 em 18/12 (R$ 100,00,
 *   pelo representante Carlos). CLI-2 (já comprava): p3 em 10/12 (R$ 50,00, sem vendedor), p4 em 20/11 (R$ 70,00) e
 *   p5 cancelado em 12/12. Na Plumene, p6 de CLI-2 em 15/12 (R$ 40,00).
 */
async function preparar(s: Sessao): Promise<void> {
  await s.exec(`
    insert into test.clock (now_at) values ('2026-12-20 15:00:00-03');
    update mkt.connectors set first_success_at = '2026-11-01 08:00:00-03', last_success_at = '2026-12-20 14:55:00-03'
     where code = 'csp360';
    insert into mkt.sales_reps (external_id, crm_role, display_name, last_seen_at)
    values ('u-1', 'internal_seller', 'Ana Souza', now()), ('u-2', 'field_rep', 'Carlos Lima', now());
    insert into mkt.crm_customers (id, external_id, code, crm_status, source_created_at, last_seen_at)
    values ('${C1}', 'c1', 'CLI-1', 'active', '2026-12-01 09:00:00-03', now()),
           ('${C2}', 'c2', 'CLI-2', 'active', '2026-10-01 09:00:00-03', now());
    insert into mkt.crm_orders (external_id, brand_id, customer_id, sales_rep_id, status, is_invoiced, total_cents,
                                sent_at, source_created_at, last_seen_at)
    select v.ext, b.id, v.cli::uuid, (select r.id from mkt.sales_reps r where r.external_id = v.rep), v.st::mkt.order_status,
           v.fat, v.valor, v.em::timestamptz, v.em::timestamptz, now()
      from (values ('p1', 'cs', '${C1}', 'u-1', 'sent', true, 30000, '2026-12-05 10:00:00-03'),
                   ('p2', 'cs', '${C1}', 'u-2', 'sent', false, 10000, '2026-12-18 10:00:00-03'),
                   ('p3', 'cs', '${C2}', null, 'sent', false, 5000, '2026-12-10 10:00:00-03'),
                   ('p0', 'cs', '${C2}', null, 'sent', false, 2000, '2026-09-10 10:00:00-03'),
                   ('p4', 'cs', '${C2}', null, 'sent', false, 7000, '2026-11-20 10:00:00-03'),
                   ('p5', 'cs', '${C2}', null, 'cancelled', false, 9000, '2026-12-12 10:00:00-03'),
                   ('p6', 'plumene', '${C2}', null, 'sent', false, 4000, '2026-12-15 10:00:00-03'))
             as v(ext, marca, cli, rep, st, fat, valor, em)
      join mkt.brands b on b.code::text = v.marca;
    insert into mkt.crm_order_items (order_id, quantity, unit_price_cents, total_cents)
    select o.id, 3, 10000, 30000 from mkt.crm_orders o where o.external_id = 'p1';`);
}

async function vendas(s: Sessao, filtros: Record<string, unknown> = {}): Promise<Resposta> {
  return s.valor<Resposta>('select api.kpi_month_sales($1::jsonb)', [JSON.stringify(filtros)]);
}

describe('api.kpi_month_sales', () => {
  it('todos os pedidos enviados do mês corrente, do mais novo ao mais antigo, com os totais do banco', async () => {
    await caso(db, postgres, async (s) => {
      await preparar(s);
      await s.como(usuario(DONO));
      const r = await vendas(s);
      expect(r.month).toBe('2026-12');
      expect(r.months).toEqual(['2026-12', '2026-11', '2026-10', '2026-09', '2026-08']);
      expect(r.is_partial).toBe(true);
      // O cancelado fica de fora; a Plumene entra em "As duas".
      expect(r.orders?.map((p) => [p.day, p.brand, p.customer_code, p.total_cents])).toEqual([
        ['2026-12-18', 'cs', 'CLI-1', 10000],
        ['2026-12-15', 'plumene', 'CLI-2', 4000],
        ['2026-12-10', 'cs', 'CLI-2', 5000],
        ['2026-12-05', 'cs', 'CLI-1', 30000],
      ]);
      const [p2, , p3, p1] = r.orders!;
      // Só o 1º pedido de quem virou cliente novo no mês conta como de cliente novo.
      expect([p1?.is_new_customer, p2?.is_new_customer, p3?.is_new_customer]).toEqual([true, false, false]);
      expect(p1).toMatchObject({ source: 'app', pieces: 3, is_invoiced: true, order_number: null });
      expect(p1?.seller).toMatchObject({ name: 'Ana Souza', kind: 'internal_seller', nickname: null });
      expect(p2?.seller?.kind).toBe('field_rep');
      expect(p3?.seller).toBeNull();
      expect(r.totals).toEqual({
        orders: 4,
        total_cents: 49000,
        new_customer_orders: 1,
        new_customer_total_cents: 30000,
        invoiced_orders: 1,
        invoiced_total_cents: 30000,
      });
    });
  });

  it('o mês e a marca recortam; mês fora da faixa ou filtro desconhecido é KPI-400', async () => {
    await caso(db, postgres, async (s) => {
      await preparar(s);
      await s.como(usuario(DONO));
      const nov = await vendas(s, { month: '2026-11' });
      expect(nov.is_partial).toBe(false);
      expect(nov.orders?.map((p) => p.total_cents)).toEqual([7000]);
      expect((await vendas(s, { brand: 'plumene' })).orders?.map((p) => p.total_cents)).toEqual([4000]);
      expect((await vendas(s, { brand: 'cs' })).totals?.orders).toBe(3);
      for (const filtros of [{ month: '2027-01' }, { month: '2026-07' }, { month: '2026-13' }, { dia: 1 }]) {
        const e = await s.erro('PT400', 'select api.kpi_month_sales($1::jsonb)', [JSON.stringify(filtros)]);
        expect(e.message, JSON.stringify(filtros)).toBe('KPI-400');
      }
    });
  });

  it('faturado: o app marca os faturados; com a lista do Control no mês, as notas dela (decisão 0054)', async () => {
    await caso(db, postgres, async (s) => {
      await preparar(s);
      await s.como(usuario(DONO));
      const app = await vendas(s, { order_kind: 'invoiced' });
      expect(app.orders?.map((p) => p.total_cents)).toEqual([30000]);
      expect(app.control_brands).toEqual([]);
      await s.como(postgres);
      await s.exec(`
        insert into mkt.erp_invoice_months (brand_id, month, orders, total_cents)
        select b.id, '2026-12-01', 2, 95000 from mkt.brands b where b.code = 'cs';
        insert into mkt.erp_invoiced_orders (invoice_month_id, brand_id, month, order_number, invoiced_on, total_cents, pieces)
        select m.id, m.brand_id, m.month, v.num, v.dia::date, v.valor, v.pecas
          from mkt.erp_invoice_months m,
               (values ('CS90001', '2026-12-04', 70000, 20), ('CS90002', '2026-12-06', 25000, 9)) as v(num, dia, valor, pecas);`);
      await s.como(usuario(DONO));
      const r = await vendas(s, { order_kind: 'invoiced', brand: 'cs' });
      expect(r.control_brands).toEqual(['cs']);
      expect(r.orders?.map((p) => [p.source, p.order_number, p.day, p.pieces, p.customer_code])).toEqual([
        ['control', 'CS90002', '2026-12-06', 9, null],
        ['control', 'CS90001', '2026-12-04', 20, null],
      ]);
      expect(r.orders?.[0]?.is_new_customer).toBeNull();
      // A nota não diz o cliente: "de clientes novos" fica "Sem dados".
      expect(r.totals).toMatchObject({ orders: 2, total_cents: 95000, new_customer_orders: null });
      // O enviado não muda.
      expect((await vendas(s, { brand: 'cs' })).totals?.orders).toBe(3);
    });
  });

  it('sem o CSP 360 lido, "Sem dados"; o gestor lê; sem perfil ativo é KPI-403', async () => {
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-12-20 15:00:00-03');`);
      await s.como(usuario(DONO));
      const r = await vendas(s);
      expect([r.has_data, r.totals, r.orders]).toEqual([false, null, null]);
    });
    await caso(db, usuario(GESTOR), async (s) => {
      expect((await vendas(s)).month).toMatch(/^\d{4}-\d{2}$/);
    });
    for (const quem of [usuario(EX_GESTOR), usuario(SEM_PERFIL)]) {
      await caso(db, quem, async (s) => {
        const e = await s.erro('PT403', `select api.kpi_month_sales('{}')`);
        expect(e.message).toBe('KPI-403');
      });
    }
  });
});
