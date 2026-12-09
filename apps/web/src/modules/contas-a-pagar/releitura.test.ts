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
        desconto: null,
        mudancas: [],
      },
    );
  });

  it('acha o desconto impresso da conta em aberto sem desconto (decisão 0073)', () => {
    const b = boleto({ beneficiario: 'Braspress', valor: 102142 });
    const a = ajusteDaReleitura(b, {
      ...VAZIOS,
      beneficiario: 'Braspress',
      valor: '1.021,42',
      desconto: '167,10',
    });
    expect(a.desconto).toBe(16710);
    expect(a.mudancas).toHaveLength(1);
    expect(a.mudancas[0]).toMatch(/^Desconto: R\$\s167,10$/);
    // Já tem desconto, está paga, ou o desconto passa do valor: não mexe.
    expect(
      ajusteDaReleitura({ ...b, desconto: 100 }, { ...VAZIOS, beneficiario: 'Braspress', desconto: '167,10' })
        .desconto,
    ).toBeNull();
    expect(
      ajusteDaReleitura(
        { ...b, pagamento: 'paid' },
        { ...VAZIOS, beneficiario: 'Braspress', desconto: '167,10' },
      ).desconto,
    ).toBeNull();
    expect(
      ajusteDaReleitura(b, { ...VAZIOS, beneficiario: 'Braspress', desconto: '2.000,00' }).desconto,
    ).toBeNull();
  });
});

describe('ligar todos os comprovantes (decisões 0065 e 0071)', () => {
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
  type Cand = { id: string; nota: number };
  const c = (x: {
    recebedor?: string | null;
    valor?: number | null;
    pagoEm?: string | null;
    candidatos?: Cand[];
  }) => ({
    recebedor: null,
    valor: null,
    pagoEm: null,
    ...x,
    candidatos: (x.candidatos ?? []).map((k) => ({
      ...k,
      codigo: k.id,
      empresa: 'cs' as const,
      beneficiario: null,
      vencimento: null,
      valor: null,
    })),
  });

  it('primeiro o código de pagamento (decisão 0071)', () => {
    expect(
      boletoParaOComprovante(
        c({ recebedor: 'Outro nome', valor: 1, candidatos: [{ id: 'c', nota: 3 }] }),
        abertos,
      ),
    ).toMatchObject({ boleto: { id: 'c' }, motivo: 'código' });
  });

  it('depois valor e nome juntos, com o nome cortado do banco', () => {
    expect(boletoParaOComprovante(c({ recebedor: 'AVIAMENTOS SAO', valor: 7000 }), abertos)).toMatchObject({
      boleto: { id: 'b' },
      motivo: 'valor e nome',
    });
  });

  it('só o valor ou só o nome não liga (pedido do dono)', () => {
    expect(boletoParaOComprovante(c({ recebedor: 'Fulano', valor: 9900 }), abertos)).toBeNull();
    expect(boletoParaOComprovante(c({ valor: 9900 }), abertos)).toBeNull();
    expect(boletoParaOComprovante(c({ recebedor: 'Transportes Rapido' }), abertos)).toBeNull();
    expect(boletoParaOComprovante(c({ recebedor: 'Aviamentos Sao Jose', valor: 5200 }), abertos)).toBeNull();
    // O único candidato do banco só pelo valor também não.
    expect(
      boletoParaOComprovante(c({ valor: 9900, candidatos: [{ id: 'c', nota: 1 }] }), abertos),
    ).toBeNull();
  });

  it('boleto pago não entra', () => {
    expect(boletoParaOComprovante(c({ recebedor: 'Luz Paulista', valor: 12300 }), abertos)).toBeNull();
  });

  it('comprovante com o valor já descontado acha a conta (decisão 0067)', () => {
    const comDesconto = [boleto({ id: 'z', beneficiario: 'Linhas Sul', valor: 10000, desconto: 500 })];
    expect(boletoParaOComprovante(c({ recebedor: 'LINHAS SUL', valor: 9500 }), comDesconto)).toMatchObject({
      boleto: { id: 'z' },
      motivo: 'valor e nome',
    });
  });

  it('mesmo valor e nome em dois boletos: o de vencimento mais perto do pagamento', () => {
    const dois = [
      boleto({ id: 'x', beneficiario: 'Enel', valor: 3000, vencimento: '2026-11-10' }),
      boleto({ id: 'y', beneficiario: 'Enel', valor: 3000, vencimento: '2026-12-10' }),
    ];
    expect(
      boletoParaOComprovante(c({ recebedor: 'ENEL', valor: 3000, pagoEm: '2026-12-09' }), dois),
    ).toMatchObject({ boleto: { id: 'y' } });
    expect(boletoParaOComprovante(c({ recebedor: 'ENEL', valor: 3000 }), dois)).toBeNull();
  });
});
