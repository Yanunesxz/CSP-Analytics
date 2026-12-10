/**
 * O que a tela do Contas a Pagar grava (decisão 0056): sobe o arquivo original (PDF, foto ou print) para o bucket privado e chama a função do
 * banco, que confere o papel de novo. Na demonstração nada é gravado.
 */

import type { CategoriaDeConta, EmpresaDeConta } from '@csp-mkt/shared';
import {
  BUCKET_DAS_CONTAS,
  caminhoDoArquivo,
  listaDaApi,
  mensagemDoErro,
  repetidoDoErro,
  tipoDoArquivo,
  type ListaDeContas,
  type NomeConhecido,
  type RespostaDaLista,
  type Sugestao,
} from '../../data/queries/contas';
import { codigoDoErro, supabase } from '../../lib/supabase';

export type Gravacao<T> =
  { ok: true; dados: T } | { ok: false; mensagem: string; repetido?: { de: string; duvida: boolean } | null };

const SEM_BANCO: Gravacao<never> = {
  ok: false,
  mensagem:
    'Modo demonstração: nada é gravado. A leitura do PDF e da linha digitável funciona para você ver como fica.',
};

export async function chamar<T>(funcao: string, argumentos: Record<string, unknown>): Promise<Gravacao<T>> {
  const cliente = supabase();
  if (!cliente) return SEM_BANCO;
  const { data, error } = await cliente.rpc(funcao, argumentos);
  if (error) {
    const detalhe = (error as { details?: string | null }).details ?? null;
    const codigo = codigoDoErro(error);
    return {
      ok: false,
      mensagem: mensagemDoErro(codigo, detalhe),
      repetido: repetidoDoErro(codigo, detalhe),
    };
  }
  return { ok: true, dados: data as T };
}

/** Sobe o arquivo e devolve o caminho. O mesmo caminho nunca é reescrito (o original fica). */
/**
 * Foto grande de boleto sobe reduzida (lado maior 2400 px, JPEG): a foto do celular tem 3 a 8 MB e subir era a parte
 * lenta (pedido do dono em 09/12). Continua legível para conferir. Se não der para reduzir (HEIC fora do Safari),
 * sobe a original.
 */
async function fotoMenor(arquivo: File): Promise<File> {
  if (arquivo.size < 1_500_000 || typeof createImageBitmap !== 'function') return arquivo;
  try {
    const bitmap = await createImageBitmap(arquivo);
    const escala = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    if (!jpeg || jpeg.size >= arquivo.size) return arquivo;
    return new File([jpeg], arquivo.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return arquivo;
  }
}

export async function subirArquivo(
  pasta: 'boletos' | 'comprovantes',
  original: File,
  agora: Date = new Date(),
): Promise<Gravacao<string>> {
  const cliente = supabase();
  if (!cliente) return SEM_BANCO;
  const arquivo = pasta === 'boletos' && tipoDoArquivo(original)?.foto ? await fotoMenor(original) : original;
  const tipo = tipoDoArquivo(arquivo);
  if (!tipo) return { ok: false, mensagem: 'Envie o PDF, a foto ou o print (JPG, PNG, WEBP ou HEIC).' };
  const caminho = caminhoDoArquivo(pasta, agora, crypto.randomUUID(), tipo.extensao);
  const { error } = await cliente.storage
    .from(BUCKET_DAS_CONTAS)
    .upload(caminho, arquivo, { contentType: arquivo.type || undefined, upsert: false });
  if (error) return { ok: false, mensagem: 'O arquivo não subiu. Confira a internet e tente de novo.' };
  return { ok: true, dados: caminho };
}

/** Abre o arquivo original numa aba nova, por um link que vale 2 minutos. */
export async function abrirArquivo(caminho: string): Promise<string | null> {
  const cliente = supabase();
  if (!cliente) return 'Modo demonstração: os arquivos de exemplo não existem.';
  // A aba abre antes da espera, para o navegador não bloquear a janela; sem acesso de volta a esta.
  const aba = window.open('', '_blank');
  if (aba) aba.opener = null;
  const { data, error } = await cliente.storage.from(BUCKET_DAS_CONTAS).createSignedUrl(caminho, 120);
  if (error || !data) {
    aba?.close();
    return 'Não deu para abrir o arquivo. Tente de novo.';
  }
  if (aba) aba.location.href = data.signedUrl;
  else window.location.assign(data.signedUrl);
  return null;
}

let nomesGuardados: Promise<NomeConhecido[]> | null = null;

/**
 * Os beneficiários já gravados (api.ap_payees), lidos uma vez por tela aberta. `deNovo` relê depois de gravar um
 * boleto novo. Sem banco ou com erro, lista vazia (fica o nome lido).
 */
export function nomesConhecidos(deNovo = false): Promise<NomeConhecido[]> {
  if (nomesGuardados && !deNovo) return nomesGuardados;
  const cliente = supabase();
  if (!cliente) return Promise.resolve([]);
  nomesGuardados = Promise.resolve(cliente.rpc('ap_payees')).then(({ data, error }) => {
    if (error || !Array.isArray(data)) {
      nomesGuardados = null;
      return [];
    }
    return (data as { name: string; doc: string | null; uses: number }[]).map((x) => ({
      nome: x.name,
      documento: x.doc,
      usos: x.uses,
    }));
  });
  return nomesGuardados;
}

/** O que o banco já sabe deste boleto: a categoria do beneficiário e a empresa pelo CNPJ do pagador. */
export async function sugerir(p: {
  beneficiary: string | null;
  beneficiary_doc: string | null;
  payer_doc: string | null;
}): Promise<Sugestao | null> {
  const cliente = supabase();
  if (!cliente) return null;
  const { data, error } = await cliente.rpc('ap_suggest', { p });
  if (error || !data) return null;
  const d = data as { category: CategoriaDeConta | null; company: EmpresaDeConta | null };
  return { categoria: d.category ?? null, empresa: d.company ?? null };
}

export interface Parecido {
  codigo: string;
  beneficiario: string | null;
  valor: number | null;
  vencimento: string | null;
  pago: boolean;
}

export interface Repetido {
  /** Boleto com a mesma linha ou o mesmo código de barras: não entra de novo. */
  igual: string | null;
  /** Mesmo beneficiário, valor e vencimento, com outra linha: a pessoa confere. */
  parecidos: Parecido[];
}

/** Pergunta ao banco se o boleto já foi enviado, antes de subir o arquivo. Sem banco ou com erro, nulo (o banco ainda barra a linha igual). */
export async function procurarRepetido(p: {
  barcode: string | null;
  digitable_line: string | null;
  beneficiary: string | null;
  beneficiary_doc: string | null;
  amount_cents: number | null;
  due_on: string | null;
}): Promise<Repetido | null> {
  const cliente = supabase();
  if (!cliente) return null;
  const { data, error } = await cliente.rpc('ap_check_duplicate', { p });
  if (error || !data) return null;
  const d = data as {
    same: string | null;
    similar: Array<{
      code: string;
      beneficiary: string | null;
      amount_cents: number | null;
      due_on: string | null;
      payment_status: string;
    }>;
  };
  return {
    igual: d.same,
    parecidos: d.similar.map((x) => ({
      codigo: x.code,
      beneficiario: x.beneficiary,
      valor: x.amount_cents,
      vencimento: x.due_on,
      pago: x.payment_status === 'paid',
    })),
  };
}

/** Baixa o arquivo guardado (para reler, decisão 0065). Nulo se não der. */
export async function baixarArquivo(caminho: string, nome: string | null): Promise<File | null> {
  const cliente = supabase();
  if (!cliente) return null;
  const { data, error } = await cliente.storage.from(BUCKET_DAS_CONTAS).download(caminho);
  if (error || !data) return null;
  const extensao = caminho.split('.').pop() ?? '';
  const tipo =
    data.type ||
    ({
      pdf: 'application/pdf',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      heic: 'image/heic',
    }[extensao.toLowerCase()] ??
      '');
  return new File([data], nome || caminho.split('/').pop() || 'arquivo', { type: tipo });
}

/** O arquivo de um boleto pelo código (a conferência do comprovante mostra o boleto ao lado). */
export async function arquivoDoBoleto(
  codigo: string,
): Promise<{ arquivo: string | null; nomeDoArquivo: string | null } | null> {
  const r = await chamar<RespostaDaLista>('ap_list', { p_filters: { search: codigo } });
  if (!r.ok) return null;
  const b = listaDaApi(r.dados).boletos.find((x) => x.codigo === codigo);
  return b ? { arquivo: b.arquivo, nomeDoArquivo: b.nomeDoArquivo } : null;
}

/** A lista inteira de uma aba, sem os filtros da tela (Reler todos, Ligar todos). */
export async function listarContas(tab: 'pending' | 'all'): Promise<Gravacao<ListaDeContas>> {
  const r = await chamar<RespostaDaLista>('ap_list', { p_filters: { tab } });
  return r.ok ? { ok: true, dados: listaDaApi(r.dados) } : r;
}
