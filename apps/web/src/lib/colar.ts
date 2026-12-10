/**
 * Colar arquivo (pedido do dono em 10/12/2026: "função de copiar e colar no enviar comprovante e enviar boleto"):
 * Ctrl+V de print, foto ou PDF copiado entra como se tivesse sido escolhido. Texto colado num campo segue normal.
 */

import { useEffect, useRef } from 'react';

const EXTENSAO: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

/** O print colado chega como "image.png": ganha um nome com a hora, para dois prints não parecerem o mesmo. */
export function nomeDoColado(arquivo: File, n: number, agora: Date = new Date()): File {
  if (arquivo.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(arquivo.name)) return arquivo;
  const ext = EXTENSAO[arquivo.type] ?? 'png';
  const hora = agora.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  return new File([arquivo], `colado-${hora}-${n + 1}.${ext}`, {
    type: arquivo.type,
    lastModified: agora.getTime(),
  });
}

/** Os arquivos de um colar (ou de um arrastar), já com nome. */
export function arquivosColados(dados: DataTransfer | null, agora: Date = new Date()): File[] {
  if (!dados) return [];
  const doItens = Array.from(dados.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.getAsFile())
    .filter((f): f is File => f !== null);
  const arquivos = doItens.length > 0 ? doItens : Array.from(dados.files ?? []);
  return arquivos.map((f, n) => nomeDoColado(f, n, agora));
}

/** Ouve o Ctrl+V na página enquanto `ativo`; só age quando há arquivo no que foi colado. */
export function useColarArquivos(aoColar: (arquivos: File[]) => void, ativo = true): void {
  const ref = useRef(aoColar);
  ref.current = aoColar;
  useEffect(() => {
    if (!ativo) return;
    const ouvir = (e: ClipboardEvent) => {
      const arquivos = arquivosColados(e.clipboardData);
      if (arquivos.length === 0) return;
      e.preventDefault();
      ref.current(arquivos);
    };
    document.addEventListener('paste', ouvir);
    return () => document.removeEventListener('paste', ouvir);
  }, [ativo]);
}

/**
 * Botão "Colar": lê a área de transferência pelo navegador (Chrome e Edge pedem licença na primeira vez). Devolve os
 * arquivos, ou um texto de erro para a tela.
 */
export async function lerAreaDeTransferencia(): Promise<File[] | string> {
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (!clip || typeof clip.read !== 'function')
    return 'Este navegador não deixa colar pelo botão. Use Ctrl+V.';
  try {
    const itens = await clip.read();
    const arquivos: File[] = [];
    for (const item of itens) {
      const tipo = item.types.find((t) => t in EXTENSAO);
      if (!tipo) continue;
      const blob = await item.getType(tipo);
      arquivos.push(nomeDoColado(new File([blob], '', { type: tipo }), arquivos.length));
    }
    return arquivos.length > 0 ? arquivos : 'Não há print, foto ou PDF copiado. Copie e tente de novo.';
  } catch {
    return 'O navegador não deixou colar. Use Ctrl+V nesta tela.';
  }
}
