/**
 * POST /api/ler-documento — leitura de boleto ou comprovante pela IA (CSP Contas a Pagar, decisão 0057).
 *
 * É a reserva: a tela só chama quando a leitura grátis (texto do PDF, OCR no navegador) não achou valor, data ou
 * linha, ou não sabe a categoria. A chave da Anthropic (ANTHROPIC_API_KEY) fica só aqui, nas variáveis da Vercel,
 * nunca no navegador. Quem chama manda o próprio login (o token do Supabase); o banco confere o papel e o teto do
 * dia em api.ap_ai_ticket antes de gastar. Nada do documento vai para log, e a resposta só sugere: a tela confere a
 * linha digitável pelos dígitos e a pessoa revê antes de salvar.
 */

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  EsquemaDoBoleto,
  EsquemaDoComprovante,
  INSTRUCOES,
  lerPedido,
  modeloDaLeitura,
  type Pedido,
} from './_ia.js';

export const config = { maxDuration: 60 };

function resposta(status: number, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** Pergunta ao banco, com o login de quem chamou, se pode ler (papel e teto do dia) e com qual modelo. */
async function licenca(
  autorizacao: string,
  tipo: Pedido['tipo'],
): Promise<{ status: number; modelo?: unknown }> {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const chave = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !chave) return { status: 503 };
  const r = await fetch(`${url}/rest/v1/rpc/ap_ai_ticket`, {
    method: 'POST',
    headers: {
      apikey: chave,
      authorization: autorizacao,
      'content-type': 'application/json',
      'content-profile': 'api',
    },
    body: JSON.stringify({ p_kind: tipo }),
  });
  if (r.ok) {
    const corpo = (await r.json().catch(() => null)) as { model?: unknown } | null;
    return { status: 200, modelo: corpo?.model };
  }
  if (r.status === 429) return { status: 429 };
  return { status: r.status === 401 ? 401 : 403 };
}

function conteudo(pedido: Pedido): Anthropic.ContentBlockParam[] {
  const blocos: Anthropic.ContentBlockParam[] = [];
  if (pedido.imagem)
    blocos.push({
      type: 'image',
      source: { type: 'base64', media_type: pedido.imagem.tipo, data: pedido.imagem.dados },
    });
  if (pedido.pdf)
    blocos.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: pedido.pdf },
    });
  if (pedido.texto) blocos.push({ type: 'text', text: `Texto já extraído do documento:\n${pedido.texto}` });
  blocos.push({
    type: 'text',
    text: pedido.tipo === 'boleto' ? 'Leia este boleto.' : 'Leia este comprovante de pagamento.',
  });
  return blocos;
}

export async function POST(request: Request): Promise<Response> {
  const chaveDaIa = process.env.ANTHROPIC_API_KEY;
  if (!chaveDaIa) return resposta(503, { error: 'IA não configurada', code: 'CAP-503' });

  const autorizacao = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(autorizacao)) return resposta(401, { error: 'Sem login', code: 'CAP-401' });

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return resposta(422, { error: 'Pedido fora do formato', code: 'CAP-422' });
  }
  const pedido = lerPedido(corpo);
  if (!pedido) return resposta(422, { error: 'Pedido fora do formato', code: 'CAP-422' });

  const pode = await licenca(autorizacao, pedido.tipo);
  if (pode.status !== 200)
    return resposta(pode.status, { error: 'Sem licença para ler', code: `CAP-${pode.status}` });

  const cliente = new Anthropic({ apiKey: chaveDaIa, maxRetries: 1, timeout: 45_000 });
  try {
    const comum = {
      model: modeloDaLeitura(pode.modelo, process.env.ANTHROPIC_MODEL),
      max_tokens: 4000,
      system: INSTRUCOES,
      messages: [{ role: 'user' as const, content: conteudo(pedido) }],
    };
    const lida =
      pedido.tipo === 'boleto'
        ? await cliente.messages.parse({
            ...comum,
            output_config: { effort: 'low', format: zodOutputFormat(EsquemaDoBoleto) },
          })
        : await cliente.messages.parse({
            ...comum,
            // O comprovante é lido inteiro, com mais cuidado (decisão 0081): é dele que sai o valor pago.
            output_config: { effort: 'medium', format: zodOutputFormat(EsquemaDoComprovante) },
          });
    if (lida.stop_reason === 'refusal' || !lida.parsed_output)
      return resposta(502, { error: 'A IA não leu este documento', code: 'CAP-502' });
    return resposta(200, { tipo: pedido.tipo, dados: lida.parsed_output });
  } catch (erro) {
    // Só o tipo do erro vai para o log, nunca o documento nem a chave.
    const status = erro instanceof Anthropic.APIError ? erro.status : undefined;
    console.error('ler-documento: falha na IA', status ?? 'sem status');
    if (erro instanceof Anthropic.RateLimitError)
      return resposta(429, { error: 'IA ocupada', code: 'CAP-429' });
    return resposta(502, { error: 'A IA não respondeu', code: 'CAP-502' });
  }
}
