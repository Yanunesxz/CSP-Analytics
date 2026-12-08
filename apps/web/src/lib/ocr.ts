/**
 * Texto de uma foto ou de um print, lido no navegador (CSP Contas a Pagar, decisão 0056): tesseract.js, grátis, sem
 * servidor, sem IA e sem chave. Os arquivos (worker, núcleo e português) vêm do próprio site, de /ocr/ (copiados por
 * scripts/copiar-ocr.mjs), e só baixam quando alguém envia a primeira foto. Foto ruim (papel amassado, torta, escura)
 * volta com pouco texto: a tela pede para digitar, e o comprovante fica "A conferir".
 */

import type { Worker } from 'tesseract.js';

let leitor: Promise<Worker> | null = null;

function abrirLeitor(): Promise<Worker> {
  leitor ??= import('tesseract.js')
    .then(({ createWorker, OEM }) =>
      createWorker('por', OEM.LSTM_ONLY, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr/',
        langPath: '/ocr/',
        gzip: true,
        workerBlobURL: false,
      }),
    )
    .catch((erro: unknown) => {
      leitor = null;
      throw erro;
    });
  return leitor;
}

/** O texto da imagem, linha por linha. Erro (HEIC fora do Safari, imagem quebrada) sobe para a tela tratar. */
export async function textoDaImagem(imagem: Blob): Promise<string> {
  const worker = await abrirLeitor();
  const { data } = await worker.recognize(imagem);
  return data.text;
}
