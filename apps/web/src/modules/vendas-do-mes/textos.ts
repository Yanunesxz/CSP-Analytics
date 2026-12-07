/** As palavras da tela "Vendas do mês". Puras, com teste em `textos.test.ts`. */

import { rotuloMarca, type Brand } from '@csp-mkt/shared';

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** `2026-12` → "dezembro de 2026" (sem fuso: o mês é do calendário de São Paulo). */
export function nomeDoMes(mes: string): string {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  return `${MESES[m - 1] ?? mes} de ${ano}`;
}

/** `2026-12-05` → "05/12". */
export function diaDaVenda(dia: string): string {
  const [, m, d] = dia.split('-');
  return `${d}/${m}`;
}

/** O aviso do faturado que veio da lista do Control (decisão 0054). */
export function textoDoControl(marcas: readonly Brand[], mes: string): string {
  const nomes = marcas.map((m) => rotuloMarca(m)).join(' e ');
  return `Em ${nomeDoMes(mes)}, o faturado da ${nomes} vem da lista "Por Faturamento" do Control: cada linha é uma nota, no dia da nota, sem cliente nem vendedor.`;
}
