/**
 * Dia a dia no Resumo (modo Supabase, decisão 0053): quantos interessados chegaram em cada um dos últimos 14 dias e
 * quantos estão com as vendedoras internas no CRM (o dono quer só as internas: representante e sem vendedor ficam fora
 * da tela), mais os clientes novos, os pedidos e o gasto do dia.
 * O dia escolhido fica em `?dia=`. Os números vêm prontos de `api.kpi_days`: a tela só escreve (decisão 0034).
 *
 * "Com vendedora interna" é o responsável ATUAL do negócio no CRM. "Atendido" é o lead que a equipe procurou depois
 * que ele chegou: WhatsApp enviado ou ligação, e-mail, reunião ou cadência registrada no negócio (decisão 0087).
 */

import { CalendarDays } from 'lucide-react';
import { useRef, useState } from 'react';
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

/** Minutos até o 1º contato em texto curto: "40 min", "2 h 10 min", "1 dia e 3 h". */
export function tempoAte(minutos: number): string {
  if (minutos < 60) return `${numero(Math.max(minutos, 0))} min`;
  if (minutos < 24 * 60) {
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    return m === 0 ? `${h} h` : `${h} h ${m} min`;
  }
  const d = Math.floor(minutos / (24 * 60));
  const h = Math.floor((minutos % (24 * 60)) / 60);
  return `${plural(d, 'dia', 'dias')}${h > 0 ? ` e ${h} h` : ''}`;
}

/** "Recebeu 3 leads · 2 atendidos" (ou só "Recebeu 3 leads" quando o contato ainda não foi lido). */
export function leadsDoVendedor(v: VendedorDoDia): string {
  const recebeu = `Recebeu ${plural(v.interessados, 'lead', 'leads')}`;
  if (v.atendidos === null || v.interessados === 0) return recebeu;
  return `${recebeu} · ${plural(v.atendidos, 'atendido', 'atendidos')}`;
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
    chave: 'atendidos',
    titulo: 'Atendidos',
    numerica: true,
    ordenavel: false,
    render: (d) => contagem(d.atendidos),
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

/** Só as vendedoras internas, na ordem do banco (quem vendeu mais primeiro; todas, mesmo com zero). */
export function internasDoDia(d: DiaDoResumo): VendedorDoDia[] {
  return (d.vendedores ?? []).filter((v) => v.tipo === 'internal_seller');
}

/** Os representantes com lead ou pedido enviado no dia, quem vendeu mais primeiro. */
export function representantesDoDia(d: DiaDoResumo): VendedorDoDia[] {
  return (d.vendedores ?? []).filter((v) => v.tipo === 'field_rep');
}

/** "Vendeu 2 pedidos · R$ 450" ou "Sem venda" (venda = pedido enviado). */
export function vendaDoDia(v: VendedorDoDia): string {
  return v.pedidos > 0
    ? `Vendeu ${plural(v.pedidos, 'pedido', 'pedidos')} · ${reais(v.valorDosPedidos)}`
    : 'Sem venda';
}

function CartaoDoVendedor({ v }: { v: VendedorDoDia }) {
  return (
    <li className="yn-card mkt-vendedor-do-dia">
      <p className="m-0 font-semibold">{nomeDoVendedorDoDia(v)}</p>
      <p className="yn-muted m-0 text-sm">{leadsDoVendedor(v)}</p>
      <span className="yn-badge justify-self-start" data-tone={v.pedidos > 0 ? 'success' : undefined}>
        {vendaDoDia(v)}
      </span>
    </li>
  );
}

type Pagina = 'internas' | 'representantes';

/**
 * Quem atendeu e quem vendeu no dia: as internas numa página e, arrastando para o lado (ou pelo seletor, para quem
 * não arrasta), os representantes. Venda é pedido enviado no dia, pelo vendedor do app no pedido.
 */
function QuemAtendeuEVendeu({ d }: { d: DiaDoResumo }) {
  const trilho = useRef<HTMLDivElement>(null);
  const [pagina, setPagina] = useState<Pagina>('internas');
  if (d.vendedores === null) return null;
  const paginas: Array<{ pagina: Pagina; titulo: string; lista: VendedorDoDia[]; vazio: string }> = [
    {
      pagina: 'internas',
      titulo: 'Internas',
      lista: internasDoDia(d),
      vazio: 'Nenhuma vendedora interna ativa no CRM.',
    },
    {
      pagina: 'representantes',
      titulo: 'Representantes',
      lista: representantesDoDia(d),
      vazio: 'Nenhum representante recebeu lead ou vendeu neste dia.',
    },
  ];
  const ir = (proxima: Pagina) => {
    setPagina(proxima);
    const el = trilho.current;
    if (el) el.scrollTo({ left: proxima === 'internas' ? 0 : el.scrollWidth, behavior: 'smooth' });
  };
  const aoRolar = () => {
    const el = trilho.current;
    if (!el) return;
    setPagina(el.scrollLeft > el.clientWidth / 2 ? 'representantes' : 'internas');
  };
  return (
    <div className="grid gap-3">
      <h3>Quem recebeu lead e quem vendeu</h3>
      <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="Vendedores">
        {paginas.map((p) => (
          <button
            key={p.pagina}
            type="button"
            aria-pressed={pagina === p.pagina}
            onClick={() => ir(p.pagina)}
          >
            {p.titulo}
          </button>
        ))}
      </div>
      <div className="mkt-arrastar" ref={trilho} onScroll={aoRolar}>
        {paginas.map((p) => (
          <section key={p.pagina} className="mkt-arrastar__pagina" aria-label={p.titulo}>
            {p.lista.length === 0 ? (
              <p className="yn-muted m-0 text-sm">{p.vazio}</p>
            ) : (
              <ul className="mkt-vendedores-do-dia">
                {p.lista.map((v) => (
                  <CartaoDoVendedor key={v.codigo} v={v} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      <p className="yn-muted m-0 text-xs">
        Arraste para o lado para ver os representantes. Venda é pedido enviado.
      </p>
    </div>
  );
}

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

function notaDosAtendidos(d: DiaDoResumo): string {
  if (d.atendidos === null) return 'O CRM ainda não mandou os contatos da equipe.';
  const parte = parteDoTotal(d.atendidos, d.interessados);
  if (!parte) return 'Leads que a equipe procurou depois que chegaram.';
  const tempo =
    d.minutosAte1oContato === null ? '' : ` 1º contato em ${tempoAte(d.minutosAte1oContato)} (mediana).`;
  return `${parte} procurados pela equipe depois que chegaram.${tempo}`;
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
          titulo="Atendidos"
          valor={d.atendidos === null ? null : numero(d.atendidos)}
          nota={notaDosAtendidos(d)}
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
      <QuemAtendeuEVendeu d={d} />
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
              ) : r.lidoEm ? (
                <p className="yn-muted text-sm">
                  CRM lido em {dataHora(r.lidoEm)}. Próxima leitura às {r.proximaLeitura}.
                </p>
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
                responsável no CRM agora. Atendido é o lead que alguém da equipe procurou depois que ele
                chegou: WhatsApp enviado pelo número conectado ao CRM, ou ligação, e-mail, reunião ou
                tentativa de cadência registrada no negócio. WhatsApp mandado de número fora do CRM não
                aparece. O lead do SDR conta para a interna que tem o negócio que ele virou.
              </p>
            </>
          );
        }}
      </Tela>
    </section>
  );
}
