// api.kpi_instagram (docs/dados/metricas.md, seções 4.8 e 6.6; decisão 0049): perfil, série, posts e o gasto da Meta
// por plataforma de veiculação; o alcance do Instagram na api.kpi_overview (VG9); e a gravação do gasto por plataforma
// pelo worker (ingest.replace_placement_day).
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Sessao, abrirBanco, aplicarFixture, caso, postgres, servico, usuario } from '../apoio/banco';
import { DONO, SEM_PERFIL } from '../apoio/usuarios';

const PERFIL = '00000000-0000-4000-8000-0000000008a1';
const MIDIA = '00000000-0000-4000-8000-0000000008b1';
const CONTA = '00000000-0000-4000-8000-0000000008c1';

type Metrica = { current: number | null; previous: number | null; variation: number | null };
interface Perfil {
  brand: string;
  covered: boolean;
  username: string | null;
  followers: number | null;
  followers_change: Metrica;
  reach_sum: Metrica;
  views: Metrica;
  interactions: Metrica;
  interaction_rate: Metrica;
  saves: Metrica;
  posts_count: number | null;
}
interface Resposta {
  has_data: boolean;
  coverage: { instagram: boolean; ads: boolean };
  profiles: Perfil[];
  daily: { brand: string; metric_on: string; followers: number | null; reach: number | null }[];
  posts: { external_id: string; reach: number; interactions: number; interaction_rate: number }[];
  posts_total: number;
  ads: {
    covered: boolean;
    investment: Metrica;
    instagram_investment: Metrica;
    instagram_share: number | null;
    by_placement: { publisher_platform: string; investment: Metrica; share: number | null }[];
  };
  source: { status: string; covered: boolean };
}

let db: PGlite;

beforeAll(async () => {
  db = await abrirBanco();
  await aplicarFixture(db, 'usuarios');
});

afterAll(async () => {
  await db.close();
});

/**
 * Hoje é 20/11/2026, 10 h em São Paulo. O perfil da Corpo Sensual tem dias em 05, 14, 15 e 19/11 (o Instagram fecha o
 * dia em anteontem: 18/11). O post de 15/11 tem dois retratos; vale o mais recente.
 */
async function prepararInstagram(s: Sessao, opcoes: { comBase?: boolean } = {}): Promise<void> {
  const comBase = opcoes.comBase ?? true;
  await s.exec(`
    insert into test.clock (now_at) values ('2026-11-20 10:00:00-03');
    insert into mkt.ig_accounts (id, brand_id, external_id, username, first_read_at)
    select '${PERFIL}', b.id, '17840000000000099', 'corposensual', ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'}
      from mkt.brands b where b.code = 'cs';
    update mkt.connectors set first_success_at = ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'},
                              last_success_at = ${comBase ? "'2026-11-20 09:00:00-03'" : 'null'}
     where code = 'instagram';
    insert into mkt.ig_account_daily (ig_account_id, brand_id, metric_on, followers_count, reach, views,
                                      total_interactions, fetched_at)
    select g.id, g.brand_id, v.dia::date, v.seg, v.alcance, v.vis, v.inter, now()
      from mkt.ig_accounts g,
           (values ('2026-11-05', 1000, 300, 900, 30),
                   ('2026-11-14', 1010, 400, 1000, 40),
                   ('2026-11-15', null, 500, 1500, 60),
                   ('2026-11-19', 1030, 100, 200, 10)) as v(dia, seg, alcance, vis, inter)
     where g.id = '${PERFIL}';
    insert into mkt.ig_media (id, ig_account_id, brand_id, external_id, media_type, published_at, caption_excerpt)
    select '${MIDIA}', g.id, g.brand_id, '18000000000000099', 'reel', '2026-11-15 12:00:00-03', 'Coleção nova'
      from mkt.ig_accounts g where g.id = '${PERFIL}';
    insert into mkt.ig_media_daily (ig_media_id, brand_id, captured_on, reach, views, likes, comments, saves, shares,
                                    total_interactions, fetched_at)
    select m.id, m.brand_id, v.dia::date, v.alcance, 0, 0, 0, v.salvos, 0, v.inter, now()
      from mkt.ig_media m, (values ('2026-11-16', 100, 1, 10), ('2026-11-19', 200, 4, 50)) as v(dia, alcance, salvos, inter)
     where m.id = '${MIDIA}';`);
}

async function kpi(s: Sessao, filtros: Record<string, unknown>): Promise<Resposta> {
  return s.valor<Resposta>('select api.kpi_instagram($1::jsonb)', [JSON.stringify(filtros)]);
}

describe('api.kpi_instagram: perfil', () => {
  it('soma alcance, visualizações e interações dos dias; seguidores pelo último não nulo; post pelo último retrato', async () => {
    await caso(db, postgres, async (s) => {
      await prepararInstagram(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { brand: 'cs', period: 'last_7_days' });

      expect(r.has_data).toBe(true);
      expect(r.coverage).toEqual({ instagram: true, ads: false });
      expect(r.profiles).toHaveLength(1);
      const p = r.profiles[0]!;
      expect(p.username).toBe('corposensual');
      // 14 a 20/11; completo até 18/11, contra 07 a 11/11 (nada lá).
      expect(p.reach_sum).toEqual({ current: 1000, previous: 0, variation: null });
      expect(p.views.current).toBe(2700);
      expect(p.interactions.current).toBe(110);
      expect(p.interaction_rate.current).toBe(0.11);
      expect(p.followers).toBe(1030);
      // 1030 − o último antes do período (1000, de 05/11).
      expect(p.followers_change.current).toBe(30);
      expect(p.saves.current).toBe(4);
      expect(p.posts_count).toBe(1);

      expect(r.daily.find((d) => d.metric_on === '2026-11-15')).toEqual({
        brand: 'cs',
        metric_on: '2026-11-15',
        followers: null,
        reach: 500,
      });
      expect(r.daily.find((d) => d.metric_on === '2026-11-16')?.reach).toBeNull();
      expect(r.posts_total).toBe(1);
      expect(r.posts[0]).toMatchObject({ external_id: '18000000000000099', reach: 200, interactions: 50 });
      expect(r.posts[0]?.interaction_rate).toBe(0.25);
      expect(r.source.status).toBe('ok');
    });
  });

  it('em "As duas", a marca sem perfil lido vem com números nulos; sem nenhum perfil lido, tudo "Sem dados"', async () => {
    await caso(db, postgres, async (s) => {
      await prepararInstagram(s);
      await s.como(usuario(DONO));
      const r = await kpi(s, { period: 'last_7_days' });
      expect(r.profiles.map((p) => [p.brand, p.covered])).toEqual([
        ['cs', true],
        ['plumene', false],
      ]);
      expect(r.profiles[1]?.reach_sum.current).toBeNull();
    });
    await caso(db, postgres, async (s) => {
      await prepararInstagram(s, { comBase: false });
      await s.como(usuario(DONO));
      const r = await kpi(s, { brand: 'cs', period: 'last_7_days' });
      expect(r.has_data).toBe(false);
      expect(r.profiles[0]?.reach_sum.current).toBeNull();
      expect(r.posts).toEqual([]);
    });
  });

  it('sem perfil ativo é KPI-403', async () => {
    await caso(db, usuario(SEM_PERFIL), async (s) => {
      await s.erro('PT403', `select api.kpi_instagram('{}')`);
    });
  });
});

describe('Visão geral: alcance do Instagram (VG9)', () => {
  it('a api.kpi_overview traz o alcance somado dos dias e ainda devolve o resto', async () => {
    await caso(db, postgres, async (s) => {
      await prepararInstagram(s);
      await s.como(usuario(DONO));
      const r = await s.valor<{
        has_data: boolean;
        instagram_reach_sum: Metrica;
        coverage: Record<string, boolean>;
        investment: Metrica;
      }>(`select api.kpi_overview('{"brand": "cs", "period": "last_7_days"}')`);
      expect(r.instagram_reach_sum.current).toBe(1000);
      expect(r.coverage.instagram).toBe(true);
      expect(r.has_data).toBe(true);
      expect(r.investment.current).toBeNull();
    });
  });
});

describe('Anúncios por plataforma de veiculação (decisão 0049)', () => {
  it('o worker troca o dia da conta e a tela mostra quanto da Meta foi para o Instagram', async () => {
    await caso(db, postgres, async (s) => {
      await prepararInstagram(s);
      await s.exec(`
        insert into mkt.ad_accounts (id, brand_id, platform, source, external_id, name, first_read_at)
        select '${CONTA}', b.id, 'meta', 'meta_ads', '900000000000555', 'Conta CS', '2026-11-20 09:00:00-03'
          from mkt.brands b where b.code = 'cs';
        update mkt.connectors set first_success_at = '2026-11-20 09:00:00-03', last_success_at = now()
         where code = 'meta';`);
      await s.como(servico('mkt_worker'));
      const rodada = await s.valor<string>(
        `select ingest.start_run('meta', 'ads_backfill', 'backfill')::text`,
      );
      const linha = (dia: string, pp: string, gasto: number) => ({
        kind: 'ad_placement_daily',
        source: 'meta_ads',
        brand: 'cs',
        key: { account_external_id: '900000000000555', metric_on: dia, publisher_platform: pp },
        values: { spend_cents: gasto, impressions: 100, clicks: 3 },
        fetched_at: '2026-11-20T12:00:00Z',
      });
      const trocar = (dia: string, linhas: unknown[]) =>
        s.linhas(
          `select item, code from ingest.replace_placement_day($1, '900000000000555', $2::date, $3::jsonb)
            where is_refused`,
          [rodada, dia, JSON.stringify(linhas)],
        );
      expect(
        await trocar('2026-11-19', [
          linha('2026-11-19', 'instagram', 7000),
          linha('2026-11-19', 'facebook', 3000),
          linha('2026-11-19', 'audience_network', 500),
        ]),
      ).toEqual([]);
      // A releitura do dia sem a audience_network apaga a linha dela.
      expect(
        await trocar('2026-11-19', [
          linha('2026-11-19', 'instagram', 7000),
          linha('2026-11-19', 'facebook', 3000),
        ]),
      ).toEqual([]);
      // Linha de outro dia recusa o lote.
      await s.erro(
        'PT422',
        `select * from ingest.replace_placement_day($1, '900000000000555', '2026-11-18', $2::jsonb)`,
        [rodada, JSON.stringify([linha('2026-11-19', 'instagram', 1)])],
      );
      await s.valor(`select (ingest.finish_run($1, 'succeeded')).status::text`, [rodada]);

      await s.como(usuario(DONO));
      const r = await kpi(s, { brand: 'cs', period: 'last_7_days' });
      expect(r.coverage.ads).toBe(true);
      expect(r.ads.investment.current).toBe(10000);
      expect(r.ads.instagram_investment.current).toBe(7000);
      expect(r.ads.instagram_share).toBe(0.7);
      expect(r.ads.by_placement.map((p) => [p.publisher_platform, p.investment.current])).toEqual([
        ['instagram', 7000],
        ['facebook', 3000],
      ]);
    });
  });

  it('só o worker grava', async () => {
    await caso(db, usuario(DONO), async (s) => {
      await s.erro(
        ['PT403', '42501'],
        `select * from ingest.replace_placement_day(gen_random_uuid(), '1', current_date, '[]')`,
      );
    });
  });
});
