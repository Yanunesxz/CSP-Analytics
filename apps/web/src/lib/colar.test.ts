import { describe, expect, it } from 'vitest';
import { arquivosColados, nomeDoColado } from './colar';

const AGORA = new Date('2026-12-10T11:30:05Z');

describe('colar arquivo', () => {
  it('o print "image.png" ganha nome com a hora e o número', () => {
    const f = nomeDoColado(new File(['x'], 'image.png', { type: 'image/png' }), 1, AGORA);
    expect(f.name).toBe('colado-20261210-113005-2.png');
    expect(f.type).toBe('image/png');
  });

  it('arquivo copiado com nome próprio fica com o nome', () => {
    const f = new File(['x'], 'boleto-enel.pdf', { type: 'application/pdf' });
    expect(nomeDoColado(f, 0, AGORA)).toBe(f);
  });

  it('pega só os arquivos do que foi colado; texto não conta', () => {
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    const dados = {
      items: [
        { kind: 'string', getAsFile: () => null },
        { kind: 'file', getAsFile: () => pdf },
      ],
      files: [],
    } as unknown as DataTransfer;
    expect(arquivosColados(dados, AGORA)).toEqual([pdf]);
    expect(arquivosColados({ items: [], files: [] } as unknown as DataTransfer)).toEqual([]);
    expect(arquivosColados(null)).toEqual([]);
  });
});
