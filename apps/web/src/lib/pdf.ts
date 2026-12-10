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

/** A primeira página do PDF como imagem PNG, para ler por OCR o PDF escaneado (sem texto). */
export async function imagemDaPrimeiraPagina(arquivo: Blob, escala = 2): Promise<Blob> {
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  try {
    const doc = await tarefa.promise;
    const pagina = await doc.getPage(1);
    const vista = pagina.getViewport({ scale: escala });
    const tela = document.createElement('canvas');
    tela.width = Math.ceil(vista.width);
    tela.height = Math.ceil(vista.height);
    await pagina.render({ canvas: tela, viewport: vista }).promise;
    return await new Promise<Blob>((ok, erro) =>
      tela.toBlob((b) => (b ? ok(b) : erro(new Error('canvas'))), 'image/png'),
    );
  } finally {
    await tarefa.destroy();
  }
}

/** Quantas páginas o PDF tem (nota de facção com uma nota por página, decisão 0084). Não abre: 1. */
export async function paginasDoPdf(arquivo: Blob): Promise<number> {
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  try {
    return (await tarefa.promise).numPages;
  } catch {
    return 1;
  } finally {
    await tarefa.destroy();
  }
}
