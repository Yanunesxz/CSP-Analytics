/**
 * CSP Contas a Pagar (decisão 0056): o formato que a tela usa, a partir de `api.ap_list` e `api.ap_summary`. Só troca
 * nomes: toda conta (total do mês, vínculo, atraso) é feita no banco (decisão 0034).
 */

import type {
  CategoriaDeConta,
  EmpresaDeConta,
  SituacaoDoPagamento,
  SituacaoDoVinculo,
  SituacaoNoSistema,
} from '@csp-mkt/shared';

export const BUCKET_DAS_CONTAS = 'contas-a-pagar';

export interface Boleto {
  id: string;
  codigo: string;
  empresa: EmpresaDeConta;
  categoria: CategoriaDeConta | null;
  beneficiario: string | null;
  documento: string | null;
  descricao: string | null;
  competencia: string | null;
  vencimento: string | null;
  valor: number | null;
  linha: string | null;
  arquivo: string;
  nomeDoArquivo: string | null;
  pagamento: SituacaoDoPagamento;
  pagoEm: string | null;
  valorPago: number | null;
  sistema: SituacaoNoSistema;
  observacoes: string | null;
  atualizadoEm: string;
  vencido: boolean;
  comprovante: string | null;
  arquivoDoComprovante: string | null;
}

export interface Candidato {
  id: string;
  codigo: string;
  empresa: EmpresaDeConta;
  beneficiario: string | null;
  vencimento: string | null;
  valor: number | null;
}

export interface Comprovante {
  id: string;
  codigo: string;
  vinculo: SituacaoDoVinculo;
  idPix: string | null;
  pagoEm: string | null;
  valor: number | null;
  recebedor: string | null;
  agendado: boolean;
  arquivo: string;
  nomeDoArquivo: string | null;
  candidatos: Candidato[];
}

export interface ListaDeContas {
  mes: string;
  boletos: Boleto[];
  comprovantes: Comprovante[];
  contagens: {
    pendentes: number;
    vencidos: number;
    semComprovante: number;
    aLancar: number;
    aConferir: number;
  };
}

interface LinhaBoleto {
  id: string;
  code: string;
  company: EmpresaDeConta;
  category: CategoriaDeConta | null;
  beneficiary: string | null;
  beneficiary_doc: string | null;
  description: string | null;
  competence: string | null;
  due_on: string | null;
  amount_cents: number | null;
  digitable_line: string | null;
  file_path: string;
  file_name: string | null;
  payment_status: SituacaoDoPagamento;
  paid_on: string | null;
  paid_cents: number | null;
  system_status: SituacaoNoSistema;
  notes: string | null;
  updated_at: string;
  is_overdue: boolean | null;
  receipt_code: string | null;
  receipt_file_path: string | null;
}

interface LinhaComprovante {
  id: string;
  code: string;
  link_status: SituacaoDoVinculo;
  pix_id: string | null;
  paid_on: string | null;
  amount_cents: number | null;
  payee: string | null;
  is_scheduled: boolean;
  file_path: string;
  file_name: string | null;
  candidates: Array<{
    id: string;
    code: string;
    company: EmpresaDeConta;
    beneficiary: string | null;
    due_on: string | null;
    amount_cents: number | null;
  }>;
}

export interface RespostaDaLista {
  has_data: boolean;
  month: string;
  bills: LinhaBoleto[];
  receipts: LinhaComprovante[];
  counts: {
    pending: number;
    overdue: number;
    informed_no_receipt: number;
    to_post: number;
    receipts_to_review: number;
  };
}

export function listaDaApi(r: RespostaDaLista): ListaDeContas {
  return {
    mes: r.month,
    boletos: r.bills.map((b) => ({
      id: b.id,
      codigo: b.code,
      empresa: b.company,
      categoria: b.category,
      beneficiario: b.beneficiary,
      documento: b.beneficiary_doc,
      descricao: b.description,
      competencia: b.competence,
      vencimento: b.due_on,
      valor: b.amount_cents,
      linha: b.digitable_line,
      arquivo: b.file_path,
      nomeDoArquivo: b.file_name,
      pagamento: b.payment_status,
      pagoEm: b.paid_on,
      valorPago: b.paid_cents,
      sistema: b.system_status,
      observacoes: b.notes,
      atualizadoEm: b.updated_at,
      vencido: b.is_overdue === true,
      comprovante: b.receipt_code,
      arquivoDoComprovante: b.receipt_file_path,
    })),
    comprovantes: r.receipts.map((c) => ({
      id: c.id,
      codigo: c.code,
      vinculo: c.link_status,
      idPix: c.pix_id,
      pagoEm: c.paid_on,
      valor: c.amount_cents,
      recebedor: c.payee,
      agendado: c.is_scheduled,
      arquivo: c.file_path,
      nomeDoArquivo: c.file_name,
      candidatos: c.candidates.map((x) => ({
        id: x.id,
        codigo: x.code,
        empresa: x.company,
        beneficiario: x.beneficiary,
        vencimento: x.due_on,
        valor: x.amount_cents,
      })),
    })),
    contagens: {
      pendentes: r.counts.pending,
      vencidos: r.counts.overdue,
      semComprovante: r.counts.informed_no_receipt,
      aLancar: r.counts.to_post,
      aConferir: r.counts.receipts_to_review,
    },
  };
}

export interface ResumoDasContas {
  mes: string;
  pago: number;
  boletosPagos: number;
  juros: number;
  descontos: number;
  porEmpresa: Array<{ empresa: EmpresaDeConta; pago: number; boletos: number }>;
  porCategoria: Array<{
    empresa: EmpresaDeConta;
    categoria: CategoriaDeConta;
    pago: number;
    boletos: number;
  }>;
  emAberto: number;
  boletosEmAberto: number;
  semValor: number;
  semComprovante: number;
  boletosSemComprovante: number;
  comprovantesSemBoleto: number;
  valorSemBoleto: number;
  aLancar: number;
  meses: Array<{ mes: string; pago: number; boletos: number }>;
}

export interface RespostaDoResumo {
  has_data: boolean;
  month: string;
  paid_cents: number;
  paid_bills: number;
  interest_cents: number;
  discount_cents: number;
  by_company: Array<{ company: EmpresaDeConta; paid_cents: number; paid_bills: number }>;
  by_category: Array<{
    company: EmpresaDeConta;
    category: CategoriaDeConta;
    paid_cents: number;
    paid_bills: number;
  }>;
  open_cents: number;
  open_bills: number;
  open_without_amount: number;
  informed_no_receipt_cents: number;
  informed_no_receipt_bills: number;
  unlinked_receipts: number;
  unlinked_receipts_cents: number;
  to_post_bills: number;
  months: Array<{ month: string; paid_cents: number; paid_bills: number }>;
}

export function resumoDaApi(r: RespostaDoResumo): ResumoDasContas {
  return {
    mes: r.month,
    pago: r.paid_cents,
    boletosPagos: r.paid_bills,
    juros: r.interest_cents,
    descontos: r.discount_cents,
    porEmpresa: r.by_company.map((e) => ({ empresa: e.company, pago: e.paid_cents, boletos: e.paid_bills })),
    porCategoria: r.by_category.map((c) => ({
      empresa: c.company,
      categoria: c.category,
      pago: c.paid_cents,
      boletos: c.paid_bills,
    })),
    emAberto: r.open_cents,
    boletosEmAberto: r.open_bills,
    semValor: r.open_without_amount,
    semComprovante: r.informed_no_receipt_cents,
    boletosSemComprovante: r.informed_no_receipt_bills,
    comprovantesSemBoleto: r.unlinked_receipts,
    valorSemBoleto: r.unlinked_receipts_cents,
    aLancar: r.to_post_bills,
    meses: r.months.map((m) => ({ mes: m.month, pago: m.paid_cents, boletos: m.paid_bills })),
  };
}

/** Caminho do PDF no bucket: `boletos/AAAA/MM/<uuid>.pdf` (o mesmo formato que a política do Storage aceita). */
export function caminhoDoArquivo(pasta: 'boletos' | 'comprovantes', agora: Date, id: string): string {
  const [ano, mes] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(agora)
    .split('-');
  return `${pasta}/${ano}/${mes}/${id.toLowerCase()}.pdf`;
}

/** "R$ 1.234,56", "1234,56", "1234.56" → centavos (Postel: aceita o formato que vier). Vazio ou inválido: null. */
export function centavosDigitados(texto: string): number | null {
  let t = texto.replace(/[^\d.,]/g, '');
  if (!t) return null;
  const virgula = t.lastIndexOf(',');
  const ponto = t.lastIndexOf('.');
  const decimal = Math.max(virgula, ponto);
  if (decimal >= 0 && t.length - decimal - 1 <= 2) {
    t = `${t.slice(0, decimal).replace(/[.,]/g, '')}.${t.slice(decimal + 1)}`;
  } else {
    t = t.replace(/[.,]/g, '');
  }
  const n = Math.round(Number(t) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Centavos no campo de digitar: "1.234,56". */
export function valorNoCampo(cents: number | null): string {
  if (cents === null) return '';
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    cents / 100,
  );
}

/** O texto de cada erro das funções `api.ap_*`, na língua da operação. */
export function mensagemDoErro(codigo: string, detalhe?: string | null): string {
  if (codigo === 'CAP-409' && detalhe === 'stale')
    return 'Outra pessoa alterou este boleto. Feche e abra de novo.';
  if (codigo === 'CAP-409' && detalhe === 'already_paid') return 'Este boleto já está pago.';
  if (codigo === 'CAP-409' && detalhe) return `Este arquivo já foi enviado: ${detalhe}.`;
  if (codigo === 'CAP-409') return 'Este arquivo já foi enviado.';
  if (codigo === 'CAP-403') return 'Seu papel não pode fazer isso. Peça ao dono.';
  if (codigo === 'CAP-422' && detalhe === 'company') return 'Escolha a empresa.';
  if (codigo === 'CAP-422' && detalhe === 'not_a_payment')
    return 'Agendamento ou comprovante sem data e valor não dá baixa.';
  if (codigo === 'CAP-422' && detalhe === 'file_path') return 'O PDF não subiu. Tente de novo.';
  if (codigo === 'CAP-422') return 'Algum campo está fora do formato. Confira valor e datas.';
  return `Não deu para salvar (${codigo}). Tente de novo.`;
}
