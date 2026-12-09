/**
 * Leitura pela IA, a reserva da leitura grátis (CSP Contas a Pagar, decisão 0057). O navegador nunca vê a chave:
 * manda a imagem (reduzida) ou o texto para /api/ler-documento com o login da pessoa, e o servidor fala com a IA.
 * Qualquer falha (sem IA configurada, teto do dia, sem internet, modo demonstração) volta `null` e a tela segue
 * como sem IA: pede para conferir ou digitar.
 */

import type { BoletoDaIa, ComprovanteDaIa } from '@csp-mkt/shared';
import { supabase } from './supabase';

/** Lado maior da imagem enviada: lê bem a linha digitável e deixa o pedido pequeno. */
const LADO_MAXIMO = 1800;

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

/** A imagem em JPEG, com no máximo LADO_MAXIMO de lado. HEIC fora do Safari não abre: volta `null`. */
export async function imagemParaIa(imagem: Blob): Promise<{ tipo: 'image/jpeg'; dados: string } | null> {
  try {
    const bitmap = await createImageBitmap(imagem);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    return jpeg ? { tipo: 'image/jpeg', dados: await base64(jpeg) } : null;
  } catch {
    return null;
  }
}

type Leitura<T> = T extends 'boleto' ? BoletoDaIa : ComprovanteDaIa;

export async function lerComIa<T extends 'boleto' | 'comprovante'>(
  tipo: T,
  fonte: { imagem?: Blob | null; texto?: string | null; pdf?: Blob | null },
): Promise<Leitura<T> | null> {
  const cliente = supabase();
  if (!cliente) return null;
  const { data } = await cliente.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  const imagem = fonte.imagem ? await imagemParaIa(fonte.imagem) : null;
  const texto = fonte.texto?.trim().slice(0, 20_000) || null;
  // O PDF inteiro vai quando cabe no pedido (até ~2,5 MB): a IA lê o documento como ele é, de qualquer banco.
  const pdf = fonte.pdf && fonte.pdf.size <= 2_500_000 ? await base64(fonte.pdf) : null;
  if (!imagem && !texto && !pdf) return null;
  try {
    const r = await fetch('/api/ler-documento', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ tipo, imagem, texto, pdf }),
    });
    if (!r.ok) return null;
    const corpo = (await r.json()) as { tipo?: string; dados?: Leitura<T> };
    return corpo.tipo === tipo && corpo.dados ? corpo.dados : null;
  } catch {
    return null;
  }
}
