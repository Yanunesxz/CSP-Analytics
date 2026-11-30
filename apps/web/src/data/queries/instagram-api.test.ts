import type { ApiKpiInstagram } from '@csp-mkt/shared';
import { describe, expect, it } from 'vitest';
import { FILTROS_PADRAO } from '../../lib/url-state';
import { painelInstagramDaApi } from './instagram-api';

const AGORA = new Date('2026-11-20T13:00:00Z');
const NULO = { current: null, previous: null, variation: null };

const RESPOSTA: ApiKpiInstagram = {
  period: {
    start_on: '2026-11-14',
    end_on: '2026-11-20',
    compared_through_on: '2026-11-18',
    previous_start_on: '2026-11-07',
    previous_end_on: '2026-11-11',
    days: 7,
  },
  coverage: { instagram: true, ads: true },
  has_data: true,
  profiles: [
    {
      brand: 'cs',
      covered: true,
      username: 'corposensual',
      followers: 1030,
      followers_change: { current: 30, previous: 0, variation: null },
      reach_sum: { current: 1000, previous: 0, variation: null },
      views: { current: 2700, previous: 0, variation: null },
      interactions: { current: 110, previous: 0, variation: null },
      interaction_rate: { current: 0.11, previous: null, variation: null },
      saves: { current: 4, previous: 0, variation: null },
      posts_count: 1,
    },
    {
      brand: 'plumene',
      covered: false,
      username: null,
      followers: null,
      followers_change: NULO,
      reach_sum: NULO,
      views: NULO,
      interactions: NULO,
      interaction_rate: NULO,
      saves: NULO,
      posts_count: null,
    },
  ],
  daily: [
    { brand: 'cs', metric_on: '2026-11-14', followers: 1010, reach: 400 },
    { brand: 'cs', metric_on: '2026-11-15', followers: null, reach: 500 },
  ],
  posts: [
    {
      brand: 'cs',
      external_id: '1801',
      media_type: 'reel',
      published_at: '2026-11-15T15:00:00Z',
      caption_excerpt: null,
      permalink: null,
      reach: 200,
      views: null,
      likes: 20,
      comments: null,
      saves: 4,
      shares: 0,
      interactions: 50,
      interaction_rate: 0.25,
    },
  ],
  posts_total: 1,
  ads: {
    covered: true,
    investment: { current: 10000, previous: null, variation: null },
    instagram_investment: { current: 7000, previous: null, variation: null },
    instagram_share: 0.7,
    by_placement: [
      {
        publisher_platform: 'instagram',
        investment: { current: 7000, previous: null, variation: null },
        impressions: 100,
        clicks: 3,
        share: 0.7,
      },
    ],
    complete_through_on: '2026-11-19',
  },
  source: {
    last_success_at: '2026-11-20T12:00:00Z',
    complete_through_on: '2026-11-18',
    covered: true,
    status: 'ok',
  },
};

describe('painelInstagramDaApi', () => {
  it('troca os nomes do banco pelos da tela, sem fazer conta', () => {
    const p = painelInstagramDaApi(RESPOSTA, { ...FILTROS_PADRAO, periodo: '7d' }, AGORA);
    expect(p.temDados).toBe(true);
    expect(p.intervalo.rotuloAnterior).toBe('vs. 07/11 a 11/11');
    expect(p.perfis[0]).toMatchObject({
      marca: 'cs',
      seguidores: 1030,
      alcance: { atual: 1000, anterior: 0, variacao: null },
      impressoes: { atual: 2700 },
      engajamento: { atual: 110 },
      posts: 1,
    });
    expect(p.perfis[0]?.seguidoresPorDia).toEqual([
      { x: '2026-11-14', y: 1010 },
      { x: '2026-11-15', y: null },
    ]);
    expect(p.perfis[1]).toMatchObject({ marca: 'plumene', seguidores: null, alcance: { atual: null } });
    expect(p.perfis[1]?.alcancePorDia).toEqual([]);
    expect(p.posts[0]).toMatchObject({ id: '1801', caption: 'Sem legenda', comments: 0, engajamento: 50 });
    expect(p.conector).toEqual({ status: 'ok', lastSyncAt: '2026-11-20T12:00:00Z' });
  });

  it('traz o investimento da Meta por plataforma de veiculação', () => {
    const p = painelInstagramDaApi(RESPOSTA, FILTROS_PADRAO, AGORA);
    expect(p.anuncios).toMatchObject({
      coberto: true,
      investimentoInstagram: { atual: 7000 },
      parteInstagram: 0.7,
      porPlataforma: [{ plataforma: 'instagram', impressoes: 100, cliques: 3, parte: 0.7 }],
    });
  });
});
