import { describe, expect, it } from 'vitest';
import {
  categoriaDoSegmento,
  categoriaPorPalavra,
  centavosDoTexto,
  descontoDoTexto,
  juntarBoletoDaIa,
  juntarComprovanteDaIa,
  somaDasNotas,
  codigoPixDoTexto,
  lerBoletoDoTexto,
  lerComprovanteDoTexto,
  lerLinhaDigitavel,
  empresaPeloNome,
  nomeValido,
  linhaDoCodigoBancario,
  linhaDoCodigoDeArrecadacao,
  modulo10,
  modulo11,
  pareceComprovante,
  vencimentoDoFator,
} from './boleto';

const HOJE = new Date('2026-12-08T12:00:00Z');

/** Código de barras bancário (44) com o DV geral certo. */
function codigoBancario(banco: string, fator: string, valor: string, livre: string): string {
  const semDv = `${banco}9${fator}${valor.padStart(10, '0')}${livre}`;
  const dv = modulo11(semDv, 'bancario');
  return `${semDv.slice(0, 4)}${dv}${semDv.slice(4)}`;
}

/** Código de arrecadação (44) com o DV geral certo. */
function codigoArrecadacao(segmento: string, idValor: string, valor: string, resto: string): string {
  const semDv = `8${segmento}${idValor}${valor.padStart(11, '0')}${resto}`;
  const mod10 = idValor === '6' || idValor === '7';
  const dv = mod10 ? modulo10(semDv) : modulo11(semDv, 'arrecadacao');
  return `${semDv.slice(0, 3)}${dv}${semDv.slice(3)}`;
}

describe('dígitos verificadores', () => {
  it('módulo 10 e 11 com exemplos conhecidos', () => {
    expect(modulo10('001905009')).toBe(5);
    expect(modulo11('0019373700000001000500940144816060680935031', 'bancario')).toBe(3);
  });
});

describe('vencimento pelo fator', () => {
  it('fator 0 não tem vencimento', () => {
    expect(vencimentoDoFator(0, HOJE)).toBeNull();
  });
  it('ciclo novo desde 22/02/2025', () => {
    expect(vencimentoDoFator(1000, HOJE)).toBe('2025-02-22');
    expect(vencimentoDoFator(1665, HOJE)).toBe('2026-12-19');
  });
  it('ciclo antigo vale quando é o mais perto da data de referência', () => {
    expect(vencimentoDoFator(1000, new Date('2000-07-01'))).toBe('2000-07-03');
  });
});

describe('linha digitável bancária', () => {
  const codigo = codigoBancario('341', '1665', '152390', '1090000012345678901234567');
  const linha = linhaDoCodigoBancario(codigo);

  it('lê valor, vencimento e banco', () => {
    const lida = lerLinhaDigitavel(linha, HOJE);
    expect(lida).toMatchObject({
      tipo: 'bancario',
      valorCentavos: 152390,
      vencimento: '2026-12-19',
      banco: '341',
      codigoDeBarras: codigo,
    });
  });

  it('aceita a linha com pontos e espaços', () => {
    const formatada = `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21, 26)}.${linha.slice(26, 32)} ${linha.charAt(32)} ${linha.slice(33)}`;
    expect(lerLinhaDigitavel(formatada, HOJE)).toMatchObject({ valorCentavos: 152390 });
  });

  it('recusa dígito trocado e tamanho errado', () => {
    const trocada = linha.slice(0, 12) + ((Number(linha.charAt(12)) + 1) % 10) + linha.slice(13);
    expect(lerLinhaDigitavel(trocada, HOJE)).toBe('digito');
    const valorTrocado = linha.slice(0, 46) + ((Number(linha.charAt(46)) + 1) % 10);
    expect(lerLinhaDigitavel(valorTrocado, HOJE)).toBe('digito');
    expect(lerLinhaDigitavel('123', HOJE)).toBe('tamanho');
  });

  it('valor zero fica sem valor', () => {
    const l = linhaDoCodigoBancario(codigoBancario('237', '1665', '0', '1090000012345678901234567'));
    expect(lerLinhaDigitavel(l, HOJE)).toMatchObject({ valorCentavos: null });
  });
});

describe('linha de arrecadação (água, luz, telefone)', () => {
  it('conta de luz com módulo 10', () => {
    const codigo = codigoArrecadacao('3', '6', '48731', '00380000000000012345678901234');
    const lida = lerLinhaDigitavel(linhaDoCodigoDeArrecadacao(codigo), HOJE);
    expect(lida).toMatchObject({
      tipo: 'arrecadacao',
      valorCentavos: 48731,
      segmento: 'energia_e_gas',
      vencimento: null,
    });
    expect(categoriaDoSegmento(typeof lida === 'string' ? null : lida.segmento)).toBe('electricity');
  });

  it('conta de água com módulo 11', () => {
    const codigo = codigoArrecadacao('2', '8', '9915', '00110000000000099999999123456');
    const lida = lerLinhaDigitavel(linhaDoCodigoDeArrecadacao(codigo), HOJE);
    expect(lida).toMatchObject({ segmento: 'saneamento', valorCentavos: 9915 });
  });

  it('recusa bloco com dígito errado', () => {
    const linha = linhaDoCodigoDeArrecadacao(
      codigoArrecadacao('3', '6', '48731', '00380000000000012345678901234'),
    );
    const errada = linha.slice(0, 11) + ((Number(linha.charAt(11)) + 1) % 10) + linha.slice(12);
    expect(lerLinhaDigitavel(errada, HOJE)).toBe('digito');
  });
});

describe('texto do PDF do boleto', () => {
  const linha = linhaDoCodigoBancario(codigoBancario('341', '1665', '152390', '1090000012345678901234567'));
  const formatada = `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21, 26)}.${linha.slice(26, 32)} ${linha.charAt(32)} ${linha.slice(33)}`;

  it('acha a linha, o beneficiário e o CNPJ', () => {
    const texto = `Banco Itaú\n${formatada}\nBeneficiário\nAVIAMENTOS SAO JOSE LTDA - CNPJ 12.345.678/0001-90\nVencimento 19/12/2026\nValor do documento R$ 1.523,90`;
    expect(lerBoletoDoTexto(texto, HOJE)).toEqual({
      linha: expect.objectContaining({ valorCentavos: 152390 }) as unknown,
      linhaInvalida: false,
      beneficiario: 'AVIAMENTOS SAO JOSE LTDA',
      cnpjDoBeneficiario: '12345678000190',
      cnpjDoPagador: null,
      empresaDoPagador: null,
      vencimento: '2026-12-19',
      valorCentavos: 152390,
      codigoPix: null,
      descontoCentavos: null,
    });
  });

  it('foto lida por OCR: a linha quebrada em duas e com sujeira ainda é achada; o pagador diz a empresa', () => {
    const texto = `Pagador: CORPO SENSUAL LTDA CNPJ 11.222.333/0001-81\n${linha.slice(0, 20)} .;\n ${linha.slice(20, 33)} ${linha.slice(33)}`;
    const lido = lerBoletoDoTexto(texto, HOJE);
    expect(lido.linha?.linha).toBe(linha);
    expect(lido.cnpjDoPagador).toBe('11222333000181');
    expect(lido.empresaDoPagador).toBe('cs');
  });

  it('sem linha, usa o vencimento e o valor do texto', () => {
    const texto = 'Beneficiário: Sabesp\nVencimento: 15/12/2026\nValor a pagar: R$ 99,15';
    expect(lerBoletoDoTexto(texto, HOJE)).toMatchObject({
      linha: null,
      beneficiario: 'Sabesp',
      vencimento: '2026-12-15',
      valorCentavos: 9915,
    });
  });

  it('não inventa: texto vazio fica todo nulo', () => {
    expect(lerBoletoDoTexto('', HOJE)).toEqual({
      linha: null,
      linhaInvalida: false,
      beneficiario: null,
      cnpjDoBeneficiario: null,
      cnpjDoPagador: null,
      empresaDoPagador: null,
      vencimento: null,
      valorCentavos: null,
      codigoPix: null,
      descontoCentavos: null,
    });
  });

  it('lixo da leitura não vira beneficiário: pula para a linha de baixo ou fica em branco', () => {
    expect(
      lerBoletoDoTexto('Nome do Beneficiário/CPF/CNPJ)\n)\nENEL DISTRIBUICAO SAO PAULO', HOJE).beneficiario,
    ).toBe('ENEL DISTRIBUICAO SAO PAULO');
    expect(lerBoletoDoTexto('Beneficiário )\n12.345.678/0001-90', HOJE).beneficiario).toBeNull();
  });

  it('campo vizinho do beneficiário não vira nome', () => {
    const texto =
      'Beneficiário\nAgência / Código do Beneficiário 1234/56789-0\nFRANCISCO TECIDOS LTDA\nNosso número 123';
    expect(lerBoletoDoTexto(texto, HOJE).beneficiario).toBe('FRANCISCO TECIDOS LTDA');
    expect(
      lerBoletoDoTexto('Beneficiário: Local de pagamento: pagável em qualquer banco\nEnel SP', HOJE)
        .beneficiario,
    ).toBe('Enel SP');
  });

  it('a empresa vem do pagador pelo nome', () => {
    const texto = 'Beneficiário: Aviamentos Sao Jose LTDA\nPagador\nPLUMENE INDUSTRIA E COMERCIO LTDA\nRua X';
    expect(lerBoletoDoTexto(texto, HOJE).empresaDoPagador).toBe('plumene');
  });

  it('linha com dígito errado avisa', () => {
    const errada = formatada.replace(/\d$/, (d) => String((Number(d) + 1) % 10));
    expect(lerBoletoDoTexto(errada, HOJE)).toMatchObject({ linha: null, linhaInvalida: true });
  });
});

describe('texto do comprovante Pix', () => {
  it('lê o id, o valor, a data e o recebedor', () => {
    const texto =
      'Comprovante de Pix\nValor: R$ 1.523,90\nData do pagamento: 18/12/2026 10:22\nPara\nAVIAMENTOS SAO JOSE LTDA\nID da transação: E60701190202612181322abcDEF12345';
    expect(lerComprovanteDoTexto(texto, HOJE)).toEqual({
      idPix: 'E60701190202612181322abcDEF12345',
      valorCentavos: 152390,
      pagoEm: '2026-12-18',
      recebedor: 'AVIAMENTOS SAO JOSE LTDA',
      linha: null,
      agendado: false,
    });
  });

  it('comprovante em papel: o código de barras de 44 números vira a linha; valor sem "R$"', () => {
    const codigo = codigoBancario('341', '1665', '152390', '1090000012345678901234567');
    const texto = `COMPROVANTE DE PAGAMENTO DE TITULOS\nCODIGO DE BARRAS\n${codigo}\nVALOR PAGO: 1.523,90\nDATA DO DEBITO: 18/12/2026`;
    expect(lerComprovanteDoTexto(texto, HOJE)).toMatchObject({
      linha: linhaDoCodigoBancario(codigo),
      valorCentavos: 152390,
      pagoEm: '2026-12-18',
    });
    // Um número qualquer de 44 dígitos não vira linha.
    expect(lerComprovanteDoTexto(`Autenticacao\n${'1'.repeat(44)}`, HOJE).linha).toBeNull();
  });

  it('Sicredi: pega o "Valor a Pagar", não o valor do título (abatimento)', () => {
    const texto = [
      'Pagamentos',
      'Data de Vencimento: 11/12/2026',
      'Data de Pagamento: 09/12/2026',
      'Valor do Título: R$ 1.021,42',
      'Valor do Desconto: R$ 0,00',
      'Valor dos Juros/Mora: R$ 0,00',
      'Valor da Multa: R$ 0,00',
      'Valor do Abatimento: R$ 167,10',
      'Valor a Pagar: R$ 854,32',
    ].join('\n');
    expect(lerComprovanteDoTexto(texto, HOJE)).toMatchObject({ valorCentavos: 85432, pagoEm: '2026-12-09' });
    // Tudo numa linha só, como o PDF às vezes junta.
    expect(lerComprovanteDoTexto(texto.replace(/\n/g, ' '), HOJE).valorCentavos).toBe(85432);
    // Sem "a pagar", o valor do título não vence outro "Valor".
    expect(lerComprovanteDoTexto('Valor do documento: R$ 100,00\nValor: R$ 90,00', HOJE).valorCentavos).toBe(
      9000,
    );
  });

  it('agendamento não é pagamento', () => {
    expect(lerComprovanteDoTexto('Pix agendado para 20/12/2026\nValor R$ 10,00', HOJE).agendado).toBe(true);
  });
});

describe('centavosDoTexto', () => {
  it('converte o formato brasileiro', () => {
    expect(centavosDoTexto('1.234,56')).toBe(123456);
    expect(centavosDoTexto('0,00')).toBeNull();
  });
});

describe('categoriaPorPalavra', () => {
  it('reconhece luz, água, telefone, imposto e frete pelo nome', () => {
    expect(categoriaPorPalavra('ENEL DISTRIBUICAO SAO PAULO')).toBe('electricity');
    expect(categoriaPorPalavra('Cia de Saneamento Basico - SABESP')).toBe('water');
    expect(categoriaPorPalavra('Telefonica Brasil S.A. (Vivo)')).toBe('phone_internet');
    expect(categoriaPorPalavra('Documento de Arrecadação do Simples Nacional')).toBe('taxes');
    expect(categoriaPorPalavra('Braspress Transportes Urgentes')).toBe('freight');
  });

  it('não chuta: nome sem pista fica sem categoria', () => {
    expect(categoriaPorPalavra('Fulano de Tal ME')).toBeNull();
    expect(categoriaPorPalavra(null)).toBeNull();
  });
});

describe('leitura da IA como reserva', () => {
  const codigo = codigoBancario('341', '1665', '152390', '1090000012345678901234567');
  const linha = linhaDoCodigoBancario(codigo);
  const vazio = lerBoletoDoTexto('foto borrada', HOJE);
  const ia = {
    linha_digitavel: linha,
    valor_centavos: 999,
    vencimento: '2026-12-31',
    beneficiario: '  Enel   Distribuição ',
    cnpj_beneficiario: '61.695.227/0001-93',
    cnpj_pagador: '123',
    pagador: 'Corpo Sensual Confeccoes Ltda',
    categoria: 'electricity' as const,
    descricao: 'Conta de luz',
  };

  it('a linha que fecha manda no valor e no vencimento, não o que a IA leu', () => {
    expect(juntarBoletoDaIa(vazio, ia, HOJE)).toMatchObject({
      linha: { linha, valorCentavos: 152390 },
      linhaInvalida: false,
      valorCentavos: 152390,
      vencimento: '2026-12-19',
      beneficiario: 'Enel Distribuição',
      cnpjDoBeneficiario: '61695227000193',
      cnpjDoPagador: null,
      empresaDoPagador: 'cs',
    });
  });

  it('beneficiário sem letra que a IA mandou fica em branco', () => {
    expect(juntarBoletoDaIa(vazio, { ...ia, beneficiario: ')' }, HOJE).beneficiario).toBeNull();
  });

  it('linha errada não entra; fica o valor e a data da IA, para conferir', () => {
    const errada = `${linha.slice(0, 40)}${linha.charAt(40) === '1' ? '2' : '1'}${linha.slice(41)}`;
    const r = juntarBoletoDaIa(vazio, { ...ia, linha_digitavel: errada, vencimento: '2026-13-01' }, HOJE);
    expect([r.linha, r.valorCentavos, r.vencimento]).toEqual([null, 999, null]);
  });

  it('não troca o que a leitura grátis já achou', () => {
    const lido = { ...vazio, beneficiario: 'Sabesp', valorCentavos: 100 };
    const r = juntarBoletoDaIa(lido, { ...ia, linha_digitavel: null }, HOJE);
    expect([r.beneficiario, r.valorCentavos]).toEqual(['Sabesp', 100]);
  });

  it('comprovante: completa só o que faltou; agendado de qualquer lado vale', () => {
    const lido = lerComprovanteDoTexto('Comprovante\nValor R$ 50,00', HOJE);
    const r = juntarComprovanteDaIa(
      lido,
      {
        linha_digitavel: null,
        valor_centavos: 7000,
        data_pagamento: '2026-12-07',
        quem_recebeu: 'Fornecedor X',
        id_pix: 'E12345678202612071234abcdefghijk',
        agendado: true,
      },
      HOJE,
    );
    expect(r).toMatchObject({
      valorCentavos: 5000,
      pagoEm: '2026-12-07',
      recebedor: 'Fornecedor X',
      idPix: 'E12345678202612071234abcdefghijk',
      agendado: true,
    });
  });

  it('comprovante lido inteiro pela IA (0081): o valor e a data dela valem mais; sem eles, fica o texto', () => {
    const lido = lerComprovanteDoTexto('Comprovante\nValor R$ 50,00', HOJE);
    const ia = {
      linha_digitavel: null,
      valor_centavos: 561833,
      data_pagamento: '2026-11-22',
      quem_recebeu: 'Manoel',
      id_pix: null,
      agendado: false,
    };
    expect(juntarComprovanteDaIa(lido, ia, HOJE, true)).toMatchObject({
      valorCentavos: 561833,
      pagoEm: '2026-11-22',
    });
    expect(juntarComprovanteDaIa(lido, { ...ia, valor_centavos: null }, HOJE, true).valorCentavos).toBe(5000);
  });
});

describe('nomes', () => {
  it('nomeValido exige letras e tira rótulo e pontuação das pontas', () => {
    expect(nomeValido(')')).toBeNull();
    expect(nomeValido('/CNPJ')).toBeNull();
    expect(nomeValido('Nome / CNPJ')).toBeNull();
    expect(nomeValido(' - Sabesp, ')).toBe('Sabesp');
  });

  it('empresaPeloNome reconhece as 4 empresas e não chuta quando aparece mais de uma', () => {
    expect(empresaPeloNome('CORPO NATURAL COSMETICOS')).toBe('corpo_natural');
    expect(empresaPeloNome('Alune Moda Ltda')).toBe('alune');
    expect(empresaPeloNome('Plumene e Corpo Sensual')).toBeNull();
    expect(empresaPeloNome(null)).toBeNull();
  });
});

describe('Pix do documento (área de Pix)', () => {
  const emv =
    '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406150.005802BR5913FULANO TECIDOS6009SAO PAULO62070503***63041D3D';

  it('acha o copia e cola, mesmo quebrado em linhas', () => {
    expect(codigoPixDoTexto(`Pague com Pix\n${emv.slice(0, 40)}\n${emv.slice(40)}`)).toBe(emv);
  });

  it('acha a chave depois de "Chave Pix"', () => {
    expect(codigoPixDoTexto('Pagamento via PIX\nChave Pix: financeiro@fornecedor.com.br')).toBe(
      'financeiro@fornecedor.com.br',
    );
    expect(codigoPixDoTexto('Chave PIX: 12.345.678/0001-90')).toBe('12345678000190');
    expect(codigoPixDoTexto('PIX: 123e4567-e12b-12d1-a456-426655440000')).toBe(
      '123e4567-e12b-12d1-a456-426655440000',
    );
  });

  it('sem Pix, nulo; boleto com linha não leva código Pix', () => {
    expect(codigoPixDoTexto('Chave de acesso da NF 3519 1234')).toBeNull();
    expect(codigoPixDoTexto('')).toBeNull();
  });
});

describe('pareceComprovante (decisão 0065)', () => {
  it('comprovante de Pix, de transferência e de boleto pago', () => {
    expect(pareceComprovante('Comprovante de Pix\nValor R$ 10,00\nID E60701190202612181322abcDEF12345')).toBe(
      true,
    );
    expect(pareceComprovante('Pix enviado\nE60701190202612181322abcDEF12345')).toBe(true);
    expect(pareceComprovante('COMPROVANTE DE PAGAMENTO DE TITULOS\nVALOR PAGO: 1.523,90')).toBe(true);
    expect(pareceComprovante('Comprovante\nTransferência realizada com sucesso')).toBe(true);
  });

  it('boleto e cobrança Pix não são comprovante', () => {
    expect(
      pareceComprovante('Pagável em qualquer banco\nRecibo do pagador\nComprovante de entrega\nValor pago'),
    ).toBe(false);
    expect(pareceComprovante('Pague com Pix\nChave Pix: financeiro@exemplo.com\nValor R$ 100,00')).toBe(
      false,
    );
    expect(pareceComprovante('')).toBe(false);
    expect(pareceComprovante(null)).toBe(false);
  });
});

describe('descontoDoTexto (decisão 0073)', () => {
  it('fatura em tabela: o valor líquido da linha de baixo', () => {
    const texto =
      'TOTAL BRUTO R$ PESO CRÉDIT SUB-TOTAL ICMS ST ICMS QTD AW DESCONTO VALOR LÍQUIDO R$\n1.021,42 193,66 0,00 1.021,42 0,00 0,00 7 167,10 854,32';
    expect(descontoDoTexto(texto, 102142)).toBe(16710);
  });

  it('valor líquido na mesma linha e desconto escrito', () => {
    expect(descontoDoTexto('Valor líquido: R$ 900,00', 100000)).toBe(10000);
    expect(descontoDoTexto('(-) Desconto/Abatimento R$ 50,00', 100000)).toBe(5000);
    expect(descontoDoTexto('Abatimento: 12,30', 100000)).toBe(1230);
  });

  it('sem desconto, zero ou maior que o valor: null', () => {
    expect(descontoDoTexto('(-) Desconto/Abatimento\nValor do documento 100,00', 10000)).toBeNull();
    expect(descontoDoTexto('Desconto: 0,00', 10000)).toBeNull();
    expect(descontoDoTexto('Desconto: 200,00', 10000)).toBeNull();
    expect(descontoDoTexto('Desconto: 10,00', null)).toBeNull();
  });
});

describe('somaDasNotas (decisão 0084)', () => {
  it('soma as notas de um documento só e lista cada uma', () => {
    const r = somaDasNotas([150000, 230050, 99950]);
    expect(r?.total).toBe(480000);
    expect(r?.nota).toMatch(
      /^3 notas somadas: R\$\s1\.500,00 \+ R\$\s2\.300,50 \+ R\$\s999,50 = R\$\s4\.800,00$/,
    );
  });

  it('uma nota só, nada ou valor inválido: não soma', () => {
    expect(somaDasNotas([150000])).toBeNull();
    expect(somaDasNotas(null)).toBeNull();
    expect(somaDasNotas([150000, -1, 0.5])).toBeNull();
  });
});
