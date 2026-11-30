import { describe, expect, it } from 'vitest';
import type { MesDoResumo, OrigemNoMes } from '../../data/queries/mes-a-mes-api';
import { formatoDaMetrica, linhasDaComparacao, metricaDaUrl, semValor } from './Canais';

function origem(o: Partial<OrigemNoMes> & Pick<OrigemNoMes, 'origem'>): OrigemNoMes {
  return {
    interessados: 0,
    clientesNovos: 0,
    clientesDeAnuncio: 0,
    investimento: null,
    custoPorClienteNovo: null,
    pedidos: 0,
    valorDosPedidos: 0,
    retorno: null,
    peloErp: { compradores: 0, clientesNovos: 0, valor: 0 },
    ...o,
  };
}

const MES = {
  site: {
    visitas: 100,
    porCanal: [
      { canal: 'organic_search', visitas: 60 },
      { canal: 'ai_assistant', visitas: 5 },
      { canal: 'paid_social', visitas: 30 },
    ],
  },
  porOrigem: [
    origem({ origem: 'organic', interessados: 4, clientesNovos: 1, valorDosPedidos: 20000 }),
    origem({
      origem: 'meta',
      interessados: 10,
      clientesNovos: 2,
      valorDosPedidos: 50000,
      investimento: 40000,
      custoPorClienteNovo: 20000,
    }),
  ],
} as unknown as MesDoResumo;

describe('comparar canais', () => {
  it('junta visitas do GA4 e origem do CRM; gasto e custo só nos pagos; sem leitura fica nulo', () => {
    const linhas = linhasDaComparacao(MES);
    expect(linhas.map((l) => l.rotulo)).toEqual(['Google (SEO)', 'IA (GEO)', 'Site direto', 'Anúncio Insta']);
    expect(linhas[0]).toMatchObject({
      visitas: 60,
      interessados: 4,
      clientes: 1,
      vendas: 20000,
      gasto: null,
      custo: null,
    });
    expect(linhas[1]).toMatchObject({ visitas: 5, interessados: 0, clientes: 0 });
    expect(linhas[2]).toMatchObject({ visitas: 0 });
    expect(linhas[3]).toMatchObject({ visitas: 30, clientes: 2, gasto: 40000, custo: 20000 });
    const semLeitura = linhasDaComparacao({ ...MES, site: null, porOrigem: null });
    expect(semLeitura[0]).toMatchObject({ visitas: null, clientes: null });
  });

  it('a venda feita direto no ERP soma em clientes e vendas', () => {
    const [, geo] = linhasDaComparacao({
      ...MES,
      porOrigem: [
        origem({
          origem: 'ai_assistant',
          interessados: 9,
          peloErp: { compradores: 2, clientesNovos: 1, valor: 80000 },
        }),
      ],
    });
    expect(geo).toMatchObject({ rotulo: 'IA (GEO)', clientes: 1, vendas: 80000, compraramNoErp: 2 });
  });

  it('Google Ads e TikTok só entram quando tiveram número', () => {
    const com = linhasDaComparacao({
      ...MES,
      porOrigem: [origem({ origem: 'google', investimento: 1000 })],
    });
    expect(com.map((l) => l.rotulo)).toContain('Google Ads');
    expect(com.map((l) => l.rotulo)).not.toContain('TikTok (anúncios)');
  });

  it('métrica da URL, formato e o texto no lugar do número', () => {
    expect(metricaDaUrl('custo')).toBe('custo');
    expect(metricaDaUrl('x')).toBe('clientes');
    expect(formatoDaMetrica('clientes', 3)).toBe('3');
    expect(formatoDaMetrica('vendas', 50000)).toMatch(/^R\$\s500$/);
    const [seo] = linhasDaComparacao(MES);
    expect(semValor(seo!, 'custo')).toBe('Sem anúncio');
    expect(semValor(seo!, 'visitas')).toBe('—');
  });
});
