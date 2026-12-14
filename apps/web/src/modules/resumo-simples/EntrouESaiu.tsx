/**
 * "Quanto entrou e quanto saiu", no fim do Resumo simples (decisão 0088, pedido do dono em 14/12: "no resumo geral,
 * lá no final, coloque quanto entrou e quanto saiu"). Entrou = o faturado do mês (a mesma regra do "Faturado" do
 * Resumo: a lista do Control no mês lançado, senão o status do app); saiu = as contas pagas no Contas a Pagar mais as
 * planilhas dos meses anteriores. A conta é do banco (`api.ap_in_out`); a tela só escreve. Só aparece para quem vê
 * o Contas a Pagar (dono e sócio).
 */

import { rotulo, type EmpresaDeConta } from '@csp-mkt/shared';
import { Tabela, Tela } from '../../components/ui';
import { useConsultaDaApi } from '../../data/api';
import { dinheiro } from '../../lib/format';
import { nomeDoMes } from '../vendas-do-mes/textos';

interface RespostaEntrouESaiu {
  has_data: boolean;
  updated_at: string | null;
  months: {
    month: string;
    is_partial: boolean;
    in_cents: number;
    out_cents: number;
    balance_cents: number;
    out_by_company: { company: EmpresaDeConta; out_cents: number }[];
  }[];
}

export interface MesEntrouESaiu {
  mes: string;
  parcial: boolean;
  entrou: number;
  saiu: number;
  diferenca: number;
  saiuPorEmpresa: { empresa: EmpresaDeConta; saiu: number }[];
}

export function entrouESaiuDaApi(r: RespostaEntrouESaiu): MesEntrouESaiu[] {
  return r.months.map((m) => ({
    mes: m.month,
    parcial: m.is_partial,
    entrou: m.in_cents,
    saiu: m.out_cents,
    diferenca: m.balance_cents,
    saiuPorEmpresa: m.out_by_company.map((c) => ({ empresa: c.company, saiu: c.out_cents })),
  }));
}

/** "Sobrou R$ 10,00" / "Faltou R$ 10,00" / "Empatou". */
export function textoDaDiferenca(centavos: number): string {
  if (centavos > 0) return `Sobrou ${dinheiro(centavos)}`;
  if (centavos < 0) return `Faltou ${dinheiro(-centavos)}`;
  return 'Empatou';
}

function tomDaDiferenca(centavos: number): 'success' | 'danger' | undefined {
  return centavos > 0 ? 'success' : centavos < 0 ? 'danger' : undefined;
}

export function EntrouESaiu() {
  const { resultado, recarregar } = useConsultaDaApi(
    'ap_in_out',
    (r: RespostaEntrouESaiu) => entrouESaiuDaApi(r),
    (r: RespostaEntrouESaiu) => r.updated_at,
  );
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-entrou-saiu">
      <h2 id="resumo-entrou-saiu">Quanto entrou e quanto saiu</h2>
      <p className="yn-muted text-sm">
        Entrou é o faturado do mês (pela nota do Control, quando a lista do mês foi lançada). Saiu é o que foi pago
        no Contas a Pagar, mais as planilhas dos meses anteriores.
      </p>
      <Tela
        resultado={resultado}
        aoTentarDeNovo={recarregar}
        vazio={{ titulo: 'Nada para mostrar ainda', texto: 'O faturado e as contas pagas aparecem aqui.' }}
      >
        {(meses) => {
          const atual = meses[0];
          return (
            <>
              {atual ? (
                <div className="mkt-grid-kpis">
                  <div className="yn-card yn-kpi">
                    <p className="yn-eyebrow">Entrou em {nomeDoMes(atual.mes)}</p>
                    <p className="yn-kpi__value">{dinheiro(atual.entrou)}</p>
                    <p className="yn-muted text-sm">Faturado{atual.parcial ? ', até hoje' : ''}.</p>
                  </div>
                  <div className="yn-card yn-kpi">
                    <p className="yn-eyebrow">Saiu em {nomeDoMes(atual.mes)}</p>
                    <p className="yn-kpi__value">{dinheiro(atual.saiu)}</p>
                    <p className="yn-muted text-sm">
                      {atual.saiuPorEmpresa.length
                        ? atual.saiuPorEmpresa
                            .map((e) => `${rotulo('apCompany', e.empresa)} ${dinheiro(e.saiu)}`)
                            .join(' · ')
                        : 'Nenhuma conta paga no mês.'}
                    </p>
                  </div>
                  <div className="yn-card yn-kpi">
                    <p className="yn-eyebrow">Diferença</p>
                    <p className="yn-kpi__value mkt-tom" data-tone={tomDaDiferenca(atual.diferenca)}>
                      {textoDaDiferenca(atual.diferenca)}
                    </p>
                    <p className="yn-muted text-sm">Entrou menos saiu.</p>
                  </div>
                </div>
              ) : null}
              <Tabela
                colunas={[
                  {
                    chave: 'mes',
                    titulo: 'Mês',
                    valor: (m: MesEntrouESaiu) => m.mes,
                    render: (m) => `${nomeDoMes(m.mes)}${m.parcial ? ' (até hoje)' : ''}`,
                  },
                  {
                    chave: 'entrou',
                    titulo: 'Entrou',
                    numerica: true,
                    valor: (m) => m.entrou,
                    render: (m) => dinheiro(m.entrou),
                  },
                  {
                    chave: 'saiu',
                    titulo: 'Saiu',
                    numerica: true,
                    valor: (m) => m.saiu,
                    render: (m) => dinheiro(m.saiu),
                  },
                  {
                    chave: 'diferenca',
                    titulo: 'Diferença',
                    numerica: true,
                    valor: (m) => m.diferenca,
                    render: (m) => (
                      <span className="mkt-tom" data-tone={tomDaDiferenca(m.diferenca)}>
                        {textoDaDiferenca(m.diferenca)}
                      </span>
                    ),
                  },
                ]}
                linhas={meses}
                chaveDaLinha={(m) => m.mes}
                empilhar
                legenda="Quanto entrou e quanto saiu, mês a mês"
              />
            </>
          );
        }}
      </Tela>
    </section>
  );
}
