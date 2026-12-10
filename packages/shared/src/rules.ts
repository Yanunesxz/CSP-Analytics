/**
 * Regras puras usadas pelo front, pelo banco (como referência das views) e pelo worker.
 * Toda regra daqui tem teste em `rules.test.ts`.
 */

import type { LeadSource, Role } from './types';

/* ---------- Origem do lead (decisão 0009) ---------- */

const HOSTS_IA = [
  'chatgpt.com',
  'chat.openai.com',
  'perplexity.ai',
  'claude.ai',
  'gemini.google.com',
  'copilot.microsoft.com',
];

const HOSTS_BUSCA = ['google.', 'bing.com', 'duckduckgo.com', 'yahoo.com', 'ecosia.org'];

const HOSTS_GOOGLE_ADS = ['googleads.g.doubleclick.net', 'googleadservices.com', 'syndicatedsearch.goog'];

const HOSTS_PROPRIOS = ['corposensual.com.br', 'plumene.com.br'];

const FONTES_META = ['meta', 'facebook', 'fb', 'instagram', 'ig', 'fbig'];
const FONTES_TIKTOK = ['tiktok', 'tt'];
const FONTES_GOOGLE = ['google', 'adwords', 'googleads', 'youtube', 'bing', 'microsoft'];
const MEIOS_PAGOS = [
  'cpc',
  'ppc',
  'paid',
  'paidsearch',
  'paid_social',
  'paidsocial',
  'cpm',
  'display',
  'pmax',
  'video',
  'ads',
];
const FONTES_IA = ['chatgpt', 'openai', 'perplexity', 'claude', 'anthropic', 'gemini', 'copilot'];

function limpar(valor: string | null | undefined): string {
  return (valor ?? '').trim().toLowerCase();
}

function host(valor: string | null | undefined): string {
  let h = limpar(valor);
  if (h.includes('://')) {
    try {
      h = new URL(h).hostname;
    } catch {
      /* fica como veio */
    }
  }
  return h
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^l\./, '')
    .replace(/^lm\./, '');
}

function termina(h: string, sufixos: string[]): boolean {
  return sufixos.some((s) => (s.endsWith('.') ? h.includes(s) : h === s || h.endsWith(`.${s}`)));
}

/**
 * Classifica a origem de um lead.
 *
 * Ordem: UTM quando houver (fonte paga ou nomeada), senão o `referrer`.
 * - `organic` = google/bing/… sem `utm_medium` pago;
 * - `ai_assistant` = chatgpt.com, perplexity.ai, claude.ai, gemini.google.com, copilot.microsoft.com;
 * - `site` = veio de página do próprio site, sem UTM;
 * - `direct` = sem UTM e sem `referrer`;
 * - `referral` = qualquer outro site ou `utm_source` desconhecido.
 */
export function classificarOrigem(
  referrerHost: string | null | undefined,
  utmSource?: string | null,
  utmMedium?: string | null,
): LeadSource {
  const fonte = limpar(utmSource);
  const meio = limpar(utmMedium);
  const pago = MEIOS_PAGOS.includes(meio);

  if (fonte) {
    if (FONTES_META.includes(fonte)) return 'meta';
    if (FONTES_TIKTOK.includes(fonte)) return 'tiktok';
    if (FONTES_GOOGLE.includes(fonte)) return pago ? 'google' : 'organic';
    if (FONTES_IA.includes(fonte)) return 'ai_assistant';
    if (fonte === 'sdr' || fonte === 'whatsapp') return 'sdr';
    if (fonte === 'site') return 'site';
    if (fonte === 'direct' || fonte === '(direct)') return 'direct';
    return 'referral';
  }

  const h = host(referrerHost);
  if (!h) return 'direct';
  if (termina(h, HOSTS_GOOGLE_ADS)) return 'google';
  if (termina(h, HOSTS_IA)) return 'ai_assistant';
  if (termina(h, HOSTS_BUSCA)) return 'organic';
  if (termina(h, HOSTS_PROPRIOS)) return 'site';
  return 'referral';
}

/** É um host de assistente de IA? Usado também no módulo SEO e GEO. */
export function ehAssistenteDeIa(referrerHost: string | null | undefined): boolean {
  return termina(host(referrerHost), HOSTS_IA);
}

/* ---------- Permissões por papel (decisão 0011) ---------- */

/**
 * Ações do sistema. A tela esconde o botão com isto, e a RLS da fase 3 confere o mesmo papel.
 * `ver_lead_dado_pessoal` existe para deixar explícito que ninguém tem: a ficha fica no CSP 360.
 */
export type Acao =
  | 'ver_numeros'
  | 'ver_painel'
  | 'ver_leads'
  | 'ver_lead_dado_pessoal'
  | 'ver_trafego_ia'
  | 'operar_trafego_ia'
  | 'aprovar_acao'
  | 'parar_tudo'
  | 'ver_conectores'
  | 'tentar_conector_de_novo'
  | 'gerir_usuarios'
  | 'ver_diagnostico'
  | 'editar_configuracoes'
  | 'dar_apelido_ao_vendedor'
  /* CSP Contas a Pagar (decisão 0056) */
  | 'ver_contas'
  | 'editar_contas'
  | 'conferir_contas'
  /* Ligar comprovante a boleto e anexar comprovante (decisão 0068): também o Financeiro. */
  | 'ligar_contas';

const PERMISSOES: Record<Role, readonly Acao[]> = {
  owner: [
    'ver_numeros',
    'ver_painel',
    'ver_leads',
    'ver_trafego_ia',
    'operar_trafego_ia',
    'aprovar_acao',
    'parar_tudo',
    'ver_conectores',
    'tentar_conector_de_novo',
    'gerir_usuarios',
    'ver_diagnostico',
    'editar_configuracoes',
    'dar_apelido_ao_vendedor',
    'ver_contas',
    'editar_contas',
    'conferir_contas',
    'ligar_contas',
  ],
  traffic_manager: [
    'ver_numeros',
    'ver_painel',
    'ver_leads',
    'ver_trafego_ia',
    'operar_trafego_ia',
    'ver_conectores',
    'editar_configuracoes',
  ],
  // Só o Resumo simples (decisão 0055). No banco ele tem também view_leads, view_traffic e view_connectors, que a
  // api.kpi_months pede; aqui a tela só abre o Resumo e as Configurações.
  viewer: ['ver_numeros', 'editar_configuracoes'],
  // Financeiro, o escritório (decisão 0056): só o Contas a Pagar e as Configurações, sem número de marketing.
  // Liga comprovante a boleto desde a decisão 0068 ("Coloca botão de ligar pra Paola") e, desde a 0078, faz no
  // Contas a Pagar tudo o que o dono faz ("as mesmas funções do meu login APENAS na parte contas a pagar").
  finance: ['ver_contas', 'editar_contas', 'editar_configuracoes', 'ligar_contas', 'conferir_contas'],
  // Sócio (decisão 0060, o Wesley): o Resumo simples, como o Visualizador, e o Contas a Pagar inteiro.
  partner: [
    'ver_numeros',
    'editar_configuracoes',
    'ver_contas',
    'editar_contas',
    'conferir_contas',
    'ligar_contas',
  ],
};

/** Lista de ações permitidas ao papel. Papel desconhecido não pode nada. */
export function permissoes(role: Role | null | undefined): readonly Acao[] {
  if (!role) return [];
  return PERMISSOES[role] ?? [];
}

export function pode(role: Role | null | undefined, acao: Acao): boolean {
  return permissoes(role).includes(acao);
}

/**
 * Ação exigida para abrir cada rota protegida. Rota fora da lista é aberta a quem está logado.
 * É a mesma ação que esconde o item do menu (decisão 0011): o menu e a rota nunca divergem.
 */
export const ROTAS_PROTEGIDAS: Readonly<Record<string, Acao>> = {
  '/': 'ver_painel',
  '/resumo': 'ver_numeros',
  '/vendas': 'ver_painel',
  '/chegada': 'ver_painel',
  '/base': 'ver_painel',
  '/canais': 'ver_painel',
  '/instagram': 'ver_painel',
  '/seo-geo': 'ver_painel',
  '/leads': 'ver_leads',
  '/trafego': 'ver_trafego_ia',
  '/conectores': 'ver_conectores',
  '/usuarios': 'gerir_usuarios',
  '/diagnostico': 'ver_diagnostico',
  '/contas': 'ver_contas',
};

/** Código humano `PREFIXO-0001` (seção 9 do padrão). */
export function codigo(prefixo: string, numero: number): string {
  return `${prefixo}-${String(numero).padStart(4, '0')}`;
}
