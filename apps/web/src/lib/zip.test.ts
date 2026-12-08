import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { abrirZip, eZip, nomesQueEntram } from './zip';

describe('zip', () => {
  it('só entram PDF, foto e print, sem pasta do Mac, em ordem', () => {
    expect(
      nomesQueEntram([
        'b/boleto 10.pdf',
        '__MACOSX/b/._x.pdf',
        'b/',
        'planilha.xlsx',
        'b/boleto 2.PDF',
        'foto.heic',
        '.DS_Store',
      ]),
    ).toEqual(['b/boleto 2.PDF', 'b/boleto 10.pdf', 'foto.heic']);
  });

  it('reconhece o zip pelo tipo ou pelo nome', () => {
    expect(eZip({ name: 'x.ZIP', type: '' })).toBe(true);
    expect(eZip({ name: 'x', type: 'application/x-zip-compressed' })).toBe(true);
    expect(eZip({ name: 'x.pdf', type: 'application/pdf' })).toBe(false);
  });

  it('abre e devolve cada arquivo com o tipo certo', async () => {
    const bytes = zipSync({
      'lote/a.pdf': strToU8('%PDF-1'),
      'lote/b.jpg': strToU8('jpg'),
      'leia.txt': strToU8('x'),
    });
    const zip = new File([bytes], 'lote.zip', { type: 'application/zip' });
    const arquivos = await abrirZip(zip);
    expect(arquivos.map((f) => [f.name, f.type])).toEqual([
      ['a.pdf', 'application/pdf'],
      ['b.jpg', 'image/jpeg'],
    ]);
  });
});
