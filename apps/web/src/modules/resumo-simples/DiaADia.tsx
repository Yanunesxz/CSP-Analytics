/**
 * Dia a dia no Resumo (modo Supabase, decisão 0053): quantos interessados chegaram em cada um dos últimos 14 dias e com
 * quem estão no CRM (vendedora interna, representante ou ninguém), mais os clientes novos, os pedidos e o gasto do dia.
 * O dia escolhido fica em `?dia=`. Os números vêm prontos de `api.kpi_days`: a tela só escreve (decisão 0034).
 *
 * "Com vendedora interna" é o responsável ATUAL do negócio no CRM: o CRM não manda a hora do atendimento, então o
 * número diz "está com uma interna", não "foi atendido". O texto do card diz isso.
 */

import { CalendarDays } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Tabela, Tela, type Coluna } from '../../components/ui';
import { useConsultaDaApi } from '../../data/api';
import { diaADiaDaApi, type DiaDoResumo, type VendedorDoDia } from '../../data/queries/dia-a-dia-api';
import { dataHora, numero, plural, VAZIO } from '../../lib/format';
import type { ApiKpiDays } from '@csp-mkt/shared';
import { nomeDaOrigem } from './MesAMes';
import { reais } from './textos';

const SEM_DADOS = 'Sem dados';

function contagem(valor: number | null): string {
  return valor === null ? VAZIO : numero(valor);
}

/** O apelido que o dono deu, senão o nome no CRM, senão o código. */
export function nomeDoVendedorDoDia(v: VendedorDoDia): string {
  return v.apelido ?? v.nomeNoCrm ?? v.codigo;
}

/** "2 de 4" (ou só o número quando não há base). */
export function parteDoTotal(parte: number | null, total: number | null): string | null {
  if (parte === null || total === null || total === 0) return null;
  return `${numero(parte)} de ${numero(total)}`;
}

/** O dia da URL, se está entre os dias da resposta; senão hoje (o primeiro). */
export function diaEscolhido(dias: DiaDoResumo[], daUrl: string | null): DiaDoResumo | undefined {
  return dias.find((d) => d.chave === daUrl) ?? dias[0];
}

const COLUNAS: Coluna<DiaDoResumo>[] = [
  { chave: 'dia', titulo: 'Dia', ordenavel: false, render: (d) => d.nome },
  {
    chave: 'interessados',
    titulo: 'Interessados',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.interessados),
  },
  {
    chave: 'interna',
    titulo: 'Com interna',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.comInterna),
  },
  {
    chave: 'representante',
    titulo: 'Com representante',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.comRepresentante),
  },
  {
    chave: 'sem',
    titulo: 'Sem vendedor',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.semVendedor),
  },
  {
    chave: 'novos',
    titulo: 'Clientes novos',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.clientesNovos),
  },
  {
    chave: 'pedidos',
    titulo: 'Pedidos enviados',
    numerica: true,
    ordenavel: false,
    render: (d) =>
      d.valorDosPedidos === null ? VAZIO : `${reais(d.valorDosPedidos)} (${contagem(d.pedidos)})`,
  },
  {
    chave: 'gasto',
    titulo: 'Gasto em anúncios',
    numerica: true,
    ordenavel: false,
    render: (d) => (d.investimento === null ? VAZIO : reais(d.investimento)),
  },
];

const TIPO: Record<VendedorDoDia['tipo'], string> = {
  internal_seller: 'Vendedora interna',
  field_rep: 'Representante',
};

function Numero({ titulo, valor, nota }: { titulo: string; valor: string | null; nota: string }) {
  return (
    <div className="yn-card yn-kpi">
      <p className="yn-eyebrow">{titulo}</p>
      {valor === null ? (
        <p className="yn-kpi__value yn-kpi__value--empty">{SEM_DADOS}</p>
      ) : (
        <p className="yn-kpi__value">{valor}</p>
      )}
      <p className="yn-muted m-0 text-sm">{nota}</p>
    </div>
  );
}

function DoDia({ d }: { d: DiaDoResumo }) {
  const deInterna = parteDoTotal(d.comInterna, d.interessados);
  return (
    <>
      <div className="mkt-grid-kpis">
        <Numero
          titulo="Interessados que chegaram"
          valor={d.interessados === null ? null : numero(d.interessados)}
          nota="Leads novos no CRM no dia."
        />
        <Numero
          titulo="Com vendedora interna"
          valor={d.comInterna === null ? null : numero(d.comInterna)}
          nota={deInterna ? `${deInterna} estão com uma interna no CRM.` : 'Responsável atual no CRM.'}
        />
        <Numero
          titulo="Sem vendedor"
          valor={d.semVendedor === null ? null : numero(d.semVendedor)}
          nota={
            d.comRepresentante === null
              ? 'Ninguém responsável no CRM.'
              : `Ninguém responsável no CRM. Com representante: ${numero(d.comRepresentante)}.`
          }
        />
        <Numero
          titulo="Clientes novos"
          valor={d.clientesNovos === null ? null : numero(d.clientesNovos)}
          nota={
            d.pedidos === null || d.valorDosPedidos === null
              ? 'Quem fez o primeiro pedido no dia.'
              : `Pedidos enviados: ${plural(d.pedidos, 'pedido', 'pedidos')}, ${reais(d.valorDosPedidos)}.`
          }
        />
      </div>
      {d.vendedores && d.vendedores.length > 0 ? (
        <div className="grid gap-2">
          <h3>Com quem estão</h3>
          <ol className="yn-ranking">
            {d.vendedores.map((v) => (
              <li key={v.codigo}>
                <span className="grid min-w-0 flex-1">
                  <span className="yn-ranking__name">{nomeDoVendedorDoDia(v)}</span>
                  <span className="yn-muted text-xs">
                    {TIPO[v.tipo]}
                    {(v.apelido ?? v.nomeNoCrm) ? ` · ${v.codigo}` : ''}
                  </span>
                </span>
                <span className="yn-ranking__value">
                  {plural(v.interessados, 'interessado', 'interessados')}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {d.porOrigem && d.porOrigem.length > 0 ? (
        <div className="grid gap-2">
          <h3>De onde vieram</h3>
          <dl className="yn-dl yn-dl--rows">
            {d.porOrigem.map((o) => (
              <div key={o.origem}>
                <dt>{nomeDaOrigem(o.origem)}</dt>
                <dd>{numero(o.interessados)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </>
  );
}

export function DiaADiaDoBanco() {
  const { resultado, recarregar } = useConsultaDaApi(
    'kpi_days',
    diaADiaDaApi,
    (r: ApiKpiDays) => r.updated_at,
  );
  const [params, setParams] = useSearchParams();
  const escolher = (dia: string, hoje: boolean) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (hoje) p.delete('dia');
        else p.set('dia', dia);
        return p;
      },
      { replace: true },
    );
  return (
    <section className="yn-card mkt-stack" aria-labelledby="resumo-dia">
      <div className="grid gap-1">
        <p className="yn-eyebrow">Últimos 14 dias</p>
        <h2 id="resumo-dia">Dia a dia</h2>
      </div>
      <Tela
        resultado={resultado}
        aoTentarDeNovo={recarregar}
        esqueleto="kpis"
        vazio={{
          icone: CalendarDays,
          titulo: 'Nenhum número ainda',
          texto: 'O dia a dia aparece quando o CRM for lido pela primeira vez.',
        }}
      >
        {(r) => {
          const d = diaEscolhido(r.dias, params.get('dia'));
          if (!d) return null;
          return (
            <>
              {r.leituraAntiga ? (
                <div className="yn-alert" data-tone="warning" role="status">
                  <div>
                    <strong className="yn-alert__title">
                      O que chegou depois de {dataHora(r.lidoEm)} ainda não aparece
                    </strong>
                    Foi a última vez que o CRM foi lido. Os números do dia se completam na próxima leitura.
                  </div>
                </div>
              ) : null}
              <div className="yn-field">
                <label className="yn-label" htmlFor="resumo-dia-escolhido">
                  Dia
                </label>
                <select
                  id="resumo-dia-escolhido"
                  className="yn-input"
                  value={d.chave}
                  onChange={(e) => {
                    const escolhido = r.dias.find((x) => x.chave === e.target.value);
                    if (escolhido) escolher(escolhido.chave, escolhido.hoje);
                  }}
                >
                  {r.dias.map((x) => (
                    <option key={x.chave} value={x.chave}>
                      {x.nome}
                      {x.interessados !== null
                        ? ` · ${plural(x.interessados, 'interessado', 'interessados')}`
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
              <DoDia d={d} />
              <details className="yn-as-table">
                <summary>Ver os 14 dias em tabela</summary>
                <Tabela
                  empilhar
                  legenda="Os últimos 14 dias"
                  colunas={COLUNAS}
                  linhas={r.dias}
                  chaveDaLinha={(x) => x.chave}
                  selecionada={(x) => x.chave === d.chave}
                />
              </details>
              <p className="yn-muted m-0 text-xs">
                Interessado é o lead que chegou ao CRM no dia. "Com vendedora interna" é quem está como
                responsável no CRM agora, não a hora do atendimento: o CRM ainda não manda quando cada lead
                foi atendido. O lead do SDR fica com quem tem o negócio que ele virou; antes disso, sem
                vendedor.
              </p>
            </>
          );
        }}
      </Tela>
    </section>
  );
}
