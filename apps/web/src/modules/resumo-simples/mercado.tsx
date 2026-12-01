/**
 * Verde, amarelo e vermelho pela régua de mercado (lib/mercado.ts) nos números do Resumo. O texto embaixo diz a cor
 * em palavras e a régua usada: a cor nunca fala sozinha.
 */

import type { MesDoResumo, NumerosDoMes } from '../../data/queries/mes-a-mes-api';
import {
  custoSobreTicket,
  FAIXAS_DE_MERCADO,
  fraseDeMercado,
  tomDeMercado,
  tomDoStatus,
  type IndicadorDeMercado,
  type TomDeMercado,
} from '../../lib/mercado';

export interface Regua {
  indicador: IndicadorDeMercado;
  tom: TomDeMercado;
  status: 'success' | 'warning' | 'danger' | undefined;
}

function regua(indicador: IndicadorDeMercado, valor: number | null): Regua | null {
  const tom = tomDeMercado(indicador, valor);
  return tom === null ? null : { indicador, tom, status: tomDoStatus(tom) };
}

/** Só os números com régua de mercado ganham cor; contagem e valor puro dependem do tamanho do negócio. */
export function tomDoNumeroDoMes(m: MesDoResumo, chave: keyof NumerosDoMes): Regua | null {
  if (chave === 'custoPorClienteNovo')
    return regua(
      'custoSobreTicket',
      custoSobreTicket(m.custoPorClienteNovo, m.valorDosPedidosDeClientesNovos, m.pedidosDeClientesNovos),
    );
  return null;
}

export function reguaDe(indicador: IndicadorDeMercado, valor: number | null): Regua | null {
  return regua(indicador, valor);
}

export function classeDoValor(r: Regua | null): string {
  return r ? 'yn-kpi__value mkt-tom' : 'yn-kpi__value';
}

export function ReguaDeMercado({ regua: r }: { regua: Regua }) {
  const palavra = r.tom === 'bom' ? 'Bom' : r.tom === 'atencao' ? 'Atenção' : 'Ruim';
  return (
    <span className="yn-kpi__delta mkt-tom" data-tone={r.status} title={fraseDeMercado(r.indicador, r.tom)}>
      {`${palavra} pelo mercado: ${FAIXAS_DE_MERCADO[r.indicador].regua}.`}
    </span>
  );
}

/** Um número solto (tabela, ficha) pintado pela régua, com a régua na dica. */
export function ValorDeMercado({
  indicador,
  valor,
  texto,
}: {
  indicador: IndicadorDeMercado;
  valor: number | null;
  texto: string;
}) {
  const r = regua(indicador, valor);
  if (!r) return <>{texto}</>;
  return (
    <span className="mkt-tom" data-tone={r.status} title={fraseDeMercado(indicador, r.tom)}>
      {texto}
    </span>
  );
}
