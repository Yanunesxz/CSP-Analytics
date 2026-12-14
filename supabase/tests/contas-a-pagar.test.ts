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
      // Decisão 0078: no Contas a Pagar, o mesmo que o dono.
      expect(await s.valor(`select authz.can('review_payables')`)).toBe(true);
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
      // "Lançar mesmo assim" (decisão 0070): entra, avisa na observação e cai em "Com pendência".
      const forcado = await s.valor<{ code: string }>(`select api.ap_create_bill($1)`, [
        JSON.stringify({
          company: 'cs',
          file_path: ARQ('boletos', 2),
          barcode: '34191166500001523901090000012345678901234567',
          allow_duplicate: true,
        }),
      ]);
      expect(await s.valor(`select notes from mkt.ap_bills where code = $1`, [forcado.code])).toBe(
        `Lançado mesmo repetido de ${b.code}`,
      );
      const comPendencia = await s.valor<{ bills: { code: string; issues: string[] }[] }>(
        `select api.ap_list('{"tab": "issues"}')`,
      );
      expect(comPendencia.bills.find((x) => x.code === forcado.code)?.issues).toContain('similar');
      expect(comPendencia.bills.find((x) => x.code === b.code)?.issues).toContain('similar');
      await s.como(postgres);
      await s.exec(`delete from mkt.ap_bills where code = '${forcado.code}'`);
      await s.como(usuario(FINANCEIRO));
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

describe('boleto repetido e edição depois de salvo (decisão 0058)', () => {
  const CODIGO = '34191166500001523901090000012345678901234567';

  it('mesma linha bloqueia; mesmo beneficiário, valor e vencimento só avisa', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Enel Distribuição',
        beneficiary_doc: '61.695.227/0001-93',
        due_on: '2026-12-19',
        amount_cents: 152390,
        barcode: CODIGO,
      });
      const igual = await s.valor<{ same: string | null }>(`select api.ap_check_duplicate($1)`, [
        JSON.stringify({ barcode: CODIGO }),
      ]);
      expect(igual.same).toBe(b.code);
      const parecido = await s.valor<{ same: string | null; similar: Array<{ code: string }> }>(
        `select api.ap_check_duplicate($1)`,
        [JSON.stringify({ beneficiary: 'ENEL DISTRIBUICAO', amount_cents: 152390, due_on: '2026-12-19' })],
      );
      expect([parecido.same, parecido.similar.map((x) => x.code)]).toEqual([null, [b.code]]);
      // Outro CNPJ, outro valor ou outra data: não é parecido.
      for (const p of [
        { beneficiary_doc: '11.222.333/0001-81', amount_cents: 152390, due_on: '2026-12-19' },
        { beneficiary: 'Enel', amount_cents: 152391, due_on: '2026-12-19' },
        { beneficiary: 'Enel Distribuição', amount_cents: 152390, due_on: '2026-12-20' },
      ]) {
        expect(await s.valor(`select api.ap_check_duplicate($1) -> 'similar'`, [JSON.stringify(p)])).toEqual(
          [],
        );
      }
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_check_duplicate('{}')`);
    });
  });

  it('edita tudo depois de salvo, até a linha, mas não a linha de outro boleto', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const a = await boleto(s, { file_path: ARQ('boletos', 1), amount_cents: 1000, barcode: CODIGO });
      const b = await boleto(s, { file_path: ARQ('boletos', 2), beneficiary: ')', amount_cents: 2000 });
      const lido = await s.valor<string>(`select updated_at::text from mkt.ap_bills where id = $1`, [b.id]);
      const dup = await s.erro('PT409', `select api.ap_update_bill($1, $2, $3)`, [
        b.id,
        JSON.stringify({ barcode: CODIGO }),
        lido,
      ]);
      expect(dup.detail).toBe(a.code);
      await s.valor(`select api.ap_update_bill($1, $2, $3)`, [
        b.id,
        JSON.stringify({
          company: 'plumene',
          beneficiary: 'Sabesp',
          amount_cents: 2500,
          due_on: '2026-12-30',
        }),
        lido,
      ]);
      expect(
        await s.valor(
          `select company || ' ' || beneficiary || ' ' || amount_cents from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toBe('plumene Sabesp 2500');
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

      // O gestor de tráfego não liga; o dono, o sócio e o Financeiro (decisão 0068) sim. Agendamento liga, mas não
      // dá baixa: o boleto fica agendado.
      await s.como(usuario(GESTOR));
      expect((await s.erro('PT403', `select api.ap_link_receipt($1, $2)`, [igual.id, b1.id])).message).toBe(
        'CAP-403',
      );
      await s.como(usuario(DONO));
      expect(
        await s.valor(`select api.ap_link_receipt($1, $2) ->> 'link_status'`, [agendado.id, b1.id]),
      ).toBe('confirmed');
      expect(
        await s.valor(
          `select payment_status::text || ':' || (scheduled_at is not null) from mkt.ap_bills where id = $1`,
          [b1.id],
        ),
      ).toBe('pending:true');
      // Desligar o agendamento tira o agendado.
      await s.valor(`select api.ap_link_receipt($1, null)`, [agendado.id]);
      expect(await s.valor(`select scheduled_at is null from mkt.ap_bills where id = $1`, [b1.id])).toBe(
        true,
      );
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

  it('foto e print sobem; o comprovante anexado no boleto liga na hora, e o agendamento deixa o boleto agendado', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 1);
      const foto = 'comprovantes/2026/12/00000000-0000-4000-8000-0000000000f1.jpg';
      // Como quem sobe: foto e print entram; outro tipo de arquivo não.
      await s.como(usuario(FINANCEIRO));
      await s.exec(`insert into storage.objects (bucket_id, name) values ('contas-a-pagar', '${foto}')`);
      await s.erro(
        '42501',
        `insert into storage.objects (bucket_id, name)
         values ('contas-a-pagar', 'comprovantes/2026/12/00000000-0000-4000-8000-0000000000f2.exe')`,
      );
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      const print = { file_path: foto, paid_on: '2026-12-10', amount_cents: 48900, payee: 'Wesley' };
      // Só quem liga anexa no boleto (o gestor de tráfego não).
      await s.como(usuario(GESTOR));
      expect(
        (await s.erro('PT403', `select api.ap_attach_receipt($1, $2)`, [b.id, JSON.stringify(print)]))
          .message,
      ).toBe('CAP-403');

      await s.como(usuario(DONO));
      // O comprovante de agendamento anexado deixa o boleto agendado, ainda em aberto.
      const fotoAgendada = 'comprovantes/2026/12/00000000-0000-4000-8000-0000000000f4.jpg';
      await s.exec(
        `insert into storage.objects (bucket_id, name) values ('contas-a-pagar', '${fotoAgendada}')`,
      );
      const agendado = await s.valor<{ link_status: string }>(`select api.ap_attach_receipt($1, $2)`, [
        b.id,
        JSON.stringify({ ...print, file_path: fotoAgendada, is_scheduled: true }),
      ]);
      expect(agendado.link_status).toBe('confirmed');
      expect(
        await s.valor(
          `select payment_status::text || ':' || (scheduled_at is not null) from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toBe('pending:true');

      // Valor diferente do boleto (juros) e nome diferente: liga porque a pessoa escolheu o boleto.
      const r = await s.valor<{ code: string; link_status: string; bill_code: string }>(
        `select api.ap_attach_receipt($1, $2)`,
        [b.id, JSON.stringify(print)],
      );
      expect(r.link_status).toBe('confirmed');
      expect(r.bill_code).toBe(b.code);
      expect(await s.valor(`select paid_cents::int from mkt.ap_bills where id = $1`, [b.id])).toBe(48900);
      // O mesmo boleto não recebe um segundo comprovante.
      const outro = 'comprovantes/2026/12/00000000-0000-4000-8000-0000000000f3.png';
      await s.exec(`insert into storage.objects (bucket_id, name) values ('contas-a-pagar', '${outro}')`);
      const pago = await s.erro('PT409', `select api.ap_attach_receipt($1, $2)`, [
        b.id,
        JSON.stringify({ ...print, file_path: outro }),
      ]);
      expect(pago.detail).toBe('already_paid');
    });
  });

  it('a foto lida pela metade fica "A conferir"; completar o valor e a data liga sozinho', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 1);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      const metade = await comprovante(s, { file_path: ARQ('comprovantes', 1), payee: 'Enel' });
      expect(metade.link_status).not.toBe('auto_linked');
      const r = await s.valor<{ link_status: string; bill_code: string }>(
        `select api.ap_update_receipt($1, $2)`,
        [metade.id, JSON.stringify({ paid_on: '2026-12-10', amount_cents: 48731 })],
      );
      expect(r.link_status).toBe('auto_linked');
      expect(r.bill_code).toBe(b.code);
      // Ligado (decisão 0072): corrigir o valor para o líquido corrige o pago e o abatimento vira desconto.
      const corrigido = await s.valor<{ link_status: string; bill_code: string }>(
        `select api.ap_update_receipt($1, $2)`,
        [metade.id, '{"amount_cents": 40000, "is_scheduled": true}'],
      );
      expect(corrigido).toMatchObject({ link_status: 'auto_linked', bill_code: b.code });
      expect(
        await s.valor(
          `select payment_status::text || ':' || paid_cents || ':' || discount_cents || ':' || discount_note
             from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toBe('paid:40000:8731:Abatimento no pagamento');
      expect(await s.valor(`select is_scheduled from mkt.ap_receipts where id = $1`, [metade.id])).toBe(
        false,
      );
      // A lista para reler mostra o ligado do mês; o valor pago também muda à mão.
      const lista = await s.valor<Array<{ code: string; amount_cents: number; bill_code: string }>>(
        `select api.ap_paid_receipts('2026-12')`,
      );
      expect(lista).toEqual([
        expect.objectContaining({ code: metade.code, amount_cents: 40000, bill_code: b.code }),
      ]);
      expect(await s.valor(`select api.ap_paid_receipts('2026-11')`)).toEqual([]);
      await s.erro('PT400', `select api.ap_paid_receipts('x')`);
      const pago = await s.valor<{ paid_cents: number; discount_cents: number }>(
        `select api.ap_set_paid($1, '{"paid_cents": 41000}')`,
        [b.id],
      );
      expect(pago).toMatchObject({ paid_cents: 41000, discount_cents: 8731 });
      await s.erro('PT422', `select api.ap_set_paid($1, '{"paid_cents": 0}')`, [b.id]);
      // Comprovantes da conta (decisão 0074): o Editar lista e o dono exclui; a conta volta a pendente.
      expect(await s.valor(`select api.ap_bill_receipts($1)`, [b.id])).toEqual([
        expect.objectContaining({
          id: metade.id,
          code: metade.code,
          is_scheduled: false,
          amount_cents: 40000,
        }),
      ]);
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_delete_receipt($1)`, [metade.id]);
      expect(await s.valor(`select api.ap_bill_receipts($1)`, [b.id])).toEqual([]);
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'pending',
      );
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_update_receipt($1, '{}')`, [metade.id]);
    });
  });

  it('aprende: a categoria pelo beneficiário e a empresa pelo CNPJ do pagador', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const vazio = await s.valor<{ category: string | null; company: string | null }>(
        `select api.ap_suggest($1)`,
        [JSON.stringify({ beneficiary_doc: '61.695.227/0001-93', payer_doc: '11222333000181' })],
      );
      expect(vazio).toEqual({ category: null, company: null });
      await boleto(s, {
        file_path: ARQ('boletos', 1),
        company: 'plumene',
        category: 'electricity',
        beneficiary: 'Enel',
        beneficiary_doc: '61695227000193',
        payer_doc: '11.222.333/0001-81',
      });
      const sabe = await s.valor<{ category: string; company: string }>(`select api.ap_suggest($1)`, [
        JSON.stringify({ beneficiary_doc: '61.695.227/0001-93', payer_doc: '11222333000181' }),
      ]);
      expect(sabe).toEqual({ category: 'electricity', company: 'plumene' });
      // Sem CNPJ, pelo nome.
      expect(
        await s.valor(`select api.ap_suggest($1) ->> 'category'`, [JSON.stringify({ beneficiary: 'ENEL' })]),
      ).toBe('electricity');
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_suggest('{}')`);
    });
  });

  it('área de Pix: sem linha é Pix, troca à mão e conta no resumo', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(FINANCEIRO));
      const comLinha = await boleto(s, {
        file_path: ARQ('boletos', 1),
        amount_cents: 10000,
        due_on: '2026-12-20',
        barcode: '34191166500001523901090000012345678901234567',
      });
      const pix = await boleto(s, { file_path: ARQ('boletos', 2), amount_cents: 5000, due_on: '2026-12-20' });
      const outro = await boleto(s, {
        file_path: ARQ('boletos', 3),
        amount_cents: 7000,
        due_on: '2026-12-20',
      });
      type Lista = {
        bills: { id: string; code: string; payment_method: string; pix_code: string | null }[];
        counts: { pix: number; boleto: number };
      };
      const so = await s.valor<Lista>(`select api.ap_list('{"method": "pix"}')`);
      expect(so.bills.map((b) => b.code).sort()).toEqual([pix.code, outro.code].sort());
      expect(so.counts).toMatchObject({ pix: 2, boleto: 1 });
      const r = await s.valor<{ payment_method: string; pix_code: string }>(
        `select api.ap_set_payment($1, $2)`,
        [pix.id, JSON.stringify({ pix_code: ' 00020126  br.gov.bcb.pix ' })],
      );
      expect(r).toMatchObject({ payment_method: 'pix', pix_code: '00020126 br.gov.bcb.pix' });
      // Trocar à mão: o Pix vira boleto e volta.
      await s.valor(`select api.ap_set_payment($1, '{"method": "boleto"}')`, [outro.id]);
      const boletos = await s.valor<Lista>(`select api.ap_list('{"method": "boleto"}')`);
      expect(boletos.bills.map((b) => b.code).sort()).toEqual([comLinha.code, outro.code].sort());
      await s.erro('PT422', `select api.ap_set_payment($1, '{"method": "ted"}')`, [outro.id]);
      await s.erro('PT400', `select api.ap_list('{"method": "ted"}')`);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_set_payment($1, '{}')`, [outro.id]);
    });
  });

  it('boleto que era comprovante vira comprovante, com o mesmo arquivo, e liga sozinho', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const conta = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Tecidos Silva',
        amount_cents: 48731,
        due_on: '2026-12-15',
        barcode: '34191166500001523901090000012345678901234567',
      });
      const engano = await boleto(s, {
        file_path: ARQ('boletos', 2),
        beneficiary: 'Tecidos Silva',
        amount_cents: 48731,
      });
      const r = await s.valor<{
        bill_code: string;
        code: string;
        link_status: string;
        linked_bill_code: string | null;
      }>(`select api.ap_bill_to_receipt($1, $2)`, [
        engano.id,
        JSON.stringify({ paid_on: '2026-12-10', payee: 'TECIDOS SILVA LTDA' }),
      ]);
      expect(r.bill_code).toBe(engano.code);
      expect(r.code).toMatch(/^COMP-/);
      expect(r.linked_bill_code).toBe(conta.code);
      await s.erro('PT404', `select api.ap_bill_to_receipt($1, '{}')`, [engano.id]);
      // O que ficou pago (ligado) não vira comprovante.
      await s.erro('PT409', `select api.ap_bill_to_receipt($1, '{}')`, [conta.id]);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_bill_to_receipt($1, '{}')`, [conta.id]);
      await s.como(postgres);
      expect(
        await s.valor(`select count(*)::int from mkt.ap_deleted_bills where code = $1`, [engano.code]),
      ).toBe(1);
    });
  });

  it('lançar Pix à mão: sem foto ou com várias, observação e chave; mais uma foto depois', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(FINANCEIRO));
      const semFoto = await s.valor<{ id: string; code: string }>(`select api.ap_create_pix($1)`, [
        JSON.stringify({
          company: 'cs',
          beneficiary: 'Linhas Paraná',
          pix_code: 'financeiro@linhas.example.com',
          amount_cents: 35000,
          due_on: '2026-12-12',
          category: 'trims',
          notes: 'Linha preta, pedido 88',
        }),
      ]);
      const comFotos = await s.valor<{ id: string; code: string }>(`select api.ap_create_pix($1)`, [
        JSON.stringify({
          company: 'cs',
          beneficiary: 'Linhas Paraná',
          amount_cents: 12000,
          files: [
            { file_path: ARQ('boletos', 1), file_name: 'pix.jpg' },
            { file_path: ARQ('boletos', 2), file_name: 'nota.jpg' },
          ],
        }),
      ]);
      await s.como(postgres);
      expect(
        await s.valor(
          `select payment_method || '|' || pix_code || '|' || notes from mkt.ap_bills where id = $1`,
          [semFoto.id],
        ),
      ).toBe('pix|financeiro@linhas.example.com|Linha preta, pedido 88');
      await s.como(usuario(FINANCEIRO));
      expect(
        (await s.valor<{ file_name: string }[]>(`select api.ap_bill_files($1)`, [comFotos.id])).map(
          (f) => f.file_name,
        ),
      ).toEqual(['pix.jpg', 'nota.jpg']);
      // A primeira foto de uma conta sem foto vira o arquivo dela.
      await s.valor(`select api.ap_add_bill_file($1, $2)`, [
        semFoto.id,
        JSON.stringify({ file_path: ARQ('boletos', 3), file_name: 'pedido.jpg' }),
      ]);
      expect((await s.valor<unknown[]>(`select api.ap_bill_files($1)`, [semFoto.id])).length).toBe(1);
      await s.erro('PT422', `select api.ap_add_bill_file($1, '{"file_path": "boletos/nao-existe.pdf"}')`, [
        semFoto.id,
      ]);
      await s.erro('PT422', `select api.ap_create_pix('{"beneficiary": "Sem empresa"}')`);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_create_pix('{"company": "cs"}')`);
      await s.erro('PT403', `select api.ap_bill_files($1)`, [semFoto.id]);
    });
  });

  it('desconto: o valor fica, e o comprovante com o valor descontado liga sozinho', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const conta = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Aviamentos Bom Preço',
        amount_cents: 100000,
        due_on: '2026-12-15',
      });
      await s.erro('PT422', `select api.ap_set_discount($1, '{"discount_cents": 100001}')`, [conta.id]);
      await s.erro('PT422', `select api.ap_set_discount($1, '{"discount_cents": -1}')`, [conta.id]);
      await s.valor(
        `select api.ap_set_discount($1, '{"discount_cents": 5000, "discount_note": "  Pagamento à vista "}')`,
        [conta.id],
      );
      // Pedido sem a observação mantém a que estava (decisão 0069).
      await s.valor(`select api.ap_set_discount($1, '{"discount_cents": 5000}')`, [conta.id]);
      const lista = await s.valor<{
        bills: { code: string; amount_cents: number; discount_cents: number; discount_note: string | null }[];
      }>(`select api.ap_list('{"tab": "pending"}')`);
      expect(lista.bills.find((b) => b.code === conta.code)).toMatchObject({
        amount_cents: 100000,
        discount_cents: 5000,
        discount_note: 'Pagamento à vista',
      });
      const r = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        amount_cents: 95000,
        paid_on: '2026-12-14',
        payee: 'AVIAMENTOS BOM PRECO LTDA',
      });
      expect(r.bill_code).toBe(conta.code);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_set_discount($1, '{}')`, [conta.id]);
    });
  });

  it('nomes conhecidos: um por CNPJ, com a grafia mais usada', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 4);
      await s.como(usuario(FINANCEIRO));
      expect(await s.valor(`select api.ap_payees()`)).toEqual([]);
      const base = { company: 'plumene', category: 'electricity', beneficiary_doc: '61695227000193' };
      await boleto(s, { ...base, file_path: ARQ('boletos', 1), beneficiary: 'Francisco Tecidos Ltda' });
      await boleto(s, { ...base, file_path: ARQ('boletos', 2), beneficiary: 'Francisco Tecidos Ltda' });
      await boleto(s, { ...base, file_path: ARQ('boletos', 3), beneficiary: 'FRANSCI' });
      await boleto(s, {
        company: 'cs',
        category: 'electricity',
        file_path: ARQ('boletos', 4),
        beneficiary: 'Enel',
      });
      const lista =
        await s.valor<{ name: string; doc: string | null; uses: number }[]>(`select api.ap_payees()`);
      expect(lista).toEqual([
        { name: 'Francisco Tecidos Ltda', doc: '61695227000193', uses: 3 },
        { name: 'Enel', doc: null, uses: 1 },
      ]);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_payees()`);
    });
  });

  it('leitura pela IA: quem envia pode, com teto de 300 por dia', async () => {
    await caso(db, postgres, async (s) => {
      await s.como(usuario(FINANCEIRO));
      expect(await s.valor(`select api.ap_ai_ticket('boleto') ->> 'today'`)).toBe('1');
      await s.erro('PT422', `select api.ap_ai_ticket('foto')`);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_ai_ticket('boleto')`);
      await s.como(postgres);
      await s.exec(
        `insert into mkt.ap_ai_reads (kind, created_by) select 'comprovante', created_by from mkt.ap_ai_reads, generate_series(1, 299)`,
      );
      await s.como(usuario(DONO));
      await s.erro('PT429', `select api.ap_ai_ticket('comprovante')`);
    });
  });

  it('o dono e o financeiro trocam o modelo e o teto do dia; o gestor não (decisões 0058 e 0078)', async () => {
    await caso(db, postgres, async (s) => {
      await s.como(usuario(DONO));
      expect(await s.valor(`select api.ap_ai_settings() ->> 'model'`)).toBe('claude-opus-5-5');
      const r = await s.valor<{ model: string; daily_cap: number }>(`select api.ap_set_ai_settings($1)`, [
        JSON.stringify({ model: 'claude-haiku-5-5', daily_cap: 1 }),
      ]);
      expect([r.model, r.daily_cap]).toEqual(['claude-haiku-5-5', 1]);
      await s.erro('PT422', `select api.ap_set_ai_settings('{"model": "gpt"}')`);
      await s.erro('PT422', `select api.ap_set_ai_settings('{"daily_cap": -1}')`);
      expect(await s.valor(`select api.ap_ai_ticket('boleto') ->> 'model'`)).toBe('claude-haiku-5-5');
      await s.erro('PT429', `select api.ap_ai_ticket('boleto')`);
      await s.como(usuario(FINANCEIRO));
      expect(await s.valor(`select api.ap_ai_settings() ->> 'model'`)).toBe('claude-haiku-5-5');
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_ai_settings()`);
      await s.erro('PT403', `select api.ap_set_ai_settings('{"daily_cap": 2000}')`);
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

describe('boletos com pendência (pedido do dono em 08/12)', () => {
  it('a aba issues lista o que falta ou parece repetido, e o boleto completo sai sozinho dela', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 4);
      await s.como(usuario(FINANCEIRO));
      const completo = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Sabesp',
        amount_cents: 10000,
        due_on: '2026-12-20',
        barcode: '34191166500001523901090000012345678901234567',
      });
      const semNada = await boleto(s, { file_path: ARQ('boletos', 2) });
      const parecido = await boleto(s, {
        file_path: ARQ('boletos', 3),
        beneficiary: 'SABESP',
        amount_cents: 10000,
        due_on: '2026-12-20',
        barcode: '34191166500001523901090000012345678901234568',
      });
      type Lista = { bills: { code: string; issues: string[] }[]; counts: { issues: number } };
      const lista = await s.valor<Lista>(`select api.ap_list('{"tab": "issues"}')`);
      const por = Object.fromEntries(lista.bills.map((b) => [b.code, b.issues]));
      // Sem linha agora é Pix (área de Pix, 09/12): não é pendência.
      expect(por[semNada.code]).toEqual(['beneficiary', 'amount', 'due_on']);
      expect(por[parecido.code]).toEqual(['similar']);
      expect(por[completo.code]).toEqual(['similar']);
      expect(lista.counts.issues).toBe(3);

      // Completar tira da aba; nos Pendentes o boleto continua, com issues vazio.
      const atual = await s.valor<string>(`select updated_at::text from mkt.ap_bills where id = $1`, [
        semNada.id,
      ]);
      await s.valor(`select api.ap_update_bill($1, $2, $3)`, [
        semNada.id,
        JSON.stringify({
          beneficiary: 'Enel',
          amount_cents: 20500,
          due_on: '2026-12-22',
          digitable_line: '34191090000012345678901234567890116650000152390',
        }),
        atual,
      ]);
      const depois = await s.valor<Lista>(`select api.ap_list('{"tab": "issues"}')`);
      expect(depois.bills.map((b) => b.code)).not.toContain(semNada.code);
      const pendentes = await s.valor<Lista>(`select api.ap_list('{"tab": "pending"}')`);
      expect(pendentes.bills.find((b) => b.code === semNada.code)?.issues).toEqual([]);
    });
  });
});

describe('excluir boleto (pedido do dono em 08/12)', () => {
  it('apaga o em aberto guardando a cópia; o pago não se apaga', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const a = await boleto(s, { file_path: ARQ('boletos', 1), amount_cents: 1000 });
      const quando = await s.valor<string>(`select updated_at::text from mkt.ap_bills where id = $1`, [a.id]);
      expect(
        (await s.erro('PT409', `select api.ap_delete_bill($1, now() - interval '1 day')`, [a.id])).message,
      ).toBe('CAP-409');
      expect(await s.valor(`select api.ap_delete_bill($1, $2)`, [a.id, quando])).toEqual({ code: a.code });
      expect((await s.erro('PT404', `select api.ap_delete_bill($1, $2)`, [a.id, quando])).message).toBe(
        'CAP-404',
      );
      await s.como(postgres);
      expect(
        await s.valor(`select snapshot->>'code' from mkt.ap_deleted_bills where bill_id = $1`, [a.id]),
      ).toBe(a.code);
    });
  });
});

describe('comprovante repetido e pagamento agendado (pedidos do dono em 09/12)', () => {
  it('o mesmo arquivo ou a mesma linha não entra de novo', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 6);
      await s.como(usuario(FINANCEIRO));
      const H = 'a'.repeat(64);
      const LINHA = '34191090000012345678901234567890116650000152390';
      const c1 = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        file_hash: H,
        paid_on: '2026-12-09',
        amount_cents: 5000,
        payee: 'Sabesp',
        digitable_line: LINHA,
      });
      const repetidos = [
        { file_path: ARQ('comprovantes', 2), file_hash: H },
        { file_path: ARQ('comprovantes', 3), digitable_line: LINHA },
      ];
      for (const r of repetidos) {
        const e = await s.erro('PT409', `select api.ap_add_receipt($1)`, [JSON.stringify(r)]);
        expect(e.message).toBe('CAP-409');
        expect(e.detail).toBe(c1.code);
      }
      // O mesmo valor, dia e recebedor, de outro arquivo e sem linha, entra (pode ser outra conta igual).
      await comprovante(s, {
        file_path: ARQ('comprovantes', 4),
        paid_on: '2026-12-09',
        amount_cents: 5000,
        payee: 'Sabesp',
      });
    });
  });

  it('mesmo código com outra data ou valor é dúvida; "mesmo assim" entra com nota (decisão 0077)', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 5);
      await s.como(usuario(FINANCEIRO));
      const H = 'b'.repeat(64);
      const LINHA = '34191090000012345678901234567890116650000152390';
      const c1 = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        file_hash: H,
        paid_on: '2026-12-09',
        amount_cents: 5000,
        digitable_line: LINHA,
      });
      // Mesma linha, outra data: não é repetido certo, a tela pergunta.
      const outraData = {
        file_path: ARQ('comprovantes', 2),
        paid_on: '2026-12-20',
        amount_cents: 5000,
        digitable_line: LINHA,
      };
      const d = await s.erro('PT409', `select api.ap_add_receipt($1)`, [JSON.stringify(outraData)]);
      expect(d.detail).toBe(`doubt:${c1.code}`);
      const outroValor = {
        file_path: ARQ('comprovantes', 3),
        paid_on: '2026-12-09',
        amount_cents: 7000,
        digitable_line: LINHA,
      };
      expect(
        (await s.erro('PT409', `select api.ap_add_receipt($1)`, [JSON.stringify(outroValor)])).detail,
      ).toBe(`doubt:${c1.code}`);
      // Mesma linha, mesma data e valor: repetido.
      const igual = {
        file_path: ARQ('comprovantes', 4),
        paid_on: '2026-12-09',
        amount_cents: 5000,
        digitable_line: LINHA,
      };
      expect((await s.erro('PT409', `select api.ap_add_receipt($1)`, [JSON.stringify(igual)])).detail).toBe(
        c1.code,
      );
      // Mesmo assim: a dúvida e até o mesmo arquivo entram, com a nota.
      const c2 = await comprovante(s, { ...outraData, allow_duplicate: true });
      const c3 = await comprovante(s, {
        file_path: ARQ('comprovantes', 5),
        file_hash: H,
        allow_duplicate: true,
      });
      const notas = await s.linhas<{ code: string; notes: string; file_hash: string | null }>(
        `select code, notes, file_hash from mkt.ap_receipts where code = any($1) order by code`,
        [[c2.code, c3.code]],
      );
      expect(notas.map((n) => n.notes)).toEqual([
        `Enviado mesmo repetido de ${c1.code}`,
        `Enviado mesmo repetido de ${c1.code}`,
      ]);
      expect(notas.find((n) => n.code === c3.code)?.file_hash).toBeNull();
    });
  });

  it('pesquisa em todas as contas, pagas e em aberto, e tudo na ordem do código (decisão 0079)', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 4);
      await s.como(usuario(FINANCEIRO));
      const LINHA = '34191090000012345678901234567890116650000152390';
      const a = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Água São Paulo',
        amount_cents: 987654,
      });
      const b = await boleto(s, {
        file_path: ARQ('boletos', 2),
        beneficiary: 'Enel',
        amount_cents: 15239,
        digitable_line: LINHA,
      });
      const c = await boleto(s, {
        file_path: ARQ('boletos', 3),
        beneficiary: 'Agua Mineral',
        amount_cents: 500,
      });
      const pago = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-01-15',
        amount_cents: 500,
        payee: 'Agua Mineral',
      });
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_link_receipt($1, $2)`, [pago.id, c.id]);
      await s.como(usuario(FINANCEIRO));
      type L = { bills: { code: string; payment_status: string }[]; receipts: unknown[] };
      const busca = async (q: string) =>
        (await s.valor<L>(`select api.ap_list($1)`, [JSON.stringify({ tab: 'paid', search: q })])).bills.map(
          (x) => x.code,
        );
      // Sem acento e sem olhar a aba ou o mês: acha a paga de janeiro e a pendente.
      expect(await busca('agua')).toEqual([a.code, c.code]);
      expect(await busca('9.876,54')).toEqual([a.code]);
      expect(await busca('152,39')).toEqual([b.code]);
      expect(await busca('0116650')).toEqual([b.code]);
      expect(await busca(pago.code)).toEqual([c.code]);
      expect(await busca(b.code.toLowerCase())).toEqual([b.code]);
      const pendentes = await s.valor<L>(`select api.ap_list('{"tab": "pending"}')`);
      expect(pendentes.bills.map((x) => x.code)).toEqual([a.code, b.code]);
    });
  });

  it('marcar agendado, filtrar e desmarcar; pago não se marca', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const a = await boleto(s, { file_path: ARQ('boletos', 1), amount_cents: 1000 });
      const b = await boleto(s, { file_path: ARQ('boletos', 2), amount_cents: 2000 });
      await s.valor(`select api.ap_mark_scheduled($1, true)`, [a.id]);
      type L = { bills: { code: string; scheduled_at: string | null }[]; counts: { scheduled: number } };
      const sim = await s.valor<L>(`select api.ap_list('{"tab": "pending", "scheduled": "yes"}')`);
      expect(sim.bills.map((x) => x.code)).toEqual([a.code]);
      expect(sim.counts.scheduled).toBe(1);
      const nao = await s.valor<L>(`select api.ap_list('{"tab": "pending", "scheduled": "no"}')`);
      expect(nao.bills.map((x) => x.code)).toEqual([b.code]);
      await s.valor(`select api.ap_mark_scheduled($1, false)`, [a.id]);
      const depois = await s.valor<L>(`select api.ap_list('{"tab": "pending", "scheduled": "yes"}')`);
      expect(depois.bills).toEqual([]);
      expect((await s.erro('PT400', `select api.ap_list('{"scheduled": "talvez"}')`)).message).toBe(
        'CAP-400',
      );
    });
  });

  it('o agendamento liga sozinho e deixa o boleto agendado; o pagamento depois, com a mesma linha, dá baixa', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(FINANCEIRO));
      const LINHA = '34191090000012345678901234567890116650000152390';
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Sabesp',
        amount_cents: 15239,
        digitable_line: LINHA,
      });
      const ag = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-12-15',
        amount_cents: 15239,
        payee: 'Sabesp',
        digitable_line: LINHA,
        is_scheduled: true,
      });
      expect(ag.link_status).toBe('auto_linked');
      expect(ag.bill_code).toBe(b.code);
      expect(
        await s.valor(
          `select payment_status::text || ':' || (scheduled_at is not null) from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toBe('pending:true');
      // O mesmo agendamento de novo é repetido.
      const rep = await s.erro('PT409', `select api.ap_add_receipt($1)`, [
        JSON.stringify({ file_path: ARQ('comprovantes', 2), digitable_line: LINHA, is_scheduled: true }),
      ]);
      expect(rep.detail).toBe(ag.code);
      // O comprovante do pagamento, com a mesma linha, entra e dá baixa.
      const pago = await comprovante(s, {
        file_path: ARQ('comprovantes', 3),
        paid_on: '2026-12-15',
        amount_cents: 15239,
        payee: 'Sabesp',
        digitable_line: LINHA,
      });
      expect(pago.link_status).toBe('auto_linked');
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'paid',
      );
    });
  });

  it('o agendamento só com o mesmo valor, de outro nome, fica para conferir (decisão 0071)', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Tecidos Ltda',
        amount_cents: 32100,
      });
      const ag = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        amount_cents: 32100,
        payee: 'Banco Itau',
        is_scheduled: true,
      });
      expect(ag.link_status).toBe('to_review');
      expect(await s.valor(`select scheduled_at is null from mkt.ap_bills where id = $1`, [b.id])).toBe(true);
      // O pagamento com o mesmo dado incerto também fica para conferir.
      const pg = await comprovante(s, {
        file_path: ARQ('comprovantes', 2),
        paid_on: '2026-12-09',
        amount_cents: 32100,
        payee: 'Banco Itau',
      });
      expect(pg.link_status).toBe('to_review');
    });
  });

  it('ligar à mão o comprovante sem valor e sem data usa o valor do boleto e o dia do envio', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 1);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      const c = await comprovante(s, { file_path: ARQ('comprovantes', 1) });
      await s.como(usuario(DONO));
      expect(await s.valor(`select api.ap_link_receipt($1, $2) ->> 'link_status'`, [c.id, b.id])).toBe(
        'confirmed',
      );
      expect(
        await s.valor(
          `select payment_status::text || ':' || paid_cents || ':' || (paid_on = (now() at time zone 'America/Sao_Paulo')::date)
             from mkt.ap_bills where id = $1`,
          [b.id],
        ),
      ).toBe('paid:48731:true');
      expect(
        await s.valor(`select notes like '%Ligado à mão%' from mkt.ap_receipts where id = $1`, [c.id]),
      ).toBe(true);
    });
  });

  it('Lixeira (decisão 0070): lista o excluído e restaura o boleto e o comprovante', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const a = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Sabesp', amount_cents: 1000 });
      const c = await comprovante(s, { file_path: ARQ('comprovantes', 1), amount_cents: 777 });
      const quando = await s.valor<string>(`select updated_at::text from mkt.ap_bills where id = $1`, [a.id]);
      await s.valor(`select api.ap_delete_bill($1, $2)`, [a.id, quando]);
      // Decisão 0078: o financeiro também vê a Lixeira; o gestor não.
      await s.valor(`select api.ap_trash()`);
      await s.como(usuario(GESTOR));
      expect((await s.erro('PT403', `select api.ap_trash()`)).message).toBe('CAP-403');
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_delete_receipt($1)`, [c.id]);
      type Lixo = { bills: { id: string; code: string }[]; receipts: { id: string; code: string }[] };
      const lixo = await s.valor<Lixo>(`select api.ap_trash()`);
      expect(lixo.bills.map((x) => x.code)).toEqual([a.code]);
      expect(lixo.receipts.map((x) => x.code)).toEqual([c.code]);
      await s.erro('PT400', `select api.ap_restore('outro', $1)`, [lixo.bills[0]?.id]);
      expect(await s.valor(`select api.ap_restore('bill', $1)`, [lixo.bills[0]?.id])).toEqual({
        kind: 'bill',
        code: a.code,
      });
      expect(await s.valor(`select api.ap_restore('receipt', $1)`, [lixo.receipts[0]?.id])).toMatchObject({
        code: c.code,
      });
      expect(await s.valor(`select count(*)::int from mkt.ap_bills where id = $1`, [a.id])).toBe(1);
      expect(await s.valor(`select link_status::text from mkt.ap_receipts where id = $1`, [c.id])).toBe(
        'unlinked',
      );
      expect(await s.valor<Lixo>(`select api.ap_trash()`)).toEqual({ bills: [], receipts: [] });
      await s.erro('PT404', `select api.ap_restore('bill', $1)`, [lixo.bills[0]?.id]);
    });
  });

  it('excluir comprovante: o repetido ligado ao mesmo boleto sai e o boleto segue pago; o único volta a pendente', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      const um = await comprovante(s, { file_path: ARQ('comprovantes', 1) });
      const dois = await comprovante(s, { file_path: ARQ('comprovantes', 2) });
      await s.como(usuario(GESTOR));
      expect((await s.erro('PT403', `select api.ap_delete_receipt($1)`, [um.id])).message).toBe('CAP-403');
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_link_receipt($1, $2)`, [um.id, b.id]);
      await s.como(postgres);
      await s.exec(
        `update mkt.ap_receipts set bill_id = '${b.id}', link_status = 'confirmed' where id = '${dois.id}'`,
      );
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_delete_receipt($1)`, [dois.id]);
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'paid',
      );
      await s.valor(`select api.ap_delete_receipt($1)`, [um.id]);
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'pending',
      );
      await s.como(postgres);
      expect(await s.valor(`select count(*)::int from mkt.ap_deleted_receipts`)).toBe(2);
    });
  });

  it('cheque (decisão 0083): sem foto, dá baixa com o número e o "bom para"; excluir volta a pendente', async () => {
    await caso(db, usuario(FINANCEIRO), async (s) => {
      await arquivos(s, 2);
      await s.como(usuario(FINANCEIRO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      await s.erro('PT422', `select api.ap_pay_by_check($1, '{}')`, [b.id]);
      await s.erro('PT422', `select api.ap_pay_by_check($1, '{"check_number": "1", "category": "x"}')`, [
        b.id,
      ]);
      const r = await s.valor<{ id: string; code: string; amount_cents: number; paid_on: string }>(
        `select api.ap_pay_by_check($1, '{"check_number": " 000123 ", "check_bank": "Itaú", "good_for": "2026-12-20", "category": "suppliers"}')`,
        [b.id],
      );
      expect([r.amount_cents, r.paid_on]).toEqual([48731, '2026-12-20']);
      expect(await s.valor(`select category::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'suppliers',
      );
      const conta = await s.valor<{ payment_status: string; paid_on: string; paid_cents: number }>(
        `select to_jsonb(x) from (select payment_status::text, paid_on::text, paid_cents from mkt.ap_bills where id = $1) x`,
        [b.id],
      );
      expect(conta).toEqual({ payment_status: 'paid', paid_on: '2026-12-20', paid_cents: 48731 });
      const ligados = await s.valor<{ payment_kind: string; check_number: string; file_path: null }[]>(
        `select api.ap_bill_receipts($1)`,
        [b.id],
      );
      expect(ligados).toMatchObject([{ payment_kind: 'cheque', check_number: '000123', file_path: null }]);
      await s.erro('PT409', `select api.ap_pay_by_check($1, '{"check_number": "1"}')`, [b.id]);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_pay_by_check($1, '{"check_number": "1"}')`, [b.id]);
      await s.como(usuario(DONO));
      await s.valor(`select api.ap_delete_receipt($1)`, [r.id]);
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [b.id])).toBe(
        'pending',
      );
      // Documento sem arquivo continua proibido: só o cheque pode ficar sem foto.
      await s.como(postgres);
      await s.erro('23514', `insert into mkt.ap_receipts (amount_cents, paid_on) values (100, '2026-12-01')`);
    });
  });

  it('agendado (decisão 0086): vira pago na data agendada, depois do vencimento também; antes dela, não', async () => {
    await caso(db, usuario(DONO), async (s) => {
      await arquivos(s, 3);
      await s.como(usuario(DONO));
      const passou = await boleto(s, {
        file_path: ARQ('boletos', 1),
        beneficiary: 'Enel',
        amount_cents: 1000,
        due_on: '2026-01-05',
      });
      const futuro = await boleto(s, {
        file_path: ARQ('boletos', 2),
        beneficiary: 'Sabesp',
        amount_cents: 2000,
        due_on: '2026-01-05',
      });
      const a1 = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-01-06',
        amount_cents: 1000,
        payee: 'Enel',
        is_scheduled: true,
      });
      const a2 = await comprovante(s, {
        file_path: ARQ('comprovantes', 2),
        paid_on: '2099-01-06',
        amount_cents: 2000,
        payee: 'Sabesp',
        is_scheduled: true,
      });
      await s.valor(`select api.ap_link_receipt($1, $2)`, [a1.id, passou.id]);
      await s.valor(`select api.ap_link_receipt($1, $2)`, [a2.id, futuro.id]);
      await s.como(usuario(GESTOR));
      await s.erro('PT403', `select api.ap_settle_scheduled()`);
      await s.como(usuario(DONO));
      expect(await s.valor(`select api.ap_settle_scheduled() ->> 'settled'`)).toBe('1');
      const conta = await s.valor<{ payment_status: string; paid_on: string; paid_cents: number }>(
        `select to_jsonb(x) from (select payment_status::text, paid_on::text, paid_cents from mkt.ap_bills where id = $1) x`,
        [passou.id],
      );
      expect(conta).toEqual({ payment_status: 'paid', paid_on: '2026-01-06', paid_cents: 1000 });
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [futuro.id])).toBe(
        'pending',
      );
      // De novo não faz nada; desligar o comprovante volta a conta a pendente.
      expect(await s.valor(`select api.ap_settle_scheduled() ->> 'settled'`)).toBe('0');
      await s.valor(`select api.ap_link_receipt($1, null)`, [a1.id]);
      expect(await s.valor(`select payment_status::text from mkt.ap_bills where id = $1`, [passou.id])).toBe(
        'pending',
      );
      // Data da operação antes do vencimento não dá baixa antes da hora; vários comprovantes, uma baixa só.
      await s.como(postgres);
      await s.exec(`insert into storage.objects (bucket_id, name) values ('contas-a-pagar', '${ARQ('boletos', 9)}'),
                    ('contas-a-pagar', '${ARQ('comprovantes', 8)}'), ('contas-a-pagar', '${ARQ('comprovantes', 9)}')`);
      await s.como(usuario(DONO));
      const dois = await boleto(s, {
        file_path: ARQ('boletos', 9),
        beneficiary: 'Light',
        amount_cents: 3000,
        due_on: '2099-01-10',
      });
      const v1 = await comprovante(s, {
        file_path: ARQ('comprovantes', 8),
        paid_on: '2026-01-01',
        amount_cents: 3000,
        payee: 'Light',
        is_scheduled: true,
      });
      const v2 = await comprovante(s, {
        file_path: ARQ('comprovantes', 9),
        paid_on: '2026-01-02',
        amount_cents: 3000,
        payee: 'Light',
        is_scheduled: true,
        allow_duplicate: true,
      });
      await s.valor(`select api.ap_link_receipt($1, $2)`, [v1.id, dois.id]);
      await s.valor(`select api.ap_link_receipt($1, $2)`, [v2.id, dois.id]);
      expect(await s.valor(`select api.ap_settle_scheduled() ->> 'settled'`)).toBe('0');
      await s.como(postgres);
      await s.exec(`update mkt.ap_bills set due_on = '2026-01-05' where id = '${dois.id}'`);
      await s.como(usuario(DONO));
      expect(await s.valor(`select api.ap_settle_scheduled() ->> 'settled'`)).toBe('1');
      expect(await s.valor(`select paid_on::text from mkt.ap_bills where id = $1`, [dois.id])).toBe(
        '2026-01-05',
      );
    });
  });

  it('a limpeza da migração apaga os repetidos sem boleto, guarda a cópia e mantém o ligado', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(
      new URL('../migrations/20261209150000_contas_agendamento_e_limpeza.sql', import.meta.url),
      'utf8',
    );
    const limpeza = sql.slice(sql.indexOf('with chaves as'));
    await caso(db, postgres, async (s) => {
      await arquivos(s, 6);
      await s.como(usuario(DONO));
      const b = await boleto(s, { file_path: ARQ('boletos', 1), beneficiary: 'Enel', amount_cents: 48731 });
      await s.como(postgres);
      const ins = (n: number, extra: string) =>
        s.valor<string>(
          `insert into mkt.ap_receipts (file_path, file_name, paid_on, amount_cents, payee, is_scheduled, created_at)
           values ('${ARQ('comprovantes', n)}', ${extra}) returning code`,
        );
      const ligado = await ins(1, `'a.jpg', '2026-12-08', 48731, 'Enel', false, now() - interval '3 hours'`);
      await s.exec(
        `update mkt.ap_receipts set bill_id = '${b.id}', link_status = 'confirmed' where code = '${ligado}'`,
      );
      const copiaDoLigado = await ins(
        2,
        `'a.jpg', '2026-12-08', 48731, 'ENEL', false, now() - interval '2 hours'`,
      );
      const solto = await ins(3, `'b.jpg', '2026-12-08', 900, 'Fulano', false, now() - interval '2 hours'`);
      const copiaDoSolto = await ins(4, `'b.jpg', null, 900, null, false, now() - interval '1 hour'`);
      const agendamento = await ins(5, `'a.jpg', '2026-12-08', 48731, 'Enel', true, now()`);
      const outro = await ins(6, `'c.jpg', '2026-12-08', 1234, 'Sabesp', false, now()`);
      await s.exec(limpeza);
      const ficaram = await s.valor<string[]>(
        `select coalesce(jsonb_agg(code order by code), '[]') from mkt.ap_receipts`,
      );
      expect(ficaram).toEqual([ligado, solto, agendamento, outro].sort());
      const apagados = await s.valor<string[]>(
        `select coalesce(jsonb_agg(code || '>' || kept_code order by code), '[]') from mkt.ap_deleted_receipts`,
      );
      expect(apagados).toEqual([`${copiaDoLigado}>${ligado}`, `${copiaDoSolto}>${solto}`].sort());
      // Rodar de novo não muda nada.
      await s.exec(limpeza);
      expect(await s.valor(`select count(*)::int from mkt.ap_receipts`)).toBe(4);
    });
  });
});

describe('sócio de uma empresa só (decisão 0062)', () => {
  const ALVARO = '00000000-0000-4000-8000-0000000000c2';
  it('vê e grava só a Plumene, nos números e nas contas; o resto é recusado no banco', async () => {
    await caso(db, postgres, async (s) => {
      await arquivos(s, 3);
      await s.exec(`
        insert into mkt.invitations (email_normalized, display_name, role, invited_by, expires_at)
        values ('socio.plumene@example.com', 'Sócio Plumene', 'partner', '${DONO}', now() + interval '7 days');
        insert into auth.users (id, email, invited_at) values ('${ALVARO}', 'socio.plumene@example.com', now());
        update mkt.profiles set only_brand = 'plumene' where id = '${ALVARO}';
        insert into storage.objects (bucket_id, name, owner)
        values ('contas-a-pagar', 'boletos/2026/12/00000000-0000-4000-8000-0000000000a9.pdf', '${ALVARO}');
      `);
      await s.como(usuario(DONO));
      const cs = await boleto(s, { file_path: ARQ('boletos', 1), company: 'cs', amount_cents: 1000 });
      const pl = await boleto(s, { file_path: ARQ('boletos', 2), company: 'plumene', amount_cents: 2000 });

      await s.como(usuario(ALVARO));
      expect(await s.valor(`select api.my_only_brand()::text`)).toBe('plumene');
      // Números: a marca pedida vira a dele.
      expect(
        await s.valor(
          `select (mkt.parse_filters('{"brand": "cs"}')).brand_id = (select id from mkt.brands where code = 'plumene')`,
        ),
      ).toBe(true);
      // Contas: pedir a Corpo Sensual devolve só a Plumene.
      type L = { bills: { code: string }[] };
      const lista = await s.valor<L>(`select api.ap_list('{"tab": "pending", "company": "cs"}')`);
      expect(lista.bills.map((b) => b.code)).toEqual([pl.code]);
      // Gravar, mudar ou apagar boleto de outra empresa: recusado.
      const outra = await s.erro('PT403', `select api.ap_create_bill($1)`, [
        JSON.stringify({ company: 'cs', file_path: ARQ('boletos', 3) }),
      ]);
      expect(outra.message).toBe('CAP-403');
      expect((await s.erro('PT403', `select api.ap_mark_scheduled($1, true)`, [cs.id])).message).toBe(
        'CAP-403',
      );
      await s.valor(`select api.ap_mark_scheduled($1, true)`, [pl.id]);
      // Arquivo: o boleto dele abre, o da outra empresa não, e o que ele acabou de subir abre.
      expect(await s.valor(`select mkt.ap_file_allowed($1)`, [ARQ('boletos', 2)])).toBe(true);
      expect(await s.valor(`select mkt.ap_file_allowed($1)`, [ARQ('boletos', 1)])).toBe(false);
      expect(
        await s.valor(
          `select mkt.ap_file_allowed('boletos/2026/12/00000000-0000-4000-8000-0000000000a9.pdf')`,
        ),
      ).toBe(true);
      // O comprovante que ele sobe só liga sozinho a boleto da Plumene.
      const c = await comprovante(s, {
        file_path: ARQ('comprovantes', 1),
        paid_on: '2026-12-09',
        amount_cents: 1000,
      });
      expect(c.bill_code).toBeNull();

      // Quem não tem empresa única segue vendo tudo.
      await s.como(usuario(DONO));
      const tudo = await s.valor<L>(`select api.ap_list('{"tab": "pending"}')`);
      expect(tudo.bills.map((b) => b.code).sort()).toEqual([cs.code, pl.code].sort());
    });
  });
});

describe('resumo por empresa e quanto entrou e quanto saiu (decisão 0088)', () => {
  it('separa por empresa, soma as planilhas dos meses anteriores e o sócio de uma empresa vê só a dele', async () => {
    const ALVARO = '00000000-0000-4000-8000-0000000000c3';
    await caso(db, postgres, async (s) => {
      await s.exec(`insert into test.clock (now_at) values ('2026-12-20 10:00:00-03')`);
      await arquivos(s, 3);
      await s.exec(`
        insert into mkt.invitations (email_normalized, display_name, role, invited_by, expires_at)
        values ('socio.p2@example.com', 'Sócio Plumene 2', 'partner', '${DONO}', now() + interval '7 days');
        insert into auth.users (id, email, invited_at) values ('${ALVARO}', 'socio.p2@example.com', now());
        update mkt.profiles set only_brand = 'plumene' where id = '${ALVARO}';
        insert into mkt.ap_history (month, company, category, payee, amount_cents, source, source_ref)
        values ('2026-11-01', 'cs', 'sewing', 'Facção A', 300000, 'planilha', 'faccao-1'),
               ('2026-12-01', 'cs', 'commission', 'Vendedor', 50000, 'planilha', 'comissao-1'),
               ('2026-11-01', 'plumene', 'printing', 'Estamparia', 40000, 'planilha', 'estamparia-1');
      `);
      await s.como(usuario(FINANCEIRO));
      await boleto(s, { file_path: ARQ('boletos', 1), category: 'water', beneficiary: 'Sabesp', amount_cents: 10000 });
      await boleto(s, { file_path: ARQ('boletos', 2), company: 'plumene', due_on: '2026-12-10', amount_cents: 7000 });
      await boleto(s, { file_path: ARQ('boletos', 3), company: 'plumene', due_on: '2026-12-24', amount_cents: 3000 });
      await comprovante(s, { file_path: ARQ('comprovantes', 1), paid_on: '2026-12-15', amount_cents: 10000, payee: 'Sabesp' });

      await s.como(usuario(DONO));
      type Empresa = {
        company: string;
        paid_cents: number;
        history_cents: number;
        open_bills: number;
        overdue_cents: number;
        next_7_bills: number;
        by_category: { category: string; paid_cents: number }[];
        months: { month: string; paid_cents: number }[];
      };
      const r = await s.valor<{ month: string; companies: Empresa[] }>(`select api.ap_overview('{"month": "2026-12"}')`);
      expect(r.companies.map((c) => c.company)).toEqual(['plumene', 'alune', 'corpo_natural', 'cs']);
      const cs = r.companies.find((c) => c.company === 'cs');
      expect(cs).toMatchObject({ paid_cents: 60000, history_cents: 50000 });
      expect(cs?.by_category).toEqual([
        { category: 'commission', paid_cents: 50000, paid_bills: 1 },
        { category: 'water', paid_cents: 10000, paid_bills: 1 },
      ]);
      expect(cs?.months.slice(0, 2)).toEqual([
        { month: '2026-12', paid_cents: 60000 },
        { month: '2026-11', paid_cents: 300000 },
      ]);
      expect(r.companies[0]).toMatchObject({ open_bills: 2, overdue_cents: 7000, next_7_bills: 1 });
      expect((await s.erro('PT400', `select api.ap_overview('{"company": "x"}')`)).message).toBe('CAP-400');

      type Mes = { month: string; in_cents: number; out_cents: number; balance_cents: number };
      const io = await s.valor<{ months: Mes[] }>(`select api.ap_in_out('{}')`);
      const dez = io.months.find((m) => m.month === '2026-12');
      expect(dez).toBeDefined();
      if (dez) expect(dez).toMatchObject({ out_cents: 60000, balance_cents: dez.in_cents - 60000 });

      await s.como(usuario(ALVARO));
      const so = await s.valor<{ companies: Empresa[] }>(`select api.ap_overview('{"month": "2026-11"}')`);
      expect(so.companies.map((c) => [c.company, c.paid_cents])).toEqual([['plumene', 40000]]);
      expect(await s.valor(`select count(*)::int from mkt.ap_history`)).toBe(1);

      await s.como(usuario(GESTOR));
      expect((await s.erro('PT403', `select api.ap_overview('{}')`)).message).toBe('CAP-403');
      expect(await s.valor(`select count(*)::int from mkt.ap_history`)).toBe(0);
    });
  });
});
