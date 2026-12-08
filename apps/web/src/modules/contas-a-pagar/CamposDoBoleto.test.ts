import { describe, expect, it } from 'vitest';
import { rotulosDasPendencias } from '../../data/queries/contas';
import { VAZIOS, camposComErro, semErros } from './CamposDoBoleto';

describe('salvar mesmo com pendência', () => {
  it('tira a linha que não fecha (guarda nas observações) e o valor que não se entende', () => {
    const c = { ...VAZIOS, empresa: 'cs' as const, linha: '1234', valor: 'abc', observacoes: 'urgente' };
    const s = semErros({ ...c, linha: '34191090000012345678901234567890116650000152399' });
    expect(camposComErro(s)).toBe(false);
    expect(s.linha).toBe('');
    expect(s.valor).toBe('');
    expect(s.observacoes).toBe(
      'urgente · Linha lida que não confere: 34191090000012345678901234567890116650000152399',
    );
  });

  it('não mexe no que já está certo', () => {
    const c = { ...VAZIOS, empresa: 'cs' as const, valor: '10,50', beneficiario: 'Sabesp' };
    expect(semErros(c)).toEqual(c);
  });

  it('pendências viram rótulos na ordem do banco', () => {
    expect(rotulosDasPendencias(['amount', 'line', 'xyz'])).toEqual(['Sem valor', 'Sem linha digitável']);
  });
});
