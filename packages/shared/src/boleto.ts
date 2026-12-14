/**
 * Leitura do boleto sem IA (CSP Contas a Pagar, decisão 0056): a linha digitável traz o valor, o vencimento e o
 * banco; o texto do PDF traz o beneficiário, o CNPJ e, na conta de consumo, o vencimento. Só regra pura, com teste:
 * nada aqui grava, e a tela sempre mostra o que leu para a pessoa conferir antes de salvar.
 *
 * Dois formatos (Febraban):
 * - Bancário: 47 dígitos na linha (44 no código de barras), começa pelo código do banco.
 * - Arrecadação (água, luz, telefone, tributos): 48 dígitos na linha, começa por 8.
 */

export type TipoDeBoleto = 'bancario' | 'arrecadacao';

/** Segmento da conta de consumo (3º dígito do código de arrecadação). */
export type SegmentoDeArrecadacao =
  | 'prefeitura'
  | 'saneamento'
  | 'energia_e_gas'
  | 'telecomunicacoes'
  | 'orgaos_governamentais'
  | 'carnes'
  | 'multas_de_transito'
  | 'exclusivo_do_banco'
  | 'outro';

export interface LinhaLida {
  tipo: TipoDeBoleto;
  /** Só os dígitos da linha digitável (47 ou 48). */
  linha: string;
  /** Os 44 dígitos do código de barras. */
  codigoDeBarras: string;
  /** Valor em centavos; `null` quando o boleto não traz valor (valor zero ou arrecadação por referência). */
  valorCentavos: number | null;
  /** Vencimento `AAAA-MM-DD` (só no bancário com fator); na arrecadação vem do texto do PDF. */
  vencimento: string | null;
  /** Código do banco (bancário), ex.: "341". */
  banco: string | null;
  segmento: SegmentoDeArrecadacao | null;
}

export type ErroDaLinha = 'tamanho' | 'digito';

const SO_DIGITOS = /\D/g;

export function soDigitos(texto: string): string {
  return texto.replace(SO_DIGITOS, '');
}

/** Dígito do módulo 10 (pesos 2,1,2,1... da direita para a esquerda). */
export function modulo10(numero: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i -= 1) {
    let p = Number(numero.charAt(i)) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  const resto = soma % 10;
  return resto === 0 ? 0 : 10 - resto;
}

/** Módulo 11 (pesos 2 a 9). `bancario`: resto 0, 1 ou 10 dá 1; arrecadação: 0 ou 1 dá 0, 10 dá 1. */
export function modulo11(numero: string, modo: TipoDeBoleto): number {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i -= 1) {
    soma += Number(numero.charAt(i)) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  if (modo === 'bancario') {
    const dv = 11 - resto;
    return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
  }
  if (resto === 0 || resto === 1) return 0;
  if (resto === 10) return 1;
  return 11 - resto;
}

const UM_DIA = 86_400_000;
const BASE_ANTIGA = Date.UTC(1997, 9, 7); // fator 0 = 07/10/1997
const BASE_NOVA = Date.UTC(2025, 1, 22); // fator 1000 de novo em 22/02/2025 (o 9999 foi 21/02/2025)

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Vencimento pelo fator (4 dígitos). Fator 0 = sem vencimento. Desde 22/02/2025 o fator recomeça em 1000: entre a
 * data do ciclo antigo e a do novo, vale a mais próxima de `hoje`.
 */
export function vencimentoDoFator(fator: number, hoje: Date = new Date()): string | null {
  if (!Number.isInteger(fator) || fator <= 0) return null;
  const antiga = BASE_ANTIGA + fator * UM_DIA;
  if (fator < 1000) return iso(antiga);
  const nova = BASE_NOVA + (fator - 1000) * UM_DIA;
  const ref = hoje.getTime();
  return iso(Math.abs(nova - ref) <= Math.abs(antiga - ref) ? nova : antiga);
}

const SEGMENTOS: Readonly<Record<string, SegmentoDeArrecadacao>> = {
  '1': 'prefeitura',
  '2': 'saneamento',
  '3': 'energia_e_gas',
  '4': 'telecomunicacoes',
  '5': 'orgaos_governamentais',
  '6': 'carnes',
  '7': 'multas_de_transito',
  '9': 'exclusivo_do_banco',
};

function lerBancario(linha: string, hoje: Date): LinhaLida | ErroDaLinha {
  const campos = [linha.slice(0, 10), linha.slice(10, 21), linha.slice(21, 32)];
  for (const campo of campos) {
    if (modulo10(campo.slice(0, -1)) !== Number(campo.slice(-1))) return 'digito';
  }
  const dvGeral = linha.charAt(32);
  const fatorEValor = linha.slice(33);
  const livre = linha.slice(4, 9) + linha.slice(10, 20) + linha.slice(21, 31);
  const codigo = linha.slice(0, 4) + dvGeral + fatorEValor + livre;
  if (modulo11(codigo.slice(0, 4) + codigo.slice(5), 'bancario') !== Number(dvGeral)) return 'digito';
  const valor = Number(fatorEValor.slice(4));
  return {
    tipo: 'bancario',
    linha,
    codigoDeBarras: codigo,
    valorCentavos: valor > 0 ? valor : null,
    vencimento: vencimentoDoFator(Number(fatorEValor.slice(0, 4)), hoje),
    banco: linha.slice(0, 3),
    segmento: null,
  };
}

function lerArrecadacao(linha: string): LinhaLida | ErroDaLinha {
  const idValor = linha.charAt(2);
  const blocos = [0, 1, 2, 3].map((i) => linha.slice(i * 12, i * 12 + 12));
  const mod10 = idValor === '6' || idValor === '7';
  if (!mod10 && idValor !== '8' && idValor !== '9') return 'digito';
  for (const bloco of blocos) {
    const corpo = bloco.slice(0, 11);
    const dv = mod10 ? modulo10(corpo) : modulo11(corpo, 'arrecadacao');
    if (dv !== Number(bloco.charAt(11))) return 'digito';
  }
  const codigo = blocos.map((b) => b.slice(0, 11)).join('');
  const dvGeral = mod10
    ? modulo10(codigo.slice(0, 3) + codigo.slice(4))
    : modulo11(codigo.slice(0, 3) + codigo.slice(4), 'arrecadacao');
  if (dvGeral !== Number(codigo.charAt(3))) return 'digito';
  // Valor real só quando o identificador é 6 ou 8; 7 e 9 são referência (quantidade, moeda), não reais.
  const valor = idValor === '6' || idValor === '8' ? Number(codigo.slice(4, 15)) : 0;
  return {
    tipo: 'arrecadacao',
    linha,
    codigoDeBarras: codigo,
    valorCentavos: valor > 0 ? valor : null,
    vencimento: null,
    banco: null,
    segmento: SEGMENTOS[codigo.charAt(1)] ?? 'outro',
  };
}

/** Lê a linha digitável (com ou sem pontos e espaços). Confere todos os dígitos verificadores. */
export function lerLinhaDigitavel(texto: string, hoje: Date = new Date()): LinhaLida | ErroDaLinha {
  const linha = soDigitos(texto);
  if (linha.length === 48 && linha.startsWith('8')) return lerArrecadacao(linha);
  if (linha.length === 47) return lerBancario(linha, hoje);
  return 'tamanho';
}

/** Monta a linha digitável bancária a partir do código de barras (44). Usada nos testes e no boleto com só o código. */
export function linhaDoCodigoBancario(codigo: string): string {
  const c = soDigitos(codigo);
  const livre = c.slice(19);
  const c1 = c.slice(0, 4) + livre.slice(0, 5);
  const c2 = livre.slice(5, 15);
  const c3 = livre.slice(15, 25);
  return `${c1}${modulo10(c1)}${c2}${modulo10(c2)}${c3}${modulo10(c3)}${c.charAt(4)}${c.slice(5, 19)}`;
}

/** Monta a linha de arrecadação (48) a partir do código de barras (44). */
export function linhaDoCodigoDeArrecadacao(codigo: string): string {
  const c = soDigitos(codigo);
  const mod10 = c.charAt(2) === '6' || c.charAt(2) === '7';
  return [0, 1, 2, 3]
    .map((i) => {
      const bloco = c.slice(i * 11, i * 11 + 11);
      return bloco + (mod10 ? modulo10(bloco) : modulo11(bloco, 'arrecadacao'));
    })
    .join('');
}

/** Categoria sugerida pelo segmento da conta de consumo; a pessoa pode trocar. */
export function categoriaDoSegmento(segmento: SegmentoDeArrecadacao | null): CategoriaDeConta | null {
  if (segmento === 'saneamento') return 'water';
  if (segmento === 'energia_e_gas') return 'electricity';
  if (segmento === 'telecomunicacoes') return 'phone_internet';
  if (segmento === 'prefeitura' || segmento === 'orgaos_governamentais') return 'taxes';
  return null;
}

/* ---------- Contas a pagar: listas fechadas (as mesmas do banco, mkt.ap_*) ---------- */

export const EMPRESAS_DE_CONTAS = ['cs', 'plumene', 'alune', 'corpo_natural'] as const;
export type EmpresaDeConta = (typeof EMPRESAS_DE_CONTAS)[number];

export const CATEGORIAS_DE_CONTA = [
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
] as const;
export type CategoriaDeConta = (typeof CATEGORIAS_DE_CONTA)[number];

export const SITUACOES_NO_SISTEMA = ['to_define', 'to_post', 'do_not_post', 'posted', 'divergence'] as const;
export type SituacaoNoSistema = (typeof SITUACOES_NO_SISTEMA)[number];

export const SITUACOES_DO_PAGAMENTO = ['pending', 'informed_no_receipt', 'paid'] as const;
export type SituacaoDoPagamento = (typeof SITUACOES_DO_PAGAMENTO)[number];

export const SITUACOES_DO_VINCULO = ['unlinked', 'to_review', 'auto_linked', 'confirmed'] as const;
export type SituacaoDoVinculo = (typeof SITUACOES_DO_VINCULO)[number];

/* ---------- Texto do PDF ---------- */

const LINHA_NO_TEXTO =
  /\b8\d{3}[\d .-]{40,70}\d\b|\b\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}\b/g;
const DATA = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;

/**
 * A linha digitável no texto: primeiro no formato impresso; depois, para foto e papel lidos por OCR (pontos e espaços
 * trocados, linha quebrada), só os números de cada linha e de duas linhas juntas; o código de barras de 44 números
 * também vale. Só conta o que fecha os dígitos verificadores. `invalida`: achou o tamanho certo, mas não fecha.
 */
export function procurarLinha(
  texto: string,
  hoje: Date = new Date(),
): { linha: LinhaLida | null; invalida: boolean } {
  let invalida = false;
  for (const m of texto.matchAll(LINHA_NO_TEXTO)) {
    const lida = lerLinhaDigitavel(m[0], hoje);
    if (typeof lida !== 'string') return { linha: lida, invalida: false };
    if (lida === 'digito') invalida = true;
  }
  const linhas = texto.split(/\r?\n/).map(soDigitos);
  const tentativas = [...linhas, ...linhas.slice(1).map((l, i) => `${linhas[i] ?? ''}${l}`)];
  for (const digitos of tentativas) {
    let candidata: string | null = null;
    if (digitos.length === 47 || (digitos.length === 48 && digitos.startsWith('8'))) candidata = digitos;
    else if (digitos.length === 44)
      candidata = digitos.startsWith('8')
        ? linhaDoCodigoDeArrecadacao(digitos)
        : linhaDoCodigoBancario(digitos);
    if (!candidata) continue;
    const lida = lerLinhaDigitavel(candidata, hoje);
    if (typeof lida !== 'string') {
      // O código de barras bancário não tem DV por campo: confere o DV geral, senão é número qualquer de 44.
      if (digitos.length === 44 && !digitos.startsWith('8') && lida.codigoDeBarras !== digitos) continue;
      return { linha: lida, invalida: false };
    }
    if (lida === 'digito') invalida = true;
  }
  return { linha: null, invalida };
}

/** Palavras do beneficiário ou do texto que dizem a categoria; o que o dono já classificou vem antes (no banco). */
const CATEGORIA_POR_PALAVRA: ReadonlyArray<[RegExp, CategoriaDeConta]> = [
  [
    /\b(saneamento|sabesp|copasa|sanepar|cedae|embasa|compesa|casan|corsan|caesb|cagece|saae|[aá]gua e esgoto|[aá]guas de)\b/i,
    'water',
  ],
  [
    /\b(energia|el[eé]trica|enel|cemig|copel|light|cpfl|celesc|equatorial|neoenergia|coelba|energisa|eletropaulo|elektro|edp)\b/i,
    'electricity',
  ],
  [/\b(telef[oô]nica|telecom|internet|vivo|claro|tim|oi s\.?a|net servi[cç]os|fibra)\b/i, 'phone_internet'],
  [/\b(aluguel|loca[cç][aã]o do im[oó]vel|imobili[aá]ria|condom[ií]nio)\b/i, 'rent'],
  [
    /\b(simples nacional|documento de arrecada[cç][aã]o|darf|das\b|gps|fgts|receita federal|prefeitura|iptu|icms|gare|sefaz|detran|tributo)/i,
    'taxes',
  ],
  [/\b(transportadora|transportes|log[ií]stica|frete|correios|jadlog|braspress|total express)\b/i, 'freight'],
  [/\b(aviamentos?|el[aá]sticos?|bot[oõ]es|z[ií]peres?|linhas e fios|etiquetas?)\b/i, 'trims'],
  [
    /\b(software|sistemas?|licen[cç]a|assinatura|cloud|hospedagem|google|microsoft|bling|tiny|omie)\b/i,
    'software',
  ],
];

export function categoriaPorPalavra(texto: string | null | undefined): CategoriaDeConta | null {
  if (!texto) return null;
  for (const [padrao, categoria] of CATEGORIA_POR_PALAVRA) if (padrao.test(texto)) return categoria;
  return null;
}
const VALOR = /R\$\s*([\d.]{1,15},\d{2})/;
const CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/;

function dataIso(m: RegExpExecArray | RegExpMatchArray | null): string | null {
  if (!m) return null;
  const [, d, mes, a] = m;
  const n = Number(mes);
  const dia = Number(d);
  if (n < 1 || n > 12 || dia < 1 || dia > 31) return null;
  return `${a}-${mes}-${d}`;
}

/** "1.234,56" → 123456. */
export function centavosDoTexto(valor: string): number | null {
  const limpo = valor.replace(/\./g, '').replace(',', '.');
  const n = Math.round(Number(limpo) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** O texto logo depois de um rótulo ("Beneficiário", "Vencimento"...), na mesma linha ou na de baixo. */
function depoisDe(texto: string, rotulos: RegExp): string | null {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i] ?? '';
    const m = rotulos.exec(linha);
    if (!m) continue;
    const resto = linha
      .slice(m.index + m[0].length)
      .replace(/^[\s:–-]+/, '')
      .trim();
    if (resto) return resto;
    const proxima = linhas.slice(i + 1).find((l) => l.length > 0);
    if (proxima) return proxima;
  }
  return null;
}

/** Palavras de rótulo que aparecem coladas no campo e não são nome de ninguém. */
const SO_ROTULO =
  /^(nome|raz[aã]o social|cnpj|cpf|endere[cç]o|ag[eê]ncia|c[oó]digo|benefici[aá]rio|cedente|sacador|avalista|\/|\s)+$/i;

/**
 * Nome de gente ou empresa: limpa CNPJ e pontuação das pontas e exige pelo menos 3 letras. Lixo da leitura (")",
 * "/CNPJ", "-") vira nulo, para a IA ou a pessoa completar, nunca vai salvo como nome.
 */
export function nomeValido(texto: string | null | undefined): string | null {
  const t = (texto ?? '')
    .replace(CNPJ, '')
    .replace(/\b(CNPJ|CPF)\b[:\s]*/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s()[\]{}:;,./\\|–-]+|[\s()[\]{}:;,./\\|–-]+$/g, '')
    .trim()
    .slice(0, 120);
  const letras = t.match(/\p{L}/gu)?.length ?? 0;
  if (letras < 3 || SO_ROTULO.test(t)) return null;
  return t;
}

/**
 * Campo do boleto que vem colado ao lado do beneficiário e não é nome ("Agência/Código do Beneficiário", "Nosso
 * número", "Local de pagamento", endereço...). Pedido do dono em 09/12/2026: "tem MUITO nome lendo errado".
 */
const OUTRO_CAMPO =
  /\b(ag[eê]ncia|c[oó]d(igo|\.)|nosso\s*n[uú]mero|vencimento|local\s+de\s+pagamento|pag[aá]vel|data\s+(do|de)|esp[eé]cie|carteira|valor|autentica[cç][aã]o|instru[cç][oõ]es|endere[cç]o|cep|n[uú]mero\s+do\s+documento|uso\s+do\s+banco|aceite|quantidade|desconto|juros|multa|mora|recibo|ficha\s+de\s+compensa[cç][aã]o|linha\s+digit[aá]vel|sacador|avalista|pagador|sacado)\b/i;

/** O primeiro nome válido depois do rótulo: no resto da linha ou nas três linhas de baixo, em cada vez que ele aparece. */
function nomeDepoisDe(texto: string, rotulos: RegExp): { bruto: string; nome: string } | null {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i] ?? '';
    const m = rotulos.exec(linha);
    if (!m) continue;
    const resto = linha.slice(m.index + m[0].length);
    const seguintes = linhas
      .slice(i + 1)
      .filter((l) => l.length > 0)
      .slice(0, 3);
    for (const bruto of [resto, ...seguintes]) {
      if (OUTRO_CAMPO.test(bruto)) continue;
      const nome = nomeValido(bruto);
      if (nome) return { bruto, nome };
    }
  }
  return null;
}

export interface BoletoDoPdf {
  linha: LinhaLida | null;
  /** Havia algo com cara de linha digitável, mas os dígitos não fecharam: a pessoa confere. */
  linhaInvalida: boolean;
  beneficiario: string | null;
  cnpjDoBeneficiario: string | null;
  /** CNPJ de quem paga (o "Pagador"): diz de qual das empresas é o boleto. */
  cnpjDoPagador: string | null;
  /** A empresa do grupo pelo nome do pagador (ou, sem rótulo, a única das quatro que aparece no boleto). */
  empresaDoPagador: EmpresaDeConta | null;
  vencimento: string | null;
  valorCentavos: number | null;
  /** Área de Pix: o código copia e cola (do texto ou do QR) ou a chave Pix escrita no documento. */
  codigoPix: string | null;
  /**
   * Desconto ou abatimento impresso (decisão 0073): o "Desconto"/"Abatimento" com valor, ou a diferença para o
   * "Valor líquido". Sempre menor que o valor; sem desconto, `null`.
   */
  descontoCentavos?: number | null;
}

/** O copia e cola do Pix (padrão EMV do Banco Central): começa em 000201, tem br.gov.bcb.pix e fecha no CRC 6304XXXX. */
const PIX_EMV = /000201[\s\S]{0,600}?br\.gov\.bcb\.pix[\s\S]{0,600}?6304[0-9A-Fa-f]{4}/i;
const CHAVE_ALEATORIA = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;

/**
 * O Pix do documento: o copia e cola, se houver (sem quebras de linha); senão a chave escrita depois de "Chave Pix"
 * (CNPJ, CPF, e-mail, telefone ou aleatória). `null` se não achar.
 */
export function codigoPixDoTexto(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const emv = PIX_EMV.exec(texto.replace(/[\r\n]+/g, ''));
  if (emv) return emv[0];
  const depois = depoisDe(texto, /chave\s+pix\s*:?|\bpix\s*:/i);
  if (!depois || !/pix/i.test(texto)) return null;
  const aleatoria = CHAVE_ALEATORIA.exec(depois);
  if (aleatoria) return aleatoria[0];
  const email = EMAIL.exec(depois);
  if (email) return email[0];
  const doc = CNPJ.exec(depois);
  if (doc) return soDigitos(doc[0]);
  const digitos = soDigitos(depois.split(/\s{2,}/)[0] ?? '');
  return digitos.length >= 10 && digitos.length <= 14 ? digitos : null;
}

const EMPRESA_POR_NOME: readonly (readonly [RegExp, EmpresaDeConta])[] = [
  [/corpo\s*natural/i, 'corpo_natural'],
  [/corpo\s*sensual/i, 'cs'],
  [/plumene/i, 'plumene'],
  [/\balune\b/i, 'alune'],
];

/** Qual das quatro empresas o texto nomeia; `null` se nenhuma ou mais de uma. */
export function empresaPeloNome(texto: string | null | undefined): EmpresaDeConta | null {
  if (!texto) return null;
  const achadas = new Set(EMPRESA_POR_NOME.filter(([padrao]) => padrao.test(texto)).map(([, e]) => e));
  return achadas.size === 1 ? ([...achadas][0] ?? null) : null;
}

/** O trecho do pagador: a linha do rótulo e a seguinte (o nome às vezes vem embaixo). */
function trechoDoPagador(texto: string): string | null {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  const i = linhas.findIndex((l) => /\b(pagador|sacado)\b/i.test(l));
  if (i < 0) return null;
  return linhas.slice(i, i + 3).join(' ');
}

const DINHEIRO = /\d{1,3}(?:\.\d{3})*,\d{2}/g;

/** Os valores em dinheiro de um trecho, em centavos, na ordem. */
function valoresDe(trecho: string): number[] {
  return [...trecho.matchAll(DINHEIRO)]
    .map((m) => centavosDoTexto(m[0]))
    .filter((v): v is number => v !== null && v >= 0);
}

/**
 * O desconto impresso no boleto ou na fatura (decisão 0073, pedido do dono: "tem que conferir se eles nao tem
 * desconto"). Primeiro o "Valor líquido" menor que o valor (na mesma linha, ou o último número da linha de baixo,
 * como na tabela da fatura); depois "Desconto"/"Abatimento" com valor. Nada achado, ou fora de 0 < d < valor: `null`.
 */
export function descontoDoTexto(texto: string, valorCentavos: number | null): number | null {
  if (!valorCentavos) return null;
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  const valido = (d: number | null | undefined) => (d && d > 0 && d < valorCentavos ? d : null);
  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i] ?? '';
    const m = /valor\s+l[ií]quido/i.exec(linha);
    if (!m) continue;
    const mesma = valoresDe(linha.slice(m.index));
    const embaixo = valoresDe(linhas.slice(i + 1).find((l) => l.length > 0) ?? '');
    const liquido = mesma[0] ?? embaixo[embaixo.length - 1];
    const d = liquido !== undefined ? valido(valorCentavos - liquido) : null;
    if (d) return d;
  }
  for (const linha of linhas) {
    const m =
      /(?:\(-\)\s*)?\b(desconto|abatimento)s?\b(?:\s*\/\s*abatimento)?\s*:?\s*(?:R\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(
        linha,
      );
    const d = m?.[2] ? valido(centavosDoTexto(m[2])) : null;
    if (d) return d;
  }
  return null;
}

/** Tira do texto do PDF o que der; o que não achar fica `null` ("A cadastrar" na tela, nunca inventado). */
export function lerBoletoDoTexto(texto: string, hoje: Date = new Date()): BoletoDoPdf {
  const achada = procurarLinha(texto, hoje);
  const linha = achada.linha;
  const linhaInvalida = achada.invalida;
  const achado = nomeDepoisDe(texto, /benefici[aá]rio|cedente/i);
  const beneficiarioBruto = achado?.bruto ?? null;
  const cnpjNaLinha = beneficiarioBruto ? CNPJ.exec(beneficiarioBruto) : null;
  const beneficiario = achado?.nome ?? null;
  const cnpjDepois = depoisDe(texto, /CNPJ/i);
  const cnpj = cnpjNaLinha?.[0] ?? (cnpjDepois ? CNPJ.exec(cnpjDepois)?.[0] : undefined) ?? null;
  const vencTexto = depoisDe(texto, /vencimento/i);
  const valorTexto = depoisDe(texto, /valor (do documento|cobrado|a pagar|total)/i);
  const pagadorBruto = depoisDe(texto, /\b(pagador|sacado)\b/i);
  const cnpjDoPagador = pagadorBruto ? (CNPJ.exec(pagadorBruto)?.[0] ?? null) : null;
  // Pelo trecho do pagador; sem ele, pelo texto todo tirando a linha do beneficiário (o fornecedor pode ser do grupo).
  const empresaDoPagador =
    empresaPeloNome(trechoDoPagador(texto)) ??
    empresaPeloNome(beneficiarioBruto ? texto.replace(beneficiarioBruto, '') : texto);
  const valorM = valorTexto ? (VALOR.exec(valorTexto) ?? /([\d.]{1,15},\d{2})/.exec(valorTexto)) : null;
  return {
    linha,
    linhaInvalida: !linha && linhaInvalida,
    beneficiario,
    cnpjDoBeneficiario: cnpj ? soDigitos(cnpj) : null,
    cnpjDoPagador: cnpjDoPagador ? soDigitos(cnpjDoPagador) : null,
    empresaDoPagador,
    vencimento: linha?.vencimento ?? dataIso(vencTexto ? DATA.exec(vencTexto) : null),
    valorCentavos: linha?.valorCentavos ?? (valorM?.[1] ? centavosDoTexto(valorM[1]) : null),
    codigoPix: linha ? null : codigoPixDoTexto(texto),
    descontoCentavos: descontoDoTexto(
      texto,
      linha?.valorCentavos ?? (valorM?.[1] ? centavosDoTexto(valorM[1]) : null),
    ),
  };
}

export interface ComprovanteDoPdf {
  /** EndToEnd do Pix (E + 31 caracteres), quando houver. */
  idPix: string | null;
  valorCentavos: number | null;
  /** Data do pagamento `AAAA-MM-DD`. */
  pagoEm: string | null;
  recebedor: string | null;
  /** Linha digitável, quando é comprovante de pagamento de boleto. */
  linha: string | null;
  /** Agendamento não é pagamento (regra 4 do contas a pagar). */
  agendado: boolean;
}

const ID_PIX = /E\d{20}[A-Za-z0-9]{11}/;

/**
 * O texto é de um comprovante, não de uma conta a pagar (decisão 0065: "oq é comprovante vai pro comprovante")?
 * Boleto de verdade ("Pagável em qualquer banco", "Ficha de compensação", "Local de pagamento") nunca é. Comprovante:
 * a palavra "comprovante" junto do id do Pix, de "pagamento/transferência/pix realizado", de "valor pago" ou de "data
 * do pagamento/débito"; ou o id do Pix junto de "pix enviado/realizado".
 */
export function pareceComprovante(texto: string | null | undefined): boolean {
  if (!texto) return false;
  const t = texto.replace(/\s+/g, ' ');
  if (/pag[aá]vel (em|preferencial)|ficha de compensa[cç][aã]o|local de pagamento/i.test(t)) return false;
  const temId = ID_PIX.test(t) || ID_PIX.test(t.replace(/\s+/g, ''));
  const feito =
    /\b(pagamento|transfer[eê]ncia|pix|pagto|ted|doc)\s+(realizad[oa]|efetuad[oa]|enviad[oa]|conclu[ií]d[oa]|agendad[oa])\b/i.test(
      t,
    );
  const pago = /\bvalor pago\b|\bdata d[oa] (pagamento|d[eé]bito|transfer[eê]ncia)\b|\bdebitado em\b/i.test(
    t,
  );
  if (/\bcomprovante\b/i.test(t) && (temId || feito || pago)) return true;
  return temId && feito;
}

/** Rótulos do valor que de fato saiu da conta, já com desconto, abatimento, juros e multa. */
const VALOR_PAGO =
  /\b(valor\s+(a\s+pagar|pago|l[ií]quido|cobrado|debitado|total\s+pago|do\s+pagamento)|total\s+(pago|a\s+pagar|debitado))\b/i;

export function lerComprovanteDoTexto(texto: string, hoje: Date = new Date()): ComprovanteDoPdf {
  // O id às vezes quebra de linha no PDF: tenta no texto e, sem achar, no texto sem espaços.
  const pix = ID_PIX.exec(texto) ?? ID_PIX.exec(texto.replace(/\s+/g, ''));
  const linha = procurarLinha(texto, hoje).linha?.linha ?? null;
  // O que saiu da conta vem antes do valor do título (Sicredi: título 1.021,42, abatimento 167,10, a pagar 854,32).
  const valorTexto =
    depoisDe(texto, VALOR_PAGO) ??
    depoisDe(texto, /\bvalor\b(?!\s+(do|de)\s+(t[ií]tulo|documento|desconto|abatimento|juros|multa))/i) ??
    depoisDe(texto, /\bvalor\b/i);
  const valorM =
    (valorTexto ? (VALOR.exec(valorTexto) ?? /([\d.]{1,15},\d{2})/.exec(valorTexto)) : null) ??
    VALOR.exec(texto);
  const dataTexto = depoisDe(
    texto,
    /data (do pagamento|da transa[cç][aã]o|de pagamento|do d[eé]bito|de d[eé]bito|e hora|da opera[cç][aã]o)|pago em|realizado em|debitado em/i,
  );
  const recebedor =
    nomeDepoisDe(texto, /\b(para|destino|recebedor|favorecido|benefici[aá]rio)\b/i)?.nome ?? null;
  return {
    idPix: pix?.[0] ?? null,
    valorCentavos: valorM?.[1] ? centavosDoTexto(valorM[1]) : null,
    pagoEm: dataIso(dataTexto ? DATA.exec(dataTexto) : DATA.exec(texto)),
    recebedor,
    linha,
    agendado: /\bagendad[oa]\b|\bagendamento\b/i.test(texto),
  };
}

/**
 * O que a IA leu de uma foto ou papel (decisão 0057): a reserva quando a leitura grátis não acha. Tudo pode vir
 * `null`. Nada daqui entra sem conferência: a linha digitável só vale se os dígitos fecharem, e o valor e o
 * vencimento que a linha traz vencem os que a IA leu.
 */
export interface BoletoDaIa {
  linha_digitavel: string | null;
  valor_centavos: number | null;
  vencimento: string | null;
  beneficiario: string | null;
  cnpj_beneficiario: string | null;
  cnpj_pagador: string | null;
  /** O nome de quem paga, como está escrito (a empresa sai dele por empresaPeloNome). */
  pagador: string | null;
  categoria: CategoriaDeConta | null;
  descricao: string | null;
  /** Área de Pix: o copia e cola ou a chave Pix, como está escrito. Opcional para leituras antigas. */
  codigo_pix?: string | null;
  /** O que o documento é (decisão 0065): comprovante de pagamento enviado como boleto vai para os comprovantes. */
  tipo_documento?: 'boleto' | 'pix' | 'comprovante' | 'outro' | null;
  /** Desconto ou abatimento impresso (decisão 0073). Opcional para leituras antigas. */
  desconto_centavos?: number | null;
  /** Várias notas num documento só, um pagamento para todas (decisão 0084): o valor de cada uma. */
  valores_das_notas?: number[] | null;
}

/**
 * Notas de um documento só (decisão 0084, pedido do dono: "nota de facção que tem 3 páginas e a soma delas é o valor"):
 * a soma vale como o valor da conta, e a observação lista cada nota. Uma nota só ou nada lido: `null`.
 */
export function somaDasNotas(
  valores: readonly number[] | null | undefined,
): { total: number; nota: string } | null {
  const v = (valores ?? []).filter((x) => Number.isInteger(x) && x > 0);
  if (v.length < 2) return null;
  const total = v.reduce((a, b) => a + b, 0);
  const real = (c: number) =>
    (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
  return { total, nota: `${v.length} notas somadas: ${v.map(real).join(' + ')} = ${real(total)}` };
}

export interface ComprovanteDaIa {
  linha_digitavel: string | null;
  valor_centavos: number | null;
  data_pagamento: string | null;
  quem_recebeu: string | null;
  id_pix: string | null;
  agendado: boolean;
  /** Foto de cheque (decisão 0083). */
  numero_cheque?: string | null;
  banco_cheque?: string | null;
}

const DATA_ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function dataDaIa(texto: string | null): string | null {
  return texto && DATA_ISO.test(texto) ? texto : null;
}

function centavosDaIa(valor: number | null): number | null {
  return valor !== null && Number.isSafeInteger(valor) && valor > 0 ? valor : null;
}

function descontoDaIa(d: number | null | undefined, valor: number | null): number | null {
  const c = centavosDaIa(d ?? null);
  return c !== null && valor !== null && c < valor ? c : null;
}

function documentoDaIa(texto: string | null): string | null {
  const d = soDigitos(texto ?? '');
  return d.length === 14 || d.length === 11 ? d : null;
}

function nomeDaIa(texto: string | null): string | null {
  return nomeValido(texto);
}

/** Completa a leitura grátis com a da IA, só onde ela ficou em branco; a linha que fecha manda no valor e na data. */
export function juntarBoletoDaIa(lido: BoletoDoPdf, ia: BoletoDaIa, hoje: Date = new Date()): BoletoDoPdf {
  const daIa = lido.linha ? null : procurarLinha(ia.linha_digitavel ?? '', hoje);
  const linha = lido.linha ?? daIa?.linha ?? null;
  return {
    linha,
    linhaInvalida: linha ? false : lido.linhaInvalida || (daIa?.invalida ?? false),
    beneficiario: lido.beneficiario ?? nomeDaIa(ia.beneficiario),
    cnpjDoBeneficiario: lido.cnpjDoBeneficiario ?? documentoDaIa(ia.cnpj_beneficiario),
    cnpjDoPagador: lido.cnpjDoPagador ?? documentoDaIa(ia.cnpj_pagador),
    empresaDoPagador: lido.empresaDoPagador ?? empresaPeloNome(ia.pagador),
    vencimento: lido.vencimento ?? linha?.vencimento ?? dataDaIa(ia.vencimento),
    valorCentavos: lido.valorCentavos ?? linha?.valorCentavos ?? centavosDaIa(ia.valor_centavos),
    codigoPix: linha ? null : (lido.codigoPix ?? (ia.codigo_pix?.trim().slice(0, 512) || null)),
    descontoCentavos:
      lido.descontoCentavos ??
      descontoDaIa(
        ia.desconto_centavos,
        lido.valorCentavos ?? linha?.valorCentavos ?? centavosDaIa(ia.valor_centavos),
      ),
  };
}

export function juntarComprovanteDaIa(
  lido: ComprovanteDoPdf,
  ia: ComprovanteDaIa,
  hoje: Date = new Date(),
  /**
   * A IA leu o comprovante inteiro (decisão 0081): o valor, a data e quem recebeu dela valem mais que os do texto,
   * que só ficam quando ela não achou. A linha e o id do Pix seguem do texto, que copia os números exatos.
   */
  preferirIa = false,
): ComprovanteDoPdf {
  const pix = ia.id_pix ? ID_PIX.exec(ia.id_pix.replace(/\s+/g, '')) : null;
  const valorDaIa = centavosDaIa(ia.valor_centavos);
  const dataDaLeitura = dataDaIa(ia.data_pagamento);
  const nomeDaLeitura = nomeDaIa(ia.quem_recebeu);
  return {
    idPix: lido.idPix ?? pix?.[0] ?? null,
    valorCentavos: preferirIa ? (valorDaIa ?? lido.valorCentavos) : (lido.valorCentavos ?? valorDaIa),
    pagoEm: preferirIa ? (dataDaLeitura ?? lido.pagoEm) : (lido.pagoEm ?? dataDaLeitura),
    recebedor: preferirIa ? (nomeDaLeitura ?? lido.recebedor) : (lido.recebedor ?? nomeDaLeitura),
    linha: lido.linha ?? procurarLinha(ia.linha_digitavel ?? '', hoje).linha?.linha ?? null,
    agendado: lido.agendado || ia.agendado,
  };
}
