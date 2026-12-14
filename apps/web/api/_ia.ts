/**
 * O que a função de leitura pela IA pede e aceita (CSP Contas a Pagar, decisão 0057). Fica fora da rota (o "_" no
 * nome diz à Vercel que isto não é um endereço) para dar para testar sem rede.
 */

import { z } from 'zod';
import type { BoletoDaIa, CategoriaDeConta, ComprovanteDaIa } from '@csp-mkt/shared';

/** As categorias de conta do banco, na mesma ordem de CATEGORIAS_DE_CONTA (o teste confere). */
export const CATEGORIAS = [
  'water',
  'electricity',
  'phone_internet',
  'rent',
  'software',
  'suppliers',
  'trims',
  'freight',
  'taxes',
  'services',
  'other',
  'commission',
  'sewing',
  'printing',
  'payroll',
] as const satisfies readonly CategoriaDeConta[];

export const EsquemaDoBoleto = z.object({
  linha_digitavel: z.string().nullable(),
  valor_centavos: z.number().int().nullable(),
  vencimento: z.string().nullable(),
  beneficiario: z.string().nullable(),
  cnpj_beneficiario: z.string().nullable(),
  cnpj_pagador: z.string().nullable(),
  pagador: z.string().nullable(),
  categoria: z.enum(CATEGORIAS).nullable(),
  descricao: z.string().nullable(),
  codigo_pix: z.string().nullable(),
  tipo_documento: z.enum(['boleto', 'pix', 'comprovante', 'outro']).nullable(),
  desconto_centavos: z.number().int().nullable(),
  valores_das_notas: z.array(z.number().int()).nullable(),
});

export const EsquemaDoComprovante = z.object({
  linha_digitavel: z.string().nullable(),
  valor_centavos: z.number().int().nullable(),
  data_pagamento: z.string().nullable(),
  quem_recebeu: z.string().nullable(),
  id_pix: z.string().nullable(),
  agendado: z.boolean(),
  numero_cheque: z.string().nullable(),
  banco_cheque: z.string().nullable(),
});

// Se o esquema e o tipo do shared se desencontrarem, o tsc acusa aqui.
export const confereBoleto: z.infer<typeof EsquemaDoBoleto> extends BoletoDaIa ? true : never = true;
export const confereComprovante: z.infer<typeof EsquemaDoComprovante> extends ComprovanteDaIa ? true : never =
  true;

export const INSTRUCOES = `Você lê boletos e comprovantes de pagamento brasileiros para o contas a pagar de uma empresa.
Copie só o que está escrito no documento. Campo que não aparece ou não dá para ler com certeza fica null: nunca adivinhe.
- linha_digitavel: os 47 ou 48 números da linha digitável (ou os 44 do código de barras), só dígitos, na ordem impressa.
- valor_centavos: o valor em centavos, inteiro (R$ 1.523,90 = 152390). No boleto, o valor do documento. No comprovante,
  o valor que saiu da conta: "Valor a pagar", "Valor pago", "Valor líquido", "Total pago" ou "Valor debitado", já com
  desconto, abatimento, juros e multa. Nunca o "Valor do título" ou "Valor do documento" quando o pago é outro.
  Em print de app de banco ("Pix enviado", "Transferência realizada", "Pagamento efetuado"), o valor em destaque
  no topo é o valor pago, mesmo sem rótulo. Leia o documento inteiro, de cima a baixo, antes de responder.
- vencimento e data_pagamento: AAAA-MM-DD. No comprovante, a data em que o dinheiro saiu (a data junto da hora,
  como "22/11/2026 - 19:49:06"), ou a data agendada quando é agendamento.
- beneficiario e quem_recebeu: o nome de quem recebe o dinheiro, como está escrito.
- cnpj_beneficiario e cnpj_pagador: só dígitos.
- pagador: o nome de quem paga o boleto (campo Pagador ou Sacado), como está escrito.
- categoria: water (água), electricity (luz), phone_internet, rent (aluguel), software, suppliers (fornecedor de produto
  ou matéria-prima), trims (aviamentos), freight (frete), taxes (imposto, guia), services (prestação de serviço), commission (comissão de
  vendedor), sewing (facção, costura), printing (estamparia), payroll (salário), other.
  Na dúvida, null.
- descricao: até 60 caracteres dizendo o que é a conta, sem nome de pessoa nem documento (ex.: "Conta de luz da fábrica").
- codigo_pix: se a conta é para pagar por Pix (sem linha digitável), o código copia e cola completo (começa com 000201)
  ou a chave Pix (CNPJ, CPF, e-mail, telefone ou chave aleatória), como está escrito. Boleto: null.
- tipo_documento: boleto (tem linha digitável ou código de barras), pix (cobrança para pagar por Pix ou outra conta
  sem linha), comprovante (prova de pagamento já feito ou agendado: comprovante, recibo de Pix ou transferência),
  outro. Na dúvida, null.
- desconto_centavos: no boleto ou fatura, o desconto ou abatimento já concedido que está impresso ("Desconto",
  "Abatimento", "(-) Desconto/Abatimento"), em centavos; ou a diferença entre o valor do documento e o "Valor líquido"
  quando ele é menor. Sem desconto, null. Nunca juros nem multa.
- valores_das_notas: quando o documento junta várias notas, faturas ou romaneios do mesmo fornecedor para um
  pagamento só (ex.: notas de facção, uma por página), o valor de cada uma, em centavos, na ordem das páginas; e
  valor_centavos é a SOMA de todas, e descricao cita os números das notas. Leia todas as páginas. Um documento só: null.
- agendado: true se o comprovante é de agendamento, não de pagamento feito.
- numero_cheque e banco_cheque: se o documento é um cheque (ou o canhoto dele), o número do cheque e o nome do banco;
  senão null. No cheque, valor_centavos é o valor do cheque, data_pagamento é a data escrita nele ("bom para") e
  quem_recebeu é o nome escrito em "Pague a" / "à ordem de".`;

export type Tipo = 'boleto' | 'comprovante';
export type TipoDeImagem = 'image/jpeg' | 'image/png' | 'image/webp';

export interface Pedido {
  tipo: Tipo;
  imagem: { tipo: TipoDeImagem; dados: string } | null;
  /** O PDF inteiro em base64, quando a leitura no navegador não deu conta (pedido do dono: "qualquer modelo"). */
  pdf: string | null;
  texto: string | null;
}

/** ~3,5 MB em base64: cabe no limite de 4,5 MB do corpo na Vercel. */
export const MAXIMO_DA_IMAGEM = 3_500_000;
export const MAXIMO_DO_TEXTO = 20_000;

/** Confere o corpo do pedido; `null` quando não serve (a rota responde 422). */
export function lerPedido(corpo: unknown): Pedido | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const c = corpo as Record<string, unknown>;
  if (c.tipo !== 'boleto' && c.tipo !== 'comprovante') return null;
  let imagem: Pedido['imagem'] = null;
  if (c.imagem !== undefined && c.imagem !== null) {
    const i = c.imagem as Record<string, unknown>;
    if (i.tipo !== 'image/jpeg' && i.tipo !== 'image/png' && i.tipo !== 'image/webp') return null;
    if (typeof i.dados !== 'string' || i.dados.length === 0 || i.dados.length > MAXIMO_DA_IMAGEM) return null;
    if (!/^[A-Za-z0-9+/]+=*$/.test(i.dados)) return null;
    imagem = { tipo: i.tipo, dados: i.dados };
  }
  let pdf: string | null = null;
  if (c.pdf !== undefined && c.pdf !== null) {
    if (typeof c.pdf !== 'string' || c.pdf.length === 0 || c.pdf.length > MAXIMO_DA_IMAGEM) return null;
    if (!/^[A-Za-z0-9+/]+=*$/.test(c.pdf)) return null;
    pdf = c.pdf;
  }
  let texto: string | null = null;
  if (c.texto !== undefined && c.texto !== null) {
    if (typeof c.texto !== 'string' || c.texto.length > MAXIMO_DO_TEXTO) return null;
    texto = c.texto.trim() || null;
  }
  if (!imagem && !pdf && !texto) return null;
  return { tipo: c.tipo, imagem, pdf, texto };
}

/**
 * O modelo vem da configuração do dono no app (Contas a Pagar → Leitura pela IA, decisão 0058), que o banco devolve
 * com a licença. Sem ela, a variável ANTHROPIC_MODEL; sem nada, o Opus 5.5 (decisão 0081). Só os da lista fechada.
 */
export const MODELOS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] as const;
const MODELO_PADRAO = 'claude-opus-5-5';

export function modeloDaLeitura(daConfiguracao: unknown, daVariavel: string | undefined): string {
  if (typeof daConfiguracao === 'string' && (MODELOS as readonly string[]).includes(daConfiguracao))
    return daConfiguracao;
  return daVariavel || MODELO_PADRAO;
}
