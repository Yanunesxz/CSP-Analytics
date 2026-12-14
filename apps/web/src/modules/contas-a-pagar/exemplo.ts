/**
 * Dados de exemplo do Contas a Pagar, só no modo demonstração com `VITE_SAMPLE_DATA=true` (inventados: nenhum
 * fornecedor, valor ou PDF de verdade). Já vêm no formato das funções do banco, com os totais prontos: a regra do
 * vínculo e as somas só existem no banco (decisão 0034), e a demonstração não as repete.
 */

import type { Pendencia, RespostaDaLista, RespostaDoResumo } from '../../data/queries/contas';
import type { RespostaPorEmpresa } from './PorEmpresa';

const ARQ = (n: number) => `boletos/2026/12/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.pdf`;

function boleto(
  n: number,
  campos: Partial<RespostaDaLista['bills'][number]>,
): RespostaDaLista['bills'][number] {
  return {
    id: `demo-boleto-${n}`,
    code: `CAP-${String(n).padStart(4, '0')}`,
    company: 'cs',
    category: null,
    beneficiary: null,
    beneficiary_doc: null,
    description: null,
    competence: '2026-12',
    due_on: null,
    amount_cents: null,
    digitable_line: `3419109000001234567890123456789011665000${String(n).padStart(9, '0')}`,
    file_path: ARQ(n),
    file_name: `boleto-${n}.pdf`,
    payment_status: 'pending',
    paid_on: null,
    paid_cents: null,
    system_status: 'to_define',
    notes: null,
    updated_at: '2026-12-08T12:00:00.000Z',
    is_overdue: false,
    receipt_code: null,
    receipt_file_path: null,
    ...campos,
  };
}

const BOLETOS: RespostaDaLista['bills'] = [
  // Foto que não deu para ler: salva com pendência pelo escritório.
  boleto(7, {
    company: 'plumene',
    due_on: '2026-12-18',
    digitable_line: null,
    file_name: 'whatsapp-boleto.jpeg',
  }),
  boleto(1, {
    company: 'cs',
    category: 'electricity',
    beneficiary: 'Distribuidora de Energia Exemplo',
    due_on: '2026-12-05',
    amount_cents: 187340,
    is_overdue: true,
  }),
  boleto(2, {
    scheduled_at: '2026-12-09T10:00:00.000Z',
    company: 'plumene',
    category: 'water',
    beneficiary: 'Saneamento Exemplo',
    due_on: '2026-12-15',
    amount_cents: 41290,
  }),
  boleto(3, {
    company: 'alune',
    category: 'trims',
    beneficiary: 'Aviamentos Exemplo Ltda',
    due_on: '2026-12-18',
    amount_cents: 263500,
    payment_status: 'informed_no_receipt',
  }),
  boleto(4, {
    company: 'corpo_natural',
    category: 'software',
    beneficiary: 'Sistema Exemplo',
    due_on: '2026-12-20',
    amount_cents: 39900,
  }),
  boleto(5, {
    company: 'cs',
    category: 'freight',
    beneficiary: 'Transportadora Exemplo',
    due_on: '2026-12-03',
    amount_cents: 98015,
    payment_status: 'paid',
    paid_on: '2026-12-03',
    paid_cents: 98015,
    system_status: 'to_post',
    receipt_code: 'COMP-0001',
    receipt_file_path: 'comprovantes/2026/12/00000000-0000-4000-8000-000000000001.pdf',
  }),
  boleto(6, {
    company: 'plumene',
    category: 'suppliers',
    beneficiary: 'Tecidos Exemplo SA',
    due_on: '2026-12-01',
    amount_cents: 512000,
    payment_status: 'paid',
    paid_on: '2026-12-02',
    paid_cents: 515840,
    system_status: 'posted',
    receipt_code: 'COMP-0002',
    receipt_file_path: 'comprovantes/2026/12/00000000-0000-4000-8000-000000000002.pdf',
  }),
];

export function listaDeExemplo(
  tab: string,
  empresa: string | null,
  agendado: string | null = null,
): RespostaDaLista {
  const daEmpresa = BOLETOS.filter(
    (b) =>
      (!empresa || b.company === empresa) && (!agendado || Boolean(b.scheduled_at) === (agendado === 'sim')),
  );
  const comPendencias = daEmpresa.map((b) => ({ ...b, issues: pendenciasDeExemplo(b) }));
  const bills =
    tab === 'pending'
      ? comPendencias.filter((b) => b.payment_status !== 'paid')
      : tab === 'issues'
        ? comPendencias.filter((b) => b.payment_status !== 'paid' && b.issues.length > 0)
        : tab === 'paid'
          ? comPendencias.filter((b) => b.payment_status === 'paid')
          : [];
  return {
    has_data: true,
    month: '2026-12',
    bills,
    receipts:
      tab === 'receipts'
        ? [
            {
              id: 'demo-comp-3',
              code: 'COMP-0003',
              link_status: 'to_review',
              pix_id: null,
              paid_on: '2026-12-07',
              amount_cents: 187340,
              payee: 'Distribuidora de Energia',
              is_scheduled: false,
              file_path: 'comprovantes/2026/12/00000000-0000-4000-8000-000000000003.pdf',
              file_name: 'pix-energia.pdf',
              candidates: [
                {
                  id: 'demo-boleto-1',
                  code: 'CAP-0001',
                  company: 'cs',
                  beneficiary: 'Distribuidora de Energia Exemplo',
                  due_on: '2026-12-05',
                  amount_cents: 187340,
                },
              ],
            },
          ]
        : [],
    counts: {
      pending: 3,
      overdue: 1,
      informed_no_receipt: 1,
      to_post: 1,
      receipts_to_review: 1,
      scheduled: BOLETOS.filter((b) => b.scheduled_at && b.payment_status !== 'paid').length,
      issues: comPendencias.filter((b) => b.payment_status !== 'paid' && b.issues.length > 0).length,
    },
  };
}

export const RESUMO_DE_EXEMPLO: RespostaDoResumo = {
  has_data: true,
  month: '2026-12',
  paid_cents: 613855,
  paid_bills: 2,
  interest_cents: 3840,
  discount_cents: 0,
  by_company: [
    { company: 'plumene', paid_cents: 515840, paid_bills: 1 },
    { company: 'cs', paid_cents: 98015, paid_bills: 1 },
  ],
  by_category: [
    { company: 'cs', category: 'freight', paid_cents: 98015, paid_bills: 1 },
    { company: 'plumene', category: 'suppliers', paid_cents: 515840, paid_bills: 1 },
  ],
  open_cents: 268530,
  open_bills: 3,
  open_without_amount: 0,
  informed_no_receipt_cents: 263500,
  informed_no_receipt_bills: 1,
  unlinked_receipts: 1,
  unlinked_receipts_cents: 187340,
  to_post_bills: 1,
  months: [
    { month: '2026-12', paid_cents: 613855, paid_bills: 2 },
    { month: '2026-11', paid_cents: 0, paid_bills: 0 },
    { month: '2026-10', paid_cents: 0, paid_bills: 0 },
    { month: '2026-09', paid_cents: 0, paid_bills: 0 },
    { month: '2026-08', paid_cents: 0, paid_bills: 0 },
    { month: '2026-07', paid_cents: 0, paid_bills: 0 },
  ],
};

/** No exemplo, a mesma regra do banco (mkt.ap_bill_issues), sem o "parece repetido". */
function pendenciasDeExemplo(b: (typeof BOLETOS)[number]): Pendencia[] {
  const p: Pendencia[] = [];
  if (!b.beneficiary) p.push('beneficiary');
  if (b.amount_cents === null) p.push('amount');
  if (!b.due_on) p.push('due_on');
  if (!b.digitable_line) p.push('line');
  return p;
}

/** "Por empresa" do Resumo (decisão 0088), na demonstração com exemplo. Valores inventados. */
export const POR_EMPRESA_DE_EXEMPLO: RespostaPorEmpresa = {
  month: '2026-12',
  companies: (['plumene', 'alune', 'corpo_natural', 'cs'] as const).map((company, i) => ({
    company,
    paid_cents: [1850000, 420000, 90000, 9800000][i] ?? 0,
    paid_bills: [6, 3, 1, 41][i] ?? 0,
    history_cents: [0, 0, 0, 2500000][i] ?? 0,
    open_cents: [730000, 120000, 0, 3100000][i] ?? 0,
    open_bills: [3, 1, 0, 12][i] ?? 0,
    overdue_cents: [210000, 0, 0, 0][i] ?? 0,
    overdue_bills: [1, 0, 0, 0][i] ?? 0,
    next_7_cents: [320000, 120000, 0, 1400000][i] ?? 0,
    next_7_bills: [1, 1, 0, 5][i] ?? 0,
    scheduled_bills: [1, 0, 0, 4][i] ?? 0,
    by_category: [
      { category: 'printing' as const, paid_cents: Math.round(([1850000, 420000, 90000, 9800000][i] ?? 0) * 0.5), paid_bills: 2 },
      { category: 'suppliers' as const, paid_cents: Math.round(([1850000, 420000, 90000, 9800000][i] ?? 0) * 0.3), paid_bills: 2 },
      { category: 'freight' as const, paid_cents: Math.round(([1850000, 420000, 90000, 9800000][i] ?? 0) * 0.2), paid_bills: 1 },
    ],
    months: Array.from({ length: 12 }, (_, m) => ({
      month: `2026-${String(12 - m).padStart(2, '0')}`,
      paid_cents: Math.round(([1850000, 420000, 90000, 9800000][i] ?? 0) * (0.7 + ((m * 37) % 60) / 100)),
    })),
  })),
};
