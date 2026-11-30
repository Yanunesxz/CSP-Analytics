/**
 * O painel do Instagram a partir de `api.kpi_instagram` (modo Supabase). Pura, com teste em `instagram-api.test.ts`:
 * só muda o formato (nomes, a série por marca), nunca soma, conta ou divide (decisão 0034; o banco faz a conta).
 *
 * Alcance é a soma do alcance de cada dia; "Impressões" vira as visualizações e "Engajamento", as interações
 * (decisão 0033). O bloco de anúncios traz o investimento da Meta por plataforma de veiculação (decisão 0048).
 */

import type { ApiKpiInstagram, Brand } from '@csp-mkt/shared';
import type { Filtros } from '../../lib/url-state';
import type { PainelInstagram, PerfilInstagram, PontoDiario, PostInstagram } from './instagram';
import { intervaloDaApi, metricaDaApi } from './seo-geo-api';

function seriesPorMarca(daily: ApiKpiInstagram['daily']) {
  const seguidores = new Map<Brand, PontoDiario[]>();
  const alcance = new Map<Brand, PontoDiario[]>();
  for (const d of daily) {
    if (!seguidores.has(d.brand)) seguidores.set(d.brand, []);
    if (!alcance.has(d.brand)) alcance.set(d.brand, []);
    seguidores.get(d.brand)!.push({ x: d.metric_on, y: d.followers });
    alcance.get(d.brand)!.push({ x: d.metric_on, y: d.reach });
  }
  return { seguidores, alcance };
}

export function painelInstagramDaApi(
  r: ApiKpiInstagram,
  filtros: Filtros,
  agora: Date = new Date(),
): PainelInstagram {
  const series = seriesPorMarca(r.daily);

  const perfis = r.profiles.map((p): PerfilInstagram => ({
    marca: p.brand,
    seguidores: p.followers,
    variacaoSeguidores: metricaDaApi(p.followers_change),
    alcance: metricaDaApi(p.reach_sum),
    impressoes: metricaDaApi(p.views),
    engajamento: metricaDaApi(p.interactions),
    taxaEngajamento: metricaDaApi(p.interaction_rate),
    salvos: metricaDaApi(p.saves),
    posts: p.posts_count,
    seguidoresPorDia: series.seguidores.get(p.brand) ?? [],
    alcancePorDia: series.alcance.get(p.brand) ?? [],
  }));

  // O retrato do post traz cada número; o que a API não devolveu vem nulo e aparece como 0 na tabela.
  const posts = r.posts.map((p): PostInstagram => ({
    id: p.external_id,
    brandId: p.brand,
    publishedAt: p.published_at,
    type: p.media_type,
    caption: p.caption_excerpt ?? 'Sem legenda',
    reach: p.reach ?? 0,
    likes: p.likes ?? 0,
    comments: p.comments ?? 0,
    saves: p.saves ?? 0,
    engajamento: p.interactions ?? 0,
    taxaEngajamento: p.interaction_rate,
  }));

  return {
    intervalo: intervaloDaApi(r, filtros, agora),
    perfis,
    posts,
    temDados: r.coverage.instagram,
    conector: { status: r.source.status, lastSyncAt: r.source.last_success_at },
    anuncios: {
      coberto: r.ads.covered,
      investimento: metricaDaApi(r.ads.investment),
      investimentoInstagram: metricaDaApi(r.ads.instagram_investment),
      parteInstagram: r.ads.instagram_share,
      porPlataforma: r.ads.by_placement.map((p) => ({
        plataforma: p.publisher_platform,
        investimento: metricaDaApi(p.investment),
        impressoes: p.impressions,
        cliques: p.clicks,
        parte: p.share,
      })),
    },
  };
}
