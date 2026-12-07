/** Todas as rotas do sistema: o menu, o Diagnóstico e o docs/telas/README.md seguem esta lista. */
export const ROTAS = [
  '/',
  '/resumo',
  '/chegada',
  '/base',
  '/leads',
  '/canais/meta',
  '/canais/tiktok',
  '/canais/google',
  '/instagram',
  '/seo-geo',
  '/trafego',
  '/conectores',
  '/usuarios',
  '/diagnostico',
  '/configuracoes',
] as const;

export type Rota = (typeof ROTAS)[number];

/* Âncoras que outras telas usam para abrir uma tela já no bloco certo, com `linkCom`
   (ex.: linkCom('/chegada#custo-por-cliente-novo')). A tela de destino rola até o bloco. */

/** Chegada de clientes: custo por cliente novo por marca e canal (tarefa T1). */
export const ANCORA_DO_CUSTO = 'custo-por-cliente-novo';
/** Base de clientes: a lista com os filtros rápidos (tarefa T5). */
export const ANCORA_DA_LISTA_DA_BASE = 'lista-de-clientes';

/**
 * Telas que ainda leem só os dados de exemplo (o `store` em memória) e não o banco (fase 4). No modo Supabase
 * elas saem do menu e, abertas pelo endereço, dizem onde o número já aparece, em vez de "ligue o conector"
 * (que confunde: o CSP 360 e a Meta já estão ligados). Quando a tela passar a ler uma função `api.*`, sai daqui.
 */
export const TELAS_SEM_BANCO: Readonly<Partial<Record<Rota, { onde: string; para: Rota | null }>>> = {
  '/chegada': {
    onde: 'Os interessados e os clientes novos do CSP 360, com a origem de cada um, já aparecem no Resumo simples.',
    para: '/resumo',
  },
  '/base': {
    onde: 'Os clientes novos e os pedidos de quem já comprava já aparecem no Resumo simples.',
    para: '/resumo',
  },
  '/leads': {
    onde: 'Quantos interessados chegaram por dia e de onde vieram já aparece no Resumo simples.',
    para: '/resumo',
  },
  '/canais/meta': {
    onde: 'O gasto da Meta já aparece na Visão geral, no Resumo simples e, por plataforma, no Instagram.',
    para: '/',
  },
  '/canais/tiktok': { onde: 'O TikTok Ads ainda não está ligado.', para: null },
  '/canais/google': { onde: 'O Google Ads ainda não está ligado.', para: null },
  '/trafego': { onde: 'Fica para quando o Claude passar a propor ações nas contas de anúncio.', para: null },
  '/conectores': {
    onde: 'Cada tela mostra no topo quando foi a última atualização da fonte dela.',
    para: null,
  },
  '/usuarios': {
    onde: 'Os acessos continuam sendo criados com o convite pelo SQL Editor do Supabase.',
    para: null,
  },
};

export function telaSemBanco(pathname: string) {
  return TELAS_SEM_BANCO[pathname.replace(/\/+$/, '') as Rota] ?? null;
}
