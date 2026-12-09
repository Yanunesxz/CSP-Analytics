/**
 * O lote de boletos em segundo plano (pedido do dono em 09/12/2026: "demora muito quando seleciona as fotos na
 * galeria... ela selecionar e ficar carregando"): a fila vive fora da tela, então ler e salvar continua quando a
 * pessoa troca de aba, e escolher mais arquivos no meio só aumenta a fila. A tela só mostra o andamento.
 */

import { useSyncExternalStore } from 'react';
import type { Campos } from './CamposDoBoleto';

export type ItemDoLote = {
  arquivo: File;
  estado: 'espera' | 'lendo' | 'salvando' | 'salvo' | 'conferir' | 'repetido' | 'erro';
  texto?: string;
  /** O que foi lido, para "Salvar todos com pendência" sem ler de novo. */
  campos?: Campos;
};

export interface EstadoDoLote {
  lote: ItemDoLote[] | null;
  rodando: boolean;
}

let estado: EstadoDoLote = { lote: null, rodando: false };
const ouvintes = new Set<() => void>();

function avisarOuvintes() {
  for (const o of ouvintes) o();
}

export function estadoDoLote(): EstadoDoLote {
  return estado;
}

export function mudarLote(mudar: (l: ItemDoLote[] | null) => ItemDoLote[] | null) {
  estado = { ...estado, lote: mudar(estado.lote) };
  avisarOuvintes();
}

export function mudarItemDoLote(i: number, item: ItemDoLote) {
  mudarLote((l) => (l ?? []).map((x, j) => (j === i ? item : x)));
}

export function definirRodando(rodando: boolean) {
  estado = { ...estado, rodando };
  avisarOuvintes();
}

export function useLote(): EstadoDoLote {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    estadoDoLote,
    estadoDoLote,
  );
}

/** Quantos já terminaram (salvos, para conferir, repetidos ou com erro). */
export function terminados(lote: readonly ItemDoLote[]): number {
  return lote.filter((x) => !['espera', 'lendo', 'salvando'].includes(x.estado)).length;
}

/**
 * Põe os arquivos na fila e, se nada estiver rodando, roda: `processar(i, item)` trata um por vez, sempre o próximo
 * que espera, até a fila acabar (inclusive os que entraram no meio). `aoTerminar` roda uma vez, no fim.
 */
export async function rodarLote(
  arquivos: File[],
  processar: (i: number, arquivo: File) => Promise<void>,
  aoTerminar: () => void,
): Promise<void> {
  const novos = arquivos.map((arquivo): ItemDoLote => ({ arquivo, estado: 'espera' }));
  if (estado.rodando) {
    mudarLote((l) => [...(l ?? []), ...novos]);
    return;
  }
  mudarLote(() => novos);
  definirRodando(true);
  try {
    for (;;) {
      const i = (estado.lote ?? []).findIndex((x) => x.estado === 'espera');
      if (i < 0) break;
      const item = estado.lote?.[i];
      if (!item) break;
      await processar(i, item.arquivo);
    }
  } finally {
    definirRodando(false);
    aoTerminar();
  }
}
