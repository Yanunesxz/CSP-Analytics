/**
 * Faixas de mercado, em três cores, pelas referências de marketing do varejo de moda no Brasil (anúncios de Meta e
 * Google): verde é bom, amarelo é atenção (dá retorno, mas pouco para o que custou) e vermelho é ruim (gastou mais do
 * que ganhou). Sem referência confiável, o número fica sem cor.
 * Para ajustar, mude só os números daqui: a tela e a legenda leem desta lista.
 */

export type TomDeMercado = 'bom' | 'atencao' | 'ruim' | null;

export type IndicadorDeMercado =
  'retorno' | 'custoSobreTicket' | 'interessadosPorVisita' | 'clientesPorInteressado';

interface Faixa {
  /** Bom a partir deste valor (ou até ele, quando `menorEMelhor`). */
  bom: number;
  /** Ruim abaixo deste valor (ou acima dele, quando `menorEMelhor`). */
  ruim: number;
  menorEMelhor: boolean;
  /** A régua em palavras, para a legenda. */
  regua: string;
}

export const FAIXAS_DE_MERCADO: Readonly<Record<IndicadorDeMercado, Faixa>> = {
  // Retorno dos anúncios (R$ de pedido por R$ gasto). Moda no Meta Ads: 3 ou mais é bom; abaixo de 1 gastou mais
  // do que voltou.
  retorno: {
    bom: 3,
    ruim: 1,
    menorEMelhor: false,
    regua: 'verde com R$ 3 ou mais por R$ 1 gasto; amarelo de R$ 1 a R$ 3; vermelho abaixo de R$ 1',
  },
  // Custo do cliente novo dividido pelo valor do 1º pedido dele: até 30% se paga na hora; acima de 100% dá prejuízo.
  custoSobreTicket: {
    bom: 0.3,
    ruim: 1,
    menorEMelhor: true,
    regua: 'verde até 30% do 1º pedido; amarelo até o valor do 1º pedido; vermelho acima dele',
  },
  // Visita do site que vira interessado: varejo de moda converte de 1% a 3%.
  interessadosPorVisita: {
    bom: 0.03,
    ruim: 0.01,
    menorEMelhor: false,
    regua: 'verde com 3 ou mais de cada 100 visitas; amarelo de 1 a 3; vermelho abaixo de 1',
  },
  // Interessado que vira cliente (B2B, com vendedor): 10% é bom; abaixo de 3% o lead está esfriando.
  clientesPorInteressado: {
    bom: 0.1,
    ruim: 0.03,
    menorEMelhor: false,
    regua: 'verde com 10 ou mais de cada 100 interessados; amarelo de 3 a 10; vermelho abaixo de 3',
  },
};

export function tomDeMercado(indicador: IndicadorDeMercado, valor: number | null | undefined): TomDeMercado {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return null;
  const f = FAIXAS_DE_MERCADO[indicador];
  if (f.menorEMelhor) return valor <= f.bom ? 'bom' : valor > f.ruim ? 'ruim' : 'atencao';
  return valor >= f.bom ? 'bom' : valor < f.ruim ? 'ruim' : 'atencao';
}

/** A frase curta que vai embaixo do número: "Bom pelo mercado (...)". Neutro: só a régua. */
export function fraseDeMercado(indicador: IndicadorDeMercado, tom: TomDeMercado): string {
  const regua = FAIXAS_DE_MERCADO[indicador].regua;
  if (tom === 'bom') return `Bom pelo mercado (${regua}).`;
  if (tom === 'atencao') return `Atenção: abaixo do bom pelo mercado (${regua}).`;
  if (tom === 'ruim') return `Ruim pelo mercado (${regua}).`;
  return `Régua do mercado: ${regua}.`;
}

/** O tom de status do padrão (success, warning, danger) para data-tone. */
export function tomDoStatus(tom: TomDeMercado): 'success' | 'warning' | 'danger' | undefined {
  return tom === 'bom' ? 'success' : tom === 'atencao' ? 'warning' : tom === 'ruim' ? 'danger' : undefined;
}

/** Proporção custo ÷ valor do 1º pedido do cliente novo (só para a cor; o número mostrado vem do banco). */
export function custoSobreTicket(
  custoPorClienteNovo: number | null,
  valorDosPedidosDeClientesNovos: number | null,
  pedidosDeClientesNovos: number | null,
): number | null {
  if (custoPorClienteNovo === null || !valorDosPedidosDeClientesNovos || !pedidosDeClientesNovos) return null;
  return custoPorClienteNovo / (valorDosPedidosDeClientesNovos / pedidosDeClientesNovos);
}
