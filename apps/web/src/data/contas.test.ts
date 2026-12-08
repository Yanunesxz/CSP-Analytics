import { describe, expect, it } from 'vitest';
import { lerBoletoDoTexto } from '@csp-mkt/shared';
import { caminhoDoArquivo, preencherBoleto, tipoDoArquivo } from './queries/contas';

describe('tipo do arquivo do contas a pagar', () => {
  it('aceita PDF, foto e print, pelo tipo ou pelo nome', () => {
    expect(tipoDoArquivo({ name: 'boleto.pdf', type: 'application/pdf' })).toEqual({
      extensao: 'pdf',
      foto: false,
    });
    expect(tipoDoArquivo({ name: 'IMG_1.JPEG', type: '' })).toEqual({ extensao: 'jpg', foto: true });
    expect(tipoDoArquivo({ name: 'print', type: 'image/png' })).toEqual({ extensao: 'png', foto: true });
    expect(tipoDoArquivo({ name: 'foto.heic', type: '' })).toEqual({ extensao: 'heic', foto: true });
  });

  it('recusa o resto', () => {
    expect(tipoDoArquivo({ name: 'planilha.xlsx', type: 'application/vnd.ms-excel' })).toBeNull();
  });

  it('o caminho leva a extensão do arquivo', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    expect(caminhoDoArquivo('boletos', new Date('2026-12-08T12:00:00-03:00'), id, 'jpg')).toBe(
      `boletos/2026/12/${id}.jpg`,
    );
  });
});

describe('preencher o boleto sozinho', () => {
  const lido = { ...lerBoletoDoTexto('nada'), beneficiario: 'Fornecedor X', vencimento: '2026-12-19' };

  it('a categoria que o dono já deu vence a da IA; a da IA vence a palavra do nome', () => {
    expect(
      preencherBoleto(lido, { categoria: 'trims', empresa: 'cs' }, { categoria: 'freight', descricao: null }),
    ).toMatchObject({
      categoria: 'trims',
      empresa: 'cs',
      competencia: '2026-12',
      descricao: 'Aviamentos · Fornecedor X',
    });
    expect(
      preencherBoleto(lido, null, { categoria: 'freight', descricao: 'Frete de dezembro' }),
    ).toMatchObject({
      categoria: 'freight',
      descricao: 'Frete de dezembro',
    });
  });

  it('sem nada que diga, fica "A definir" (null), nunca inventado', () => {
    expect(preencherBoleto(lido, null)).toMatchObject({ categoria: null, empresa: null });
  });
});
