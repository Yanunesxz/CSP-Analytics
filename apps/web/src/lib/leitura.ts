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
