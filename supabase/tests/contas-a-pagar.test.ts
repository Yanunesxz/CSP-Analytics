// CSP Contas a Pagar (decisão 0056): quem vê e grava, o vínculo do comprovante ao boleto (sozinho só quando é certo),
// a duplicidade, a trava otimista e o resumo do mês. Dados inventados.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, usuario } from './apoio/banco';
import { DONO, GESTOR, SEM_PERFIL } from './apoio/usuarios';

const FINANCEIRO = '00000000-0000-4000-8000-0000000000c1';
const ARQ = (pasta: string, n: number) =>
  `${pasta}/2026/12/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.pdf`;

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
  // Fora de um caso (que desfaz tudo no fim): o financeiro vale para todos os testes daqui.
  await db.exec(`
    insert into mkt.invitations (email_normalized, display_name, role, invited_by, expires_at)
    values ('financeiro.teste@example.com', 'Financeiro de teste', 'finance', '${DONO}', now() + interval '7 days');
    insert into auth.users (id, email, invited_at) values ('${FINANCEIRO}', 'financeiro.teste@example.com', now());
  `);
});

afterAll(async () => {
  await db.close();
});

async function arquivos(s: Sessao, n: number): Promise<void> {
  await s.como(postgres);
  for (let i = 1; i <= n; i += 1) {
    await s.exec(`insert into storage.objects (bucket_id, name) values ('contas-a-pagar', '${ARQ('boletos', i)}'),
                  ('contas-a-pagar', '${ARQ('comprovantes', i)}')`);
  }
}

async function boleto(s: Sessao, extra: Record<string, unknown>): Promise<{ id: string; code: string }> {
  return s.valor(`select api.ap_create_bill($1)`, [JSON.stringify({ company: 'cs', ...extra })]);
}

async function comprovante(
  s: Sessao,
  extra: Record<string, unknown>,
): Promise<{ id: string; code: string; link_status: string; bill_code: string | null }> {
  return s.valor(`select api.ap_add_receipt($1)`, [JSON.stringify(extra)]);
}

describe('papel Financeiro', () => {
  it('o convite aceito vira perfil finance, sem número de marketing', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      expect(await s.valor(`select authz.can('view_payables')`)).toBe(true);
      expect(await s.valor(`select authz.can('edit_payables')`)).toBe(true);
      expect(await s.valor(`select authz.can('review_payables')`)).toBe(false);
      expect(await s.valor(`select authz.can('view_numbers')`)).toBe(false);
      expect((await s.erro('PT403', `select api.kpi_months('{}')`)).message).toBe('KPI-403');
    });
  });

  it('o gestor de tráfego e quem não tem perfil não veem as contas', async () => {
    for (const quem of [GESTOR, SEM_PERFIL]) {
      await caso(db, usuario(quem), async (s) => {
        expect((await s.erro('PT403', `select api.ap_list('{}')`)).message).toBe('CAP-403');
        expect((await s.erro('PT403', `select api.ap_summary('{}')`)).message).toBe('CAP-403');
        expect(await s.linhas(`select id from mkt.ap_bills`)).toEqual([]);
      });
    }
  });
});

describe('boletos', () => {
  it('o financeiro sobe; o PDF tem de estar no bucket; o mesmo código de barras não entra duas vezes', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: '  Aviamentos  São José LTDA ',
        beneficiary_doc: '12.345.678/0001-90',
        category: 'trims',
        competence: '2026-12',
        due_on: '2026-12-19',
        amount_cents: 152390,
        barcode: '34191166500001523901090000012345678901234567',
      });
      expect(b.code).toMatch(/^CAP-\d{4}$/);
      const linha = await s.valor<Record<string, unknown>>(
        `select to_jsonb(b) - 'id' - 'code' - 'created_at' - 'updated_at' - 'created_by' from mkt.ap_bills b`,
      );
      expect(linha).toMatchObject({
        beneficiary: 'Aviamentos São José LTDA',
        beneficiary_doc: '12345678000190',
        competence_on: '2026-12-01',
        payment_status: 'pending',
        system_status: 'to_define',
      });
      const dup = await s.erro('PT409', `select api.ap_create_bill($1)`, [
        JSON.stringify({
          company: 'cs',
          file_path: ARQ('boletos', 2),
          barcode: '34191166500001523901090000012345678901234567',
        }),
      ]);
      expect([dup.message, dup.detail]).toEqual(['CAP-409', b.code]);
      const semArquivo = await s.erro('PT422', `select api.ap_create_bill($1)`, [
        JSON.stringify({ company: 'cs', file_path: ARQ('boletos', 9) }),
      ]);
      expect(semArquivo.detail).toBe('file_path');
      const empresa = await s.erro('PT422', `select api.ap_create_bill($1)`, [
        JSON.stringify({ company: 'outra', file_path: ARQ('boletos', 2) }),
      ]);
      expect(empresa.message).toBe('CAP-422');
      // A tabela só se grava pelas funções.
      await s.erro('42501', `delete from mkt.ap_bills`);
    });
  });

  it('a trava otimista recusa a edição feita sobre uma leitura velha', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 1);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), amount_cents: 1000 });
      const lido = await s.valor<string>(`select updated_at::text from mkt.ap_bills where id = $1`, [b.id]);
      const r = await s.valor<{ updated_at: string }>(`select api.ap_update_bill($1, $2, $3)`, [
        b.id,
        JSON.stringify({ system_status: 'posted', category: 'water' }),
        lido,
      ]);
      expect(await s.valor(`select system_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'posted',
      );
      // Com o updated_at antigo (outra pessoa gravou depois da leitura), PT409 e nada muda.
      expect(r.updated_at).toBeTruthy();
      const velho = await s.erro('PT409', `select api.ap_update_bill($1, '{"notes": "x"}', $2)`, [
        b.id,
        '2026-01-01 00:00:00+00',
      ]);
      expect(velho.detail).toBe('stale');
    });
  });
});

describe('comprovantes e vínculo', () => {
  it('mesmo valor e mesmo beneficiário, um candidato só: liga sozinho e dá baixa', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Aviamentos São José Ltda',
        amount_cents: 152390,
      });
      await boleto(s, { file_path: ARQ('boletos', 2), beneficiary: 'Sabesp', amount_cents: 9915 });
      const c = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        pix_id: 'E60701190202612181322abcDEF12345',
        paid_on: '2026-12-18',
        amount_cents: 152390,
        payee: 'AVIAMENTOS SAO JOSE',
      });
      expect([c.link_status, c.bill_code]).toEqual(['auto_linked', b.code]);
      expect(
        await s.linhas(
          `select payment_status::text, paid_on::text, paid_cents, system_status::text from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toEqual([
        { payment_status: 'paid', paid_on: '2026-12-18', paid_cents: 152390, system_status: 'to_post' },
      ]);
      // O mesmo Pix de novo é recusado.
      const dup = await s.erro('PT409', `select api.ap_add_receipt($1)`, [
        JSON.stringify({ file_path: ARQ('comprovantes', 2), pix_id: 'E60701190202612181322abcDEF12345' }),
      ]);
      expect([dup.message, dup.detail]).toEqual(['CAP-409', c.code]);
    });
  });

  it('dois boletos iguais, agendamento ou valor diferente ficam "A conferir"; só o dono confere', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 4);
      await s.como(usuario(FINANCEIRO));
      const b1 = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      await boleto(s, { file_path: ARQ('boletos', 2), beneficiary: 'Enel', amount_cents: 48731 });
      const igual = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-12-10',
        amount_cents: 48731,
        payee: 'Enel',
      });
      expect(igual.link_status).toBe('to_review');
      const agendado = await comprovante(s, {
        file_path: ARQ('comprovantes', 2),
        paid_on: '2026-12-10',
        amount_cents: 48731,
        payee: 'Enel',
        is_scheduled: true,
      });
      expect(agendado.link_status).toBe('to_review');
      const nada = await comprovante(s, {
        file_path: ARQ('comprovantes', 3),
        paid_on: '2026-12-10',
        amount_cents: 777,
        payee: 'Fulano',
      });
      expect(nada.link_status).toBe('unlinked');

      const lista = await s.valor<{
        receipts: { code: string; candidates: unknown[] }[];
        counts: Record<string, number>;
      }>(`select api.ap_list('{"tab": "receipts"}')`);
      expect(lista.receipts.find((r) => r.code === igual.code)?.candidates).toHaveLength(2);
      expect(lista.counts.receipts_to_review).toBe(3);

      // O financeiro não confere; o dono sim. Agendamento não dá baixa.
      expect((await s.erro('PT403', `select api.ap_link_receipt($1, $2)`, [igual.id, b1.id])).message).toBe(
        'CAP-403',
      );
      await s.como(usuario(DONO));
      const naoPagamento = await s.erro('PT422', `select api.ap_link_receipt($1, $2)`, [agendado.id, b1.id]);
      expect(naoPagamento.detail).toBe('not_a_payment');
      expect(await s.valor(`select api.ap_link_receipt($1, $2) ->> 'link_status'`, [igual.id, b1.id])).toBe(
        'confirmed',
      );
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b1.id])).toBe(
        'paid',
      );
      // Desfazer volta o boleto a pendente.
      expect(await s.valor(`select api.ap_link_receipt($1, null) ->> 'link_status'`, [igual.id])).toBe(
        'unlinked',
      );
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b1.id])).toBe(
        'pending',
      );
    });
  });

  it('mesma linha digitável liga mesmo com o nome diferente', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 1);
      await s.como(usuario(FINANCEIRO));
      const linha = '34191090080012345678901234567016166500001523900';
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Fornecedor X',
        amount_cents: 150000,
        digitable_line: linha,
      });
      const c = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-12-20',
        amount_cents: 152390,
        payee: 'Banco Itaú',
        digitable_line: linha,
      });
      expect([c.link_status, c.bill_code]).toEqual(['auto_linked', b.code]);
    });
  });
});

describe('resumo do mês', () => {
  it('soma só o pago com comprovante, por empresa e categoria; o resto fica à parte', async () => {
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-12-20 10:00:00-03')`);
      await arquivos(s, 4);
      await s.como(usuario(FINANCEIRO));
      await boleto(s, {
        file_path: ARQ('boletos', 1),
        company: 'cs',
        category: 'water',
        beneficiary: 'Sabesp',
        amount_cents: 10000,
      });
      await boleto(s, {
        file_path: ARQ('boletos', 2),
        company: 'alune',
        category: 'electricity',
        beneficiary: 'Enel',
        amount_cents: 20000,
      });
      const aberto = await boleto(s, {
        file_path: ARQ('boletos', 3),
        company: 'cs',
        due_on: '2026-12-05',
        amount_cents: 5000,
      });
      await boleto(s, {
        file_path: ARQ('boletos', 4),
        company: 'plumene',
        due_on: '2026-12-28',
        amount_cents: 7000,
      });
      await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-12-15',
        amount_cents: 10000,
        payee: 'Sabesp',
      });
      await comprovante(s, {
        file_path: ARQ('comprovantes', 2),
        paid_on: '2026-12-16',
        amount_cents: 20500,
        payee: 'Enel',
      });
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_mark_informed($1, true)`, [aberto.id]);
      const r = await s.valor<Record<string, unknown>>(`select api.ap_summary('{"month": "2026-12"}')`);
      // O da Enel veio com R$ 5,00 a mais: um candidato só pelo nome e valor perto, então "A conferir".
      expect(r).toMatchObject({
        month: '2026-12',
        paid_cents: 10000,
        paid_bills: 1,
        by_company: [{ company: 'cs', paid_cents: 10000, paid_bills: 1 }],
        by_category: [{ company: 'cs', category: 'water', paid_cents: 10000, paid_bills: 1 }],
        informed_no_receipt_bills: 1,
        informed_no_receipt_cents: 5000,
        open_bills: 2,
        open_cents: 27000,
        unlinked_receipts: 1,
        unlinked_receipts_cents: 20500,
        to_post_bills: 1,
      });
      const lista = await s.valor<{ bills: { code: string; is_overdue: boolean }[] }>(
        `select api.ap_list('{"tab": "pending"}')`,
      );
      expect(lista.bills.find((b) => b.code === aberto.code)?.is_overdue).toBe(true);
      expect((await s.erro('PT400', `select api.ap_summary('{"month": "12/2026"}')`)).message).toBe(
        'CAP-400',
      );
    });
  });
});
