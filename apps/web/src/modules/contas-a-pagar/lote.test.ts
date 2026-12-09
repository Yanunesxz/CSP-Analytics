import { describe, expect, it } from 'vitest';
import { estadoDoLote, mudarItemDoLote, rodarLote, terminados } from './lote';

const arquivo = (nome: string) => new File(['x'], nome, { type: 'application/pdf' });

describe('lote em segundo plano', () => {
  it('lê um por vez e o que entra no meio vai para o fim da fila', async () => {
    const vistos: string[] = [];
    let terminou = 0;
    let soltar: () => void = () => undefined;
    const primeiro = new Promise<void>((ok) => (soltar = ok));
    const processar = async (i: number, f: File) => {
      vistos.push(f.name);
      if (f.name === 'a.pdf') await primeiro;
      mudarItemDoLote(i, { arquivo: f, estado: 'salvo' });
    };
    const rodando = rodarLote([arquivo('a.pdf'), arquivo('b.pdf')], processar, () => (terminou += 1));
    expect(estadoDoLote().rodando).toBe(true);
    // Escolheu mais com o lote rodando: só entra na fila.
    await rodarLote([arquivo('c.pdf')], processar, () => (terminou += 1));
    expect(estadoDoLote().lote).toHaveLength(3);
    soltar();
    await rodando;
    expect(vistos).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(terminados(estadoDoLote().lote ?? [])).toBe(3);
    expect(estadoDoLote().rodando).toBe(false);
    expect(terminou).toBe(1);
  });
});
