/**
 * Abre um .zip no navegador e devolve os PDFs, fotos e prints de dentro, cada um como um arquivo (decisão 0058,
 * pedido do dono: "deixa entrar arquivo zipado"). O que não é boleto nem comprovante (planilha, pasta do Mac) fica
 * de fora. Nada sai do aparelho para abrir.
 */

import { unzip } from 'fflate';
import { tipoDoArquivo } from '../data/queries/contas';

/** Teto para não travar o celular: 50 arquivos ou 40 MB descompactados. */
export const MAXIMO_DE_ARQUIVOS = 50;
const MAXIMO_DE_BYTES = 40 * 1024 * 1024;

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
};

export function eZip(arquivo: { name: string; type: string }): boolean {
  return /zip/i.test(arquivo.type) || /\.zip$/i.test(arquivo.name);
}

/** Os nomes que entram, em ordem, sem pasta do Mac nem arquivo oculto. Puro, para teste. */
export function nomesQueEntram(nomes: string[]): string[] {
  return nomes
    .filter((n) => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n))
    .filter((n) => tipoDoArquivo({ name: n, type: '' }) !== null)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    .slice(0, MAXIMO_DE_ARQUIVOS);
}

export async function abrirZip(zip: File): Promise<File[]> {
  const bytes = new Uint8Array(await zip.arrayBuffer());
  let total = 0;
  const conteudo = await new Promise<Record<string, Uint8Array>>((resolver, falhar) =>
    unzip(
      bytes,
      {
        filter: (f) => {
          if (nomesQueEntram([f.name]).length === 0) return false;
          total += f.originalSize;
          return total <= MAXIMO_DE_BYTES;
        },
      },
      (erro, dados) => (erro ? falhar(erro) : resolver(dados)),
    ),
  );
  return nomesQueEntram(Object.keys(conteudo)).map((nome) => {
    const dados = conteudo[nome] ?? new Uint8Array();
    const curto = nome.split('/').pop() ?? nome;
    const extensao = tipoDoArquivo({ name: curto, type: '' })?.extensao ?? 'pdf';
    return new File([dados.slice()], curto, { type: MIME[extensao] });
  });
}
