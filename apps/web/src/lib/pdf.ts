/**
 * Texto de um PDF, lido no navegador (CSP Contas a Pagar, decisão 0056): sem servidor e sem IA. O pdf.js só carrega
 * quando alguém escolhe um arquivo, para não pesar nas outras telas. PDF escaneado (só imagem) volta sem texto: a
 * pessoa digita.
 */

/** Junta os pedaços de texto de cada página, uma linha por quebra do PDF. */
export function juntarTexto(itens: ReadonlyArray<{ str?: string; hasEOL?: boolean }>): string {
  let texto = '';
  for (const item of itens) {
    if (typeof item.str !== 'string') continue;
    texto += item.str;
    texto += item.hasEOL ? '\n' : ' ';
  }
  return texto.replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ');
}

export async function textoDoPdf(arquivo: Blob, paginas = 3): Promise<string> {
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
  const partes: string[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, paginas); n += 1) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    partes.push(juntarTexto(conteudo.items as Array<{ str?: string; hasEOL?: boolean }>));
  }
  await doc.loadingTask.destroy();
  return partes.join('\n');
}
