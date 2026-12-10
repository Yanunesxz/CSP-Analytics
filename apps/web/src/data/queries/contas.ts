/**
 * CSP Contas a Pagar (decisão 0056): o formato que a tela usa, a partir de `api.ap_list` e `api.ap_summary`. Só troca
 * nomes: toda conta (total do mês, vínculo, atraso) é feita no banco (decisão 0034).
 */

import {
  categoriaDoSegmento,
  categoriaPorPalavra,
  rotulo,
  type BoletoDaIa,
  type BoletoDoPdf,
  type CategoriaDeConta,
  type EmpresaDeConta,
  type SituacaoDoPagamento,
  type SituacaoDoVinculo,
  type SituacaoNoSistema,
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
  /** Pix lançado à mão pode não ter foto (decisão 0066). */
  arquivo: string | null;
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
  /** O que falta ou está em dúvida (calculado no banco, mkt.ap_bill_issues); vazio = completo. */
  pendencias: Pendencia[];
  /** Quando alguém marcou "Pagamento agendado" (o boleto segue em aberto até o comprovante). */
  agendadoEm: string | null;
  /** Área de Pix (09/12): sem linha nem código de barras é Pix; a pessoa pode trocar à mão. */
  forma: FormaDePagamento;
  /** Chave Pix ou código copia e cola. */
  codigoPix: string | null;
  /** Desconto em centavos (decisão 0067): o valor do documento fica; a pagar = valor - desconto. */
  desconto: number;
  /** Motivo do desconto, opcional (decisão 0069). */
  obsDoDesconto: string | null;
}

/** O que pagar de fato: o valor menos o desconto; nulo sem valor. */
export function valorAPagar(b: Pick<Boleto, 'valor' | 'desconto'>): number | null {
  return b.valor === null ? null : b.valor - b.desconto;
}

export type FormaDePagamento = 'boleto' | 'pix';

export type Pendencia = 'beneficiary' | 'amount' | 'due_on' | 'line' | 'similar';

export const ROTULO_DA_PENDENCIA: Record<Pendencia, string> = {
  beneficiary: 'Sem beneficiário',
  amount: 'Sem valor',
  due_on: 'Sem vencimento',
  line: 'Sem linha digitável',
  similar: 'Parece repetido',
};

/** Rótulos das pendências na ordem do banco; códigos desconhecidos ficam de fora. */
export function rotulosDasPendencias(p: readonly string[]): string[] {
  return p.filter((x): x is Pendencia => x in ROTULO_DA_PENDENCIA).map((x) => ROTULO_DA_PENDENCIA[x]);
}

export interface Candidato {
  id: string;
  codigo: string;
  empresa: EmpresaDeConta;
  beneficiario: string | null;
  vencimento: string | null;
  valor: number | null;
  /** Nota do banco (mkt.ap_open_candidates): 3 = mesma linha digitável, 2 = valor e nome, 1 = só valor ou parecido. */
  nota: number;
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
    comPendencia: number;
    agendados: number;
    /** Em aberto, por forma. */
    pix: number;
    boletos: number;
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
  /** Pix lançado à mão pode não ter foto (decisão 0066). */
  file_path: string | null;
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
  issues?: Pendencia[];
  scheduled_at?: string | null;
  payment_method?: FormaDePagamento;
  pix_code?: string | null;
  discount_cents?: number;
  discount_note?: string | null;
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
    score?: number;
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
    issues?: number;
    scheduled?: number;
    pix?: number;
    boleto?: number;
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
      pendencias: b.issues ?? [],
      agendadoEm: b.scheduled_at ?? null,
      forma: b.payment_method ?? (b.digitable_line ? 'boleto' : 'pix'),
      codigoPix: b.pix_code ?? null,
      desconto: b.discount_cents ?? 0,
      obsDoDesconto: b.discount_note ?? null,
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
        nota: x.score ?? 0,
      })),
    })),
    contagens: {
      pendentes: r.counts.pending,
      vencidos: r.counts.overdue,
      semComprovante: r.counts.informed_no_receipt,
      aLancar: r.counts.to_post,
      aConferir: r.counts.receipts_to_review,
      comPendencia: r.counts.issues ?? 0,
      agendados: r.counts.scheduled ?? 0,
      pix: r.counts.pix ?? 0,
      boletos: r.counts.boleto ?? 0,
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
  /** Pago no mês em boleto e em Pix (área de Pix). */
  porForma: Array<{ forma: FormaDePagamento; pago: number; boletos: number }>;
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
  by_method?: Array<{ method: FormaDePagamento; paid_cents: number; paid_bills: number }>;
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
    porForma: (r.by_method ?? []).map((f) => ({
      forma: f.method,
      pago: f.paid_cents,
      boletos: f.paid_bills,
    })),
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
/** Extensões que o bucket aceita (migração 20261208180000): o PDF e a foto ou o print. */
export type Extensao = 'pdf' | 'jpg' | 'png' | 'webp' | 'heic';

const POR_TIPO: Record<string, Extensao> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
};
const POR_NOME: Record<string, Extensao> = {
  pdf: 'pdf',
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
  heif: 'heic',
};

/** O `accept` do campo de um arquivo só: o PDF, a foto do celular e o print. */
export const ARQUIVO_ACEITO =
  'application/pdf,.pdf,image/jpeg,image/png,image/webp,image/heic,.jpg,.jpeg,.png,.webp,.heic';

/** O `accept` de onde entra lote: o mesmo, mais o .zip com vários deles. */
export const ARQUIVOS_ACEITOS = `${ARQUIVO_ACEITO},application/zip,.zip`;

/**
 * PDF ou foto, pelo tipo do arquivo e, quando o navegador não diz (HEIC no Windows), pela extensão do nome. Outro
 * tipo: `null`, e a tela pede o PDF, a foto ou o print.
 */
export function tipoDoArquivo(arquivo: {
  name: string;
  type: string;
}): { extensao: Extensao; foto: boolean } | null {
  const extensao =
    POR_TIPO[arquivo.type.toLowerCase()] ??
    POR_NOME[arquivo.name.split('.').pop()?.toLowerCase() ?? ''] ??
    null;
  return extensao ? { extensao, foto: extensao !== 'pdf' } : null;
}

export function caminhoDoArquivo(
  pasta: 'boletos' | 'comprovantes',
  agora: Date,
  id: string,
  extensao: Extensao = 'pdf',
): string {
  const [ano, mes] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(agora)
    .split('-');
  return `${pasta}/${ano}/${mes}/${id.toLowerCase()}.${extensao}`;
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

/**
 * Desconto digitado em reais ("50,00") ou em porcentagem ("5%", "2,5 %") sobre o valor da conta (pedido do dono:
 * "desconto tem que fazer cálculo por % também"). Devolve centavos, arredondados ao centavo; `null` quando não dá
 * para entender, quando a % passa de 100 ou quando é % e a conta ainda não tem valor.
 */
export function descontoDigitado(texto: string, valor: number | null): number | null {
  if (!texto.includes('%')) return centavosDigitados(texto);
  const base = centavosDigitados(texto.replace('%', ''));
  if (base === null || base > 10000 || valor === null) return null;
  return Math.round((valor * base) / 10000);
}

/** Centavos no campo de digitar: "1.234,56". */
export function valorNoCampo(cents: number | null): string {
  if (cents === null) return '';
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    cents / 100,
  );
}

/**
 * Comprovantes na ordem do código (pedido do dono em 10/12/2026: "deixe no padrão ordem de sku"): COMP-0002 antes de
 * COMP-0010, pelo número.
 */
export function emOrdemDeCodigo<T extends { codigo: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
}

/**
 * O comprovante recusado por repetido (decisão 0077): de qual ele parece e se é só dúvida (mesmo código, outra data
 * ou valor). `null` quando o erro é outro. Nos dois casos a tela oferece "Enviar mesmo assim".
 */
export function repetidoDoErro(
  codigo: string,
  detalhe?: string | null,
): { de: string; duvida: boolean } | null {
  if (codigo !== 'CAP-409' || !detalhe) return null;
  const m = /^(doubt:)?([A-Z]+-\d+)$/.exec(detalhe);
  return m ? { de: m[2] as string, duvida: Boolean(m[1]) } : null;
}

/** O texto de cada erro das funções `api.ap_*`, na língua da operação. */
export function mensagemDoErro(codigo: string, detalhe?: string | null): string {
  if (codigo === 'CAP-409' && detalhe === 'stale')
    return 'Outra pessoa alterou este boleto. Feche e abra de novo.';
  if (codigo === 'CAP-409' && detalhe === 'already_paid') return 'Este boleto já está pago.';
  if (codigo === 'CAP-409' && detalhe === 'exists')
    return 'Não dá para restaurar: um igual (mesmo arquivo, Pix ou código) já está nas listas.';
  if (codigo === 'CAP-409' && detalhe === 'cannot_delete')
    return 'Boleto pago ou com comprovante não se exclui: ele já é histórico do caixa.';
  if (codigo === 'CAP-409' && detalhe?.startsWith('doubt:'))
    return `Parece o ${detalhe.slice(6)}: mesmo código de pagamento, mas com outra data ou outro valor. Confira e, se for outro pagamento, envie mesmo assim.`;
  if (codigo === 'CAP-409' && detalhe) return `Este arquivo já foi enviado: ${detalhe}.`;
  if (codigo === 'CAP-409') return 'Este arquivo já foi enviado.';
  if (codigo === 'CAP-403') return 'Seu papel não pode fazer isso. Peça ao dono.';
  if (codigo === 'CAP-422' && detalhe === 'company') return 'Escolha a empresa.';
  if (codigo === 'CAP-422' && detalhe === 'not_a_payment')
    return 'Nem o comprovante nem o boleto têm valor. Complete o valor do boleto em Editar e ligue de novo.';
  if (codigo === 'CAP-422' && detalhe === 'file_path') return 'O PDF não subiu. Tente de novo.';
  if (codigo === 'CAP-422') return 'Algum campo está fora do formato. Confira valor e datas.';
  return `Não deu para salvar (${codigo}). Tente de novo.`;
}

/** O que o banco já sabe do beneficiário e do pagador (api.ap_suggest). */
export interface Sugestao {
  categoria: CategoriaDeConta | null;
  empresa: EmpresaDeConta | null;
}

/** Os campos do boleto que a tela preenche sozinha, para a pessoa só conferir. */
export interface BoletoPreenchido {
  empresa: EmpresaDeConta | null;
  categoria: CategoriaDeConta | null;
  beneficiario: string | null;
  documento: string | null;
  vencimento: string | null;
  competencia: string | null;
  valorCentavos: number | null;
  linha: string | null;
  codigoDeBarras: string | null;
  descricao: string | null;
}

/**
 * Junta a leitura do boleto e o que o banco sabe. Categoria: a que o dono já deu a esse beneficiário, senão o
 * segmento da conta de consumo, senão a da IA (decisão 0057), senão a palavra do nome (luz, água, imposto...),
 * senão nenhuma ("A definir"). Competência: o mês do vencimento. Descrição: a da IA, senão categoria e beneficiário. Nada que não veio do boleto é inventado.
 */
export function preencherBoleto(
  lido: BoletoDoPdf,
  sugestao: Sugestao | null,
  ia: Pick<BoletoDaIa, 'categoria' | 'descricao'> | null = null,
): BoletoPreenchido {
  const categoria =
    sugestao?.categoria ??
    categoriaDoSegmento(lido.linha?.segmento ?? null) ??
    ia?.categoria ??
    categoriaPorPalavra(lido.beneficiario) ??
    null;
  const vencimento = lido.vencimento;
  const descricaoDaIa = ia?.descricao?.replace(/\s+/g, ' ').trim().slice(0, 120) || null;
  const descricao =
    descricaoDaIa ??
    ([categoria ? rotulo('apCategory', categoria) : null, lido.beneficiario].filter(Boolean).join(' · ') ||
      null);
  return {
    empresa: sugestao?.empresa ?? lido.empresaDoPagador,
    categoria,
    beneficiario: lido.beneficiario,
    documento: lido.cnpjDoBeneficiario,
    vencimento,
    competencia: vencimento ? vencimento.slice(0, 7) : null,
    valorCentavos: lido.valorCentavos,
    linha: lido.linha?.linha ?? null,
    codigoDeBarras: lido.linha?.codigoDeBarras ?? null,
    descricao,
  };
}

/** Um beneficiário já gravado (api.ap_payees): a grafia mais usada, o CNPJ e quantos boletos tem. */
export interface NomeConhecido {
  nome: string;
  documento: string | null;
  usos: number;
}

/** A mesma chave de mkt.ap_name_key: sem acento, sem LTDA/ME/EPP/EIRELI/SA/CIA, só letras e números. */
export function chaveDoNome(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(ltda|me|epp|eireli|s\.?a|s\/a|cia)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * O nome do comprovante e o do boleto são do mesmo beneficiário? Igual, um contido no outro (o banco corta o nome
 * no comprovante) ou quase igual.
 */
export function nomesBatem(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = chaveDoNome(a);
  const y = chaveDoNome(b);
  if (x.length < 4 || y.length < 4) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  return Math.min(x.length, y.length) >= 6 && parecenca(x, y) >= 0.8;
}

/** Quão parecidas são duas chaves, de 0 a 1 (1 - distância de edição / tamanho da maior). */
function parecenca(a: string, b: string): number {
  if (a === b) return 1;
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = linha[0]!;
    linha[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const acima = linha[j]!;
      linha[j] = Math.min(acima + 1, linha[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = acima;
    }
  }
  return 1 - linha[b.length]! / Math.max(a.length, b.length);
}

/**
 * Troca o nome lido pelo nome que já existe (pedido do dono em 09/12/2026: o mesmo modelo de boleto vinha com
 * nomes diferentes). Primeiro pelo CNPJ; sem ele, pelo nome igual, cortado ("Fransci" → "Francisco...") ou quase
 * igual. Com dois nomes empatados, ou nada parecido, fica o que foi lido.
 */
export function nomeConhecido(
  lido: string | null,
  documento: string | null,
  conhecidos: readonly NomeConhecido[],
): NomeConhecido | null {
  const doc = documento?.replace(/\D/g, '') || null;
  if (doc) {
    const pelo = conhecidos.find((c) => c.documento === doc);
    if (pelo) return pelo;
  }
  const chave = chaveDoNome(lido);
  if (chave.length < 4) return null;
  let melhor: NomeConhecido | null = null;
  let nota = 0;
  let empate = false;
  for (const c of conhecidos) {
    // Outro CNPJ é outro beneficiário, mesmo com o nome parecido.
    if (doc && c.documento && c.documento !== doc) continue;
    const k = chaveDoNome(c.nome);
    if (!k) continue;
    let n = 0;
    if (k === chave) n = 1;
    else if (Math.min(k.length, chave.length) >= 5 && (k.startsWith(chave) || chave.startsWith(k))) n = 0.95;
    else if (Math.min(k.length, chave.length) >= 6) {
      const p = parecenca(k, chave);
      if (p >= 0.8) n = p * 0.9;
    }
    if (n === 0) continue;
    if (n > nota) {
      melhor = c;
      nota = n;
      empate = false;
    } else if (n === nota && melhor && chaveDoNome(melhor.nome) !== k) empate = true;
  }
  return empate ? null : melhor;
}

export type MotivoDaEscolha = 'código' | 'valor e nome';

function diasEntre(a: string | null, b: string | null): number {
  if (!a || !b) return Number.MAX_SAFE_INTEGER;
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/** O de vencimento mais perto do pagamento, se for um só; senão nulo (empate fica para a pessoa). */
function maisPerto(boletos: Boleto[], pagoEm: string | null): Boleto | null {
  if (boletos.length === 1) return boletos[0] ?? null;
  const ordem = [...boletos].sort(
    (a, b) => diasEntre(a.vencimento, pagoEm) - diasEntre(b.vencimento, pagoEm),
  );
  const [primeiro, segundo] = ordem;
  if (!primeiro || !segundo) return primeiro ?? null;
  return diasEntre(primeiro.vencimento, pagoEm) < diasEntre(segundo.vencimento, pagoEm) ? primeiro : null;
}

/**
 * "Ligar todos" (decisões 0065 e 0071, pedido do dono: "primeiro o código de pagamento, depois valor, depois nome, tem
 * que conferir o máximo que dá" e "não pode ligar só pelo valor"): o boleto em aberto para este comprovante.
 * 1. O código de pagamento (a linha digitável) igual: o banco marca esse candidato com nota 3.
 * 2. Valor (cheio ou já descontado) e nome batendo juntos; mais de um, o de vencimento mais perto do pagamento.
 * Só o valor ou só o nome não liga: fica para a pessoa escolher. Empate também.
 */
export function boletoParaOComprovante(
  c: Pick<Comprovante, 'recebedor' | 'valor' | 'pagoEm' | 'candidatos'>,
  abertos: readonly Boleto[],
): { boleto: Boleto; motivo: MotivoDaEscolha } | null {
  const emAberto = abertos.filter((b) => b.pagamento !== 'paid');
  const pelaLinha = c.candidatos.filter((x) => x.nota === 3);
  if (pelaLinha.length === 1) {
    const boleto = emAberto.find((b) => b.id === pelaLinha[0]?.id);
    if (boleto) return { boleto, motivo: 'código' };
  }
  if (pelaLinha.length > 1) return null;
  // Vale o valor cheio ou o já descontado (decisão 0067).
  const valorIgual = (b: Boleto) => c.valor !== null && (b.valor === c.valor || valorAPagar(b) === c.valor);
  const valorENome = emAberto.filter((b) => valorIgual(b) && nomesBatem(c.recebedor, b.beneficiario));
  const escolhido = maisPerto(valorENome, c.pagoEm);
  return escolhido ? { boleto: escolhido, motivo: 'valor e nome' } : null;
}
