/**
 * O que a tela do Contas a Pagar grava (decisão 0056): sobe o PDF original para o bucket privado e chama a função do
 * banco, que confere o papel de novo. Na demonstração nada é gravado.
 */

import { BUCKET_DAS_CONTAS, caminhoDoArquivo, mensagemDoErro } from '../../data/queries/contas';
import { codigoDoErro, supabase } from '../../lib/supabase';

export type Gravacao<T> = { ok: true; dados: T } | { ok: false; mensagem: string };

const SEM_BANCO: Gravacao<never> = {
  ok: false,
  mensagem: 'Modo demonstração: nada é gravado. A leitura do PDF funciona para você ver como fica.',
};

export async function chamar<T>(funcao: string, argumentos: Record<string, unknown>): Promise<Gravacao<T>> {
  const cliente = supabase();
  if (!cliente) return SEM_BANCO;
  const { data, error } = await cliente.rpc(funcao, argumentos);
  if (error) {
    const detalhe = (error as { details?: string | null }).details ?? null;
    return { ok: false, mensagem: mensagemDoErro(codigoDoErro(error), detalhe) };
  }
  return { ok: true, dados: data as T };
}

/** Sobe o PDF e devolve o caminho. O mesmo caminho nunca é reescrito (o original fica). */
export async function subirPdf(
  pasta: 'boletos' | 'comprovantes',
  arquivo: File,
  agora: Date = new Date(),
): Promise<Gravacao<string>> {
  const cliente = supabase();
  if (!cliente) return SEM_BANCO;
  const caminho = caminhoDoArquivo(pasta, agora, crypto.randomUUID());
  const { error } = await cliente.storage
    .from(BUCKET_DAS_CONTAS)
    .upload(caminho, arquivo, { contentType: 'application/pdf', upsert: false });
  if (error) return { ok: false, mensagem: 'O PDF não subiu. Confira a internet e tente de novo.' };
  return { ok: true, dados: caminho };
}

/** Abre o PDF original numa aba nova, por um link que vale 2 minutos. */
export async function abrirPdf(caminho: string): Promise<string | null> {
  const cliente = supabase();
  if (!cliente) return 'Modo demonstração: os PDFs de exemplo não existem.';
  // A aba abre antes da espera, para o navegador não bloquear a janela; sem acesso de volta a esta.
  const aba = window.open('', '_blank');
  if (aba) aba.opener = null;
  const { data, error } = await cliente.storage.from(BUCKET_DAS_CONTAS).createSignedUrl(caminho, 120);
  if (error || !data) {
    aba?.close();
    return 'Não deu para abrir o PDF. Tente de novo.';
  }
  if (aba) aba.location.href = data.signedUrl;
  else window.location.assign(data.signedUrl);
  return null;
}
