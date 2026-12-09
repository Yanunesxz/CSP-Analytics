/**
 * O texto de um boleto ou comprovante, de qualquer jeito que ele chegue (CSP Contas a Pagar, decisão 0056): PDF com
 * texto direto; PDF escaneado e foto ou print pela leitura de imagem no navegador (OCR, sem IA e sem chave).
 * `porImagem` diz que veio do OCR: a tela avisa para conferir com mais cuidado.
 */

import { tipoDoArquivo } from '../data/queries/contas';
import { textoDaImagem } from './ocr';
import { imagemDaPrimeiraPagina, textoDoPdf } from './pdf';

export interface TextoLido {
  texto: string;
  porImagem: boolean;
}

export async function textoDoArquivo(arquivo: File): Promise<TextoLido> {
  const tipo = tipoDoArquivo(arquivo);
  if (!tipo) throw new Error('tipo');
  if (tipo.foto) return { texto: await textoDaImagem(arquivo), porImagem: true };
  const texto = await textoDoPdf(arquivo);
  if (texto.trim().length >= 20) return { texto, porImagem: false };
  return { texto: await textoDaImagem(await imagemDaPrimeiraPagina(arquivo)), porImagem: true };
}

interface DetectorDeCodigo {
  detect(imagem: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}
type ClasseDoDetector = new (opcoes: { formats: string[] }) => DetectorDeCodigo;

/**
 * Área de Pix: o copia e cola do QR da foto, pelo leitor de QR do próprio navegador (Chrome no Android e no
 * computador). Sem o leitor, ou sem QR de Pix, `null`: a IA ou a pessoa completa.
 */
export async function pixDoQr(arquivo: File): Promise<string | null> {
  const Detector = (globalThis as { BarcodeDetector?: ClasseDoDetector }).BarcodeDetector;
  if (!Detector || typeof createImageBitmap !== 'function') return null;
  try {
    const imagem = await createImageBitmap(arquivo);
    const achados = await new Detector({ formats: ['qr_code'] }).detect(imagem);
    imagem.close();
    const pix = achados.find((a) => /^000201/.test(a.rawValue) && /br\.gov\.bcb\.pix/i.test(a.rawValue));
    return pix ? pix.rawValue.slice(0, 512) : null;
  } catch {
    return null;
  }
}
