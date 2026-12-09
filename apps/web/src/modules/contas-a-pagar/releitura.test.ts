import { describe, expect, it } from 'vitest';
import { boletoParaOComprovante, type Boleto } from '../../data/queries/contas';
import { VAZIOS } from './CamposDoBoleto';
import { ajusteDaReleitura } from './releitura';

function boleto(x: Partial<Boleto>): Boleto {
  return {
    id: 'b1',
    codigo: 'BOL-0001',
    empresa: 'cs',
    categoria: null,
    beneficiario: null,
    documento: null,
    descricao: null,
    competencia: null,
    vencimento: null,
    valor: null,
    linha: null,
    arquivo: 'boletos/x.pdf',
    nomeDoArquivo: null,
    pagamento: 'pending',
    pagoEm: null,
    valorPago: null,
    sistema: 'to_define',
    observacoes: null,
    atualizadoEm: '2026-12-09T12:00:00Z',
    vencido: false,
    comprovante: null,
    arquivoDoComprovante: null,
    pendencias: [],
    agendadoEm: null,
    forma: 'boleto',
    codigoPix: null,
    desconto: 0,
    obsDoDesconto: null,
    ...x,
  };
}

describe('reler uma conta (decisão 0065)', () => {
  it('troca o nome lido, preenche só o que está em branco e guarda o código Pix', () => {
    const b = boleto({ beneficiario: 'FRANSCI', valor: 1000, forma: 'pix' });
    const a = ajusteDaReleitura(b, {
      ...VAZIOS,
      beneficiario: 'Francisco Aviamentos',
      documento: '12.345.678/0001-90',
      valor: '20,00',
      vencimento: '2026-12-20',
      codigoPix: 'financeiro@exemplo.com',
    });
    expect(a.p).toEqual({
      beneficiary: 'Francisco Aviamentos',
      beneficiary_doc: '12345678000190',
      due_on: '2026-12-20',
    });
    expect(a.pix).toBe('financeiro@exemplo.com');
    expect(a.mudancas).toContain('Código Pix');
  });

  it('sem nada novo, não muda nada', () => {
    const b = boleto({ beneficiario: 'Francisco Aviamentos', valor: 1000 });
    expect(ajusteDaReleitura(b, { ...VAZIOS, beneficiario: 'FRANCISCO AVIAMENTOS', valor: '10,00' })).toEqual(
      {
        p: {},
        pix: null,
        mudancas: [],
      },
    );
  });
});

describe('ligar todos os comprovantes (decisão 0065)', () => {
  const abertos = [
    boleto({
      id: 'a',
      codigo: 'BOL-1',
      beneficiario: 'Aviamentos São José',
      valor: 5000,
      vencimento: '2026-12-10',
    }),
    boleto({
      id: 'b',
      codigo: 'BOL-2',
      beneficiario: 'Aviamentos São José',
      valor: 7000,
      vencimento: '2026-12-20',
    }),
    boleto({
      id: 'c',
      codigo: 'BOL-3',
      beneficiario: 'Transportes Rápido',
      valor: 9900,
      vencimento: '2026-12-15',
    }),
    boleto({ id: 'd', codigo: 'BOL-4', beneficiario: 'Luz Paulista', valor: 12300, pagamento: 'paid' }),
  ];
  const c = (x: { recebedor?: string | null; valor?: number | null; pagoEm?: string | null }) => ({
    recebedor: null,
    valor: null,
    pagoEm: null,
    candidatos: [],
    ...x,
  });

  it('nome e valor primeiro, com o nome cortado do banco', () => {
    expect(boletoParaOComprovante(c({ recebedor: 'AVIAMENTOS SAO', valor: 7000 }), abertos)).toMatchObject({
      boleto: { id: 'b' },
      motivo: 'nome e valor',
    });
  });

  it('só o nome: o de valor mais perto, até 20%', () => {
    expect(
      boletoParaOComprovante(c({ recebedor: 'Aviamentos Sao Jose', valor: 5200 }), abertos),
    ).toMatchObject({
      boleto: { id: 'a' },
      motivo: 'nome',
    });
    expect(boletoParaOComprovante(c({ recebedor: 'Transportes Rapido' }), abertos)).toMatchObject({
      boleto: { id: 'c' },
      motivo: 'nome',
    });
    // Dois do mesmo nome e nenhum valor perto: fica para a pessoa.
    expect(boletoParaOComprovante(c({ recebedor: 'Aviamentos Sao Jose', valor: 100 }), abertos)).toBeNull();
  });

  it('sem nome, pelo valor; boleto pago não entra', () => {
    expect(boletoParaOComprovante(c({ recebedor: 'Fulano', valor: 9900 }), abertos)).toMatchObject({
      boleto: { id: 'c' },
      motivo: 'valor',
    });
    expect(boletoParaOComprovante(c({ valor: 12300 }), abertos)).toBeNull();
  });

  it('comprovante com o valor já descontado acha a conta (decisão 0067)', () => {
    const comDesconto = [boleto({ id: 'z', beneficiario: 'Linhas Sul', valor: 10000, desconto: 500 })];
    expect(boletoParaOComprovante(c({ valor: 9500 }), comDesconto)).toMatchObject({
      boleto: { id: 'z' },
      motivo: 'valor',
    });
  });

  it('mesmo valor em dois boletos: o de vencimento mais perto do pagamento', () => {
    const dois = [
      boleto({ id: 'x', valor: 3000, vencimento: '2026-11-10' }),
      boleto({ id: 'y', valor: 3000, vencimento: '2026-12-10' }),
    ];
    expect(boletoParaOComprovante(c({ valor: 3000, pagoEm: '2026-12-09' }), dois)).toMatchObject({
      boleto: { id: 'y' },
    });
    expect(boletoParaOComprovante(c({ valor: 3000 }), dois)).toBeNull();
  });
});
