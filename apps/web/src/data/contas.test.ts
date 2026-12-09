import { describe, expect, it } from 'vitest';
import { lerBoletoDoTexto } from '@csp-mkt/shared';
import {
  caminhoDoArquivo,
  chaveDoNome,
  nomeConhecido,
  preencherBoleto,
  tipoDoArquivo,
} from './queries/contas';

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

describe('nome do beneficiário que já existe', () => {
  const conhecidos = [
    { nome: 'Francisco Tecidos Ltda', documento: '61695227000193', usos: 3 },
    { nome: 'Enel Distribuição São Paulo', documento: '61695227000194', usos: 2 },
    { nome: 'Oi', documento: null, usos: 1 },
    { nome: 'Aviamentos Souza', documento: null, usos: 1 },
    { nome: 'Aviamentos Silva', documento: null, usos: 1 },
  ];

  it('a chave ignora acento, LTDA e pontuação', () => {
    expect(chaveDoNome('Francisco Tecidos LTDA.')).toBe(chaveDoNome('FRANCISCO TECIDOS'));
    expect(chaveDoNome('Distribuição S/A')).toBe('distribuicao');
  });

  it('pelo CNPJ, mesmo com o nome lido errado', () => {
    expect(nomeConhecido('PAGAVEL EM QUALQUER BANCO', '61.695.227/0001-93', conhecidos)?.nome).toBe(
      'Francisco Tecidos Ltda',
    );
    expect(nomeConhecido(null, '61695227000194', conhecidos)?.nome).toBe('Enel Distribuição São Paulo');
  });

  it('pelo nome cortado ou quase igual', () => {
    expect(nomeConhecido('FRANCISCO TEC', null, conhecidos)?.nome).toBe('Francisco Tecidos Ltda');
    expect(nomeConhecido('Fransisco Tecidos', null, conhecidos)?.nome).toBe('Francisco Tecidos Ltda');
    expect(nomeConhecido('ENEL DISTRIBUICAO SAO PAULO', null, conhecidos)?.nome).toBe(
      'Enel Distribuição São Paulo',
    );
  });

  it('nada parecido, empate ou outro CNPJ: fica o lido', () => {
    expect(nomeConhecido('Transportadora Rápida', null, conhecidos)).toBeNull();
    expect(nomeConhecido('Aviamentos', null, conhecidos)).toBeNull();
    expect(nomeConhecido('Oito', null, conhecidos)).toBeNull();
    expect(nomeConhecido('Francisco Tecidos', '11222333000181', conhecidos)).toBeNull();
  });
});
