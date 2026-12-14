/**
 * "Por empresa" no Resumo do Contas a Pagar (decisão 0088, pedido do dono em 14/12: "separe melhor por fábrica" e
 * uma visão da Plumene para o sócio "vigiar as contas"). Um card por empresa, a Plumene primeiro: pago no mês (com o
 * que veio das planilhas dos meses anteriores), em aberto, vencidas, a vencer em 7 dias, as categorias do mês e os
 * últimos 12 meses. Vem de `api.ap_overview`; o sócio de uma empresa só recebe a dele do banco.
 */

import { Eye, Factory } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rotulo, type CategoriaDeConta, type EmpresaDeConta } from '@csp-mkt/shared';
import { AsTable, Tabela } from '../../components/ui';
import { dinheiro, plural } from '../../lib/format';
import { nomeDoMes } from '../vendas-do-mes/textos';
import { chamar } from './acoes';

interface EmpresaDaApi {
  company: EmpresaDeConta;
  paid_cents: number;
  paid_bills: number;
  history_cents: number;
  open_cents: number;
  open_bills: number;
  overdue_cents: number;
  overdue_bills: number;
  next_7_cents: number;
  next_7_bills: number;
  scheduled_bills: number;
  by_category: { category: CategoriaDeConta; paid_cents: number; paid_bills: number }[];
  months: { month: string; paid_cents: number }[];
}

export interface RespostaPorEmpresa {
  month: string;
  companies: EmpresaDaApi[];
}

export interface Empresa {
  empresa: EmpresaDeConta;
  pago: number;
  contasPagas: number;
  dasPlanilhas: number;
  emAberto: number;
  contasEmAberto: number;
  vencidas: number;
  contasVencidas: number;
  proximos7: number;
  contasProximos7: number;
  agendadas: number;
  categorias: { categoria: CategoriaDeConta; pago: number }[];
  /** Do mais antigo ao mais novo, para o gráfico ler da esquerda para a direita. */
  meses: { mes: string; pago: number }[];
}

export function empresasDaApi(r: RespostaPorEmpresa): Empresa[] {
  return r.companies.map((c) => ({
    empresa: c.company,
    pago: c.paid_cents,
    contasPagas: c.paid_bills,
    dasPlanilhas: c.history_cents,
    emAberto: c.open_cents,
    contasEmAberto: c.open_bills,
    vencidas: c.overdue_cents,
    contasVencidas: c.overdue_bills,
    proximos7: c.next_7_cents,
    contasProximos7: c.next_7_bills,
    agendadas: c.scheduled_bills,
    categorias: c.by_category.map((x) => ({ categoria: x.category, pago: x.paid_cents })),
    meses: [...c.months].reverse().map((m) => ({ mes: m.month, pago: m.paid_cents })),
  }));
}

/** A frase do card que pede atenção: vencidas primeiro, depois o que vence na semana. */
export function alertaDaEmpresa(e: Empresa): { tom: 'danger' | 'warning' | null; texto: string } {
  if (e.contasVencidas > 0)
    return {
      tom: 'danger',
      texto: `${plural(e.contasVencidas, 'conta vencida', 'contas vencidas')} sem pagar: ${dinheiro(e.vencidas)}.`,
    };
  if (e.contasProximos7 > 0)
    return {
      tom: 'warning',
      texto: `${plural(e.contasProximos7, 'conta vence', 'contas vencem')} nos próximos 7 dias: ${dinheiro(e.proximos7)}.`,
    };
  return { tom: null, texto: 'Nada vencido nem vencendo nos próximos 7 dias.' };
}

export function PorEmpresa({
  mes,
  empresa,
  exemplo,
  aoEscolher,
}: {
  mes: string;
  empresa: EmpresaDeConta | null;
  exemplo: RespostaPorEmpresa | null;
  aoEscolher: (e: EmpresaDeConta) => void;
}) {
  const [leitura, setLeitura] = useState<{ chave: string; empresas: Empresa[] | null } | null>(null);
  const chave = `${mes}#${empresa ?? ''}`;

  useEffect(() => {
    if (exemplo) {
      setLeitura({ chave, empresas: empresasDaApi(exemplo) });
      return;
    }
    let vivo = true;
    const filtros: Record<string, string> = { month: mes };
    if (empresa) filtros.company = empresa;
    void chamar<RespostaPorEmpresa>('ap_overview', { p_filters: filtros }).then((r) => {
      if (vivo) setLeitura({ chave, empresas: r.ok ? empresasDaApi(r.dados) : null });
    });
    return () => {
      vivo = false;
    };
  }, [chave, mes, empresa, exemplo]);

  if (!leitura || leitura.chave !== chave)
    return (
      <section className="yn-card mkt-stack" aria-busy="true" aria-label="Por empresa">
        <div className="yn-skeleton" style={{ width: '40%' }} />
        <div className="yn-skeleton" />
      </section>
    );
  if (!leitura.empresas)
    return (
      <section className="yn-card" role="alert">
        <p className="yn-muted text-sm">Não deu para carregar o resumo por empresa. Abra a aba de novo.</p>
      </section>
    );

  const empresas = leitura.empresas;
  return (
    <section className="mkt-stack" aria-labelledby="contas-empresas">
      <h2 id="contas-empresas">Por empresa em {nomeDoMes(mes)}</h2>
      <div className="mkt-contas-empresas">
        {empresas.map((e) => (
          <CartaoDaEmpresa
            key={e.empresa}
            e={e}
            aoVerSo={empresas.length > 1 ? () => aoEscolher(e.empresa) : null}
          />
        ))}
      </div>

      <section className="yn-card mkt-stack" aria-labelledby="contas-empresa-categoria">
        <h2 id="contas-empresa-categoria">Pago por empresa e categoria</h2>
        <Tabela
          colunas={[
            {
              chave: 'empresa',
              titulo: 'Empresa',
              valor: (l: LinhaDeCategoria) => rotulo('apCompany', l.empresa),
            },
            { chave: 'categoria', titulo: 'Categoria', valor: (l) => rotulo('apCategory', l.categoria) },
            {
              chave: 'pago',
              titulo: 'Pago',
              numerica: true,
              valor: (l) => l.pago,
              render: (l) => dinheiro(l.pago),
            },
          ]}
          linhas={linhasDeCategoria(empresas)}
          chaveDaLinha={(l) => `${l.empresa}-${l.categoria}`}
          empilhar
          legenda={`Pago por empresa e categoria em ${nomeDoMes(mes)}`}
        />
      </section>

      <section className="yn-card mkt-stack" aria-labelledby="contas-meses-empresas">
        <h2 id="contas-meses-empresas">Pago nos últimos 12 meses, por empresa</h2>
        <p className="yn-muted text-sm">Contas pagas no sistema mais as planilhas dos meses anteriores.</p>
        <Tabela
          colunas={[
            { chave: 'mes', titulo: 'Mês', valor: (m: LinhaDoMes) => m.mes, render: (m) => nomeDoMes(m.mes) },
            ...empresas.map((e) => ({
              chave: e.empresa,
              titulo: rotulo('apCompany', e.empresa),
              numerica: true,
              valor: (m: LinhaDoMes) => m.porEmpresa[e.empresa] ?? 0,
              render: (m: LinhaDoMes) => dinheiro(m.porEmpresa[e.empresa] ?? 0),
            })),
          ]}
          linhas={linhasDosMeses(empresas)}
          chaveDaLinha={(m) => m.mes}
          empilhar
          legenda="Pago por mês e por empresa"
        />
      </section>
    </section>
  );
}

interface LinhaDeCategoria {
  empresa: EmpresaDeConta;
  categoria: CategoriaDeConta;
  pago: number;
}

/** Uma linha por empresa e categoria do mês, na ordem dos cards. */
export function linhasDeCategoria(empresas: Empresa[]): LinhaDeCategoria[] {
  return empresas.flatMap((e) =>
    e.categorias.map((c) => ({ empresa: e.empresa, categoria: c.categoria, pago: c.pago })),
  );
}

interface LinhaDoMes {
  mes: string;
  porEmpresa: Partial<Record<EmpresaDeConta, number>>;
}

/** Os 12 meses, do mais novo ao mais antigo, com o pago de cada empresa (o valor vem do banco, sem somar). */
export function linhasDosMeses(empresas: Empresa[]): LinhaDoMes[] {
  const meses = new Map<string, LinhaDoMes>();
  for (const e of empresas)
    for (const m of e.meses) {
      const linha = meses.get(m.mes) ?? { mes: m.mes, porEmpresa: {} };
      linha.porEmpresa[e.empresa] = m.pago;
      meses.set(m.mes, linha);
    }
  return [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes));
}

function CartaoDaEmpresa({ e, aoVerSo }: { e: Empresa; aoVerSo: (() => void) | null }) {
  const nome = rotulo('apCompany', e.empresa);
  const alerta = alertaDaEmpresa(e);
  const tetoCategoria = Math.max(1, ...e.categorias.map((c) => c.pago));
  const tetoMes = Math.max(1, ...e.meses.map((m) => m.pago));
  return (
    <article className="yn-card mkt-stack" aria-label={nome}>
      <div className="mkt-linha-titulo">
        <h3>
          <Factory size={16} strokeWidth={1.75} aria-hidden /> {nome}
        </h3>
        {aoVerSo ? (
          <button type="button" className="yn-btn yn-btn--ghost yn-btn--sm" onClick={aoVerSo}>
            <Eye size={16} strokeWidth={1.75} aria-hidden />
            Ver só a {nome}
          </button>
        ) : null}
      </div>

      <dl className="yn-dl">
        <div>
          <dt>Pago no mês</dt>
          <dd className="mkt-valor-grande">{dinheiro(e.pago)}</dd>
          <dd className="yn-muted text-xs">
            {plural(e.contasPagas, 'conta', 'contas')} no sistema
            {e.dasPlanilhas ? ` + ${dinheiro(e.dasPlanilhas)} das planilhas` : ''}
          </dd>
        </div>
        <div>
          <dt>Em aberto até o fim do mês</dt>
          <dd className="mkt-valor-grande">{dinheiro(e.emAberto)}</dd>
          <dd className="yn-muted text-xs">
            {plural(e.contasEmAberto, 'conta', 'contas')}
            {e.agendadas ? `, ${plural(e.agendadas, 'agendada', 'agendadas')}` : ''}
          </dd>
        </div>
      </dl>

      <p className={alerta.tom ? 'text-sm mkt-tom' : 'text-sm yn-muted'} data-tone={alerta.tom ?? undefined}>
        {alerta.texto}
      </p>

      {e.categorias.length ? (
        <ul className="yn-bars" aria-label={`Pago por categoria, ${nome}`}>
          {e.categorias.map((c) => (
            <li
              key={c.categoria}
              className="yn-bars__row"
              style={{ ['--value' as string]: (c.pago / tetoCategoria) * 100 }}
            >
              <span className="yn-bars__label">{rotulo('apCategory', c.categoria)}</span>
              <span className="yn-bars__track">
                <span className="yn-bars__fill" />
              </span>
              <span className="yn-bars__value">{dinheiro(c.pago)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="yn-muted text-sm">Nada pago neste mês.</p>
      )}

      <div>
        <p className="yn-eyebrow">Pago nos últimos 12 meses</p>
        <div className="yn-columns" style={{ ['--chart-height' as string]: '72px' }} aria-hidden>
          {e.meses.map((m) => (
            <div
              key={m.mes}
              className="yn-columns__col"
              style={{ ['--value' as string]: (m.pago / tetoMes) * 100 }}
              title={`${nomeDoMes(m.mes)}: ${dinheiro(m.pago)}`}
            >
              <span className="yn-columns__bar" />
              <span>{m.mes.slice(5)}</span>
            </div>
          ))}
        </div>
      </div>
      <AsTable
        legenda={`Pago por mês, ${nome}`}
        colunas={['Mês', 'Pago']}
        linhas={[...e.meses].reverse().map((m) => [nomeDoMes(m.mes), dinheiro(m.pago)])}
      />
    </article>
  );
}
