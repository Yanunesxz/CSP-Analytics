/**
 * Vendas do mês (rota /vendas): todos os pedidos de um mês, um por linha, para conferir venda a venda o que o Resumo
 * mostra somado (pedido do dono em 07/12/2026). Filtros no topo, como no Resumo: a marca, o mês (`?mes=AAAA-MM`, o
 * corrente por padrão) e como contar os pedidos (`?pedido=faturado`). Depois os totais do mês, feitos no banco, e a
 * lista, do mais novo ao mais antigo.
 *
 * No modo Supabase tudo vem de `api.kpi_month_sales`; na demonstração, dos pedidos de exemplo do `store`. Do cliente, só o
 * código do CSP 360 (decisão 0006).
 */

import { ShoppingCart } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { rotulo, rotuloMarca } from '@csp-mkt/shared';
import { PageHeader } from '../../components/layout/pagina';
import { Badge, Tabela, Tela, Vazio, type Coluna } from '../../components/ui';
import { useConsultaDaApi, type ConsultaDaApi } from '../../data/api';
import type { Dados } from '../../data/dados';
import { useConsulta } from '../../data/store';
import { vendasDaDemonstracao } from '../../data/queries/vendas-do-mes';
import {
  nomeDoVendedor,
  vendasDaApi,
  type VendaDoMes,
  type VendasDoMes as Vendas,
} from '../../data/queries/vendas-do-mes-api';
import { modoDeAcesso } from '../../lib/auth';
import { dinheiro, numero, plural, VAZIO } from '../../lib/format';
import { useFiltros, type Filtros } from '../../lib/url-state';
import { SeletorDeMarca } from '../resumo-simples/MaisDoMes';
import { SeletorDePedido, useTipoDePedido } from '../resumo-simples/pedido';
import { diaDaVenda, nomeDoMes, textoDoControl } from './textos';

// O modo não muda com a página aberta: a escolha é feita uma vez, fora do componente.
const DO_BANCO = modoDeAcesso() === 'supabase';

/** Quantas linhas aparecem antes do "Mostrar mais". */
const POR_VEZ = 50;

function useMesDaUrl(): string | null {
  const [params] = useSearchParams();
  const mes = params.get('mes');
  return mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : null;
}

function useDoBanco(): ConsultaDaApi<Vendas> {
  const mes = useMesDaUrl();
  const tipo = useTipoDePedido();
  const extras = useMemo(() => {
    const e: Record<string, string> = {};
    if (mes) e.month = mes;
    if (tipo === 'faturado') e.order_kind = 'invoiced';
    return e;
  }, [mes, tipo]);
  return useConsultaDaApi('kpi_month_sales', vendasDaApi, (r) => r.updated_at, extras);
}

function useDaDemonstracao(): ConsultaDaApi<Vendas> {
  const mes = useMesDaUrl();
  const tipo = useTipoDePedido();
  const consulta = useCallback(
    (dados: Dados, filtros: Filtros, agora: Date) => vendasDaDemonstracao(dados, filtros, agora, mes, tipo),
    [mes, tipo],
  );
  return { resultado: useConsulta(consulta), recarregar: () => undefined };
}

const useVendas = DO_BANCO ? useDoBanco : useDaDemonstracao;

function SeletorDeMes({ meses, atual }: { meses: string[]; atual: string }) {
  const [, setParams] = useSearchParams();
  const escolher = (mes: string) =>
    setParams(
      (p) => {
        const novo = new URLSearchParams(p);
        if (mes === meses[0]) novo.delete('mes');
        else novo.set('mes', mes);
        return novo;
      },
      { replace: true },
    );
  return (
    <select
      id="filtro-mes"
      className="yn-input"
      value={atual}
      onChange={(e) => escolher(e.target.value)}
      aria-labelledby="filtro-mes-rotulo"
    >
      {meses.map((m) => (
        <option key={m} value={m}>
          {nomeDoMes(m)}
        </option>
      ))}
    </select>
  );
}

const SITUACAO = (v: VendaDoMes) => (v.faturado ? 'Faturado' : 'Enviado');

/** As colunas da lista, o valor logo depois de quem comprou; "Veio de" e "Peças" só quando alguma venda tem o dado. */
function colunas(variasMarcas: boolean, vendas: readonly VendaDoMes[]): Coluna<VendaDoMes>[] {
  const temOrigem = vendas.some((v) => v.origem !== null);
  const temPecas = vendas.some((v) => v.pecas !== null);
  const lista: Array<Coluna<VendaDoMes> | null> = [
    { chave: 'dia', titulo: 'Dia', valor: (v) => v.dia, render: (v) => diaDaVenda(v.dia) },
    {
      chave: 'pedido',
      titulo: 'Cliente ou pedido',
      valor: (v) => v.numeroDoPedido ?? v.cliente,
      render: (v) => (v.numeroDoPedido ? `Pedido ${v.numeroDoPedido}` : (v.cliente ?? VAZIO)),
    },
    {
      chave: 'valor',
      titulo: 'Valor',
      numerica: true,
      valor: (v) => v.valor,
      render: (v) => dinheiro(v.valor),
    },
    {
      chave: 'situacao',
      titulo: 'Situação',
      valor: SITUACAO,
      render: (v) => <Badge tom={v.faturado ? 'success' : 'info'}>{SITUACAO(v)}</Badge>,
    },
    {
      chave: 'vendedor',
      titulo: 'Vendedor',
      valor: (v) => (v.fonte === 'control' ? null : nomeDoVendedor(v.vendedor)),
      render: (v) =>
        v.fonte === 'control' ? (
          VAZIO
        ) : (
          <span>
            {nomeDoVendedor(v.vendedor)}
            {v.vendedor ? (
              <span className="yn-muted">
                {v.vendedor.tipo === 'internal_seller' ? ' · Interna' : ' · Representante'}
              </span>
            ) : null}
          </span>
        ),
    },
    {
      chave: 'novo',
      titulo: 'Cliente novo',
      valor: (v) => (v.clienteNovo === null ? null : v.clienteNovo ? 'Sim' : 'Não'),
      render: (v) =>
        v.clienteNovo ? <Badge tom="success">Sim</Badge> : v.clienteNovo === false ? 'Não' : VAZIO,
    },
    variasMarcas ? { chave: 'marca', titulo: 'Marca', valor: (v) => rotuloMarca(v.marca) } : null,
    temOrigem
      ? {
          chave: 'origem',
          titulo: 'Veio de',
          valor: (v) => (v.origem ? rotulo('leadSource', v.origem) : null),
          render: (v) => (v.origem ? rotulo('leadSource', v.origem) : VAZIO),
        }
      : null,
    temPecas
      ? {
          chave: 'pecas',
          titulo: 'Peças',
          numerica: true,
          valor: (v) => v.pecas,
          render: (v) => (v.pecas === null ? VAZIO : numero(v.pecas)),
        }
      : null,
  ];
  return lista.filter((c): c is Coluna<VendaDoMes> => c !== null);
}

export default function VendasDoMes() {
  const { resultado: r, recarregar } = useVendas();
  const { filtros } = useFiltros();
  const tipo = useTipoDePedido();

  return (
    <>
      <PageHeader grupo="Início" titulo="Vendas do mês" atualizadoEm={r.atualizadoEm} />
      <section className="yn-card mkt-filtros-do-resumo" aria-label="Filtros">
        <div className="mkt-filtro">
          <p className="yn-eyebrow">Marca</p>
          <SeletorDeMarca />
        </div>
        {r.dados ? (
          <div className="mkt-filtro">
            <p className="yn-eyebrow" id="filtro-mes-rotulo">
              Mês
            </p>
            <SeletorDeMes meses={r.dados.meses} atual={r.dados.mes} />
          </div>
        ) : null}
        <div className="mkt-filtro">
          <p className="yn-eyebrow">Contar pedidos</p>
          <SeletorDePedido />
        </div>
      </section>
      <Tela
        resultado={r}
        aoTentarDeNovo={DO_BANCO && !filtros.estado ? recarregar : undefined}
        vazio={
          DO_BANCO
            ? {
                titulo: 'Nenhuma venda ainda',
                texto:
                  'Os pedidos chegam do CSP 360 quatro vezes por dia. Depois da próxima leitura, eles aparecem aqui.',
                icone: ShoppingCart,
                acao: null,
              }
            : undefined
        }
      >
        {(d) => {
          const t = d.totais;
          const palavra = tipo === 'faturado' ? 'faturados' : 'enviados';
          return (
            <>
              <section className="mkt-stack" aria-labelledby="vendas-totais">
                <h2 id="vendas-totais" className="yn-sr-only">
                  Totais de {nomeDoMes(d.mes)}
                </h2>
                <div className="mkt-grid-kpis">
                  <Total
                    titulo={`Pedidos ${palavra}`}
                    valor={t ? numero(t.pedidos) : null}
                    nota={d.parcial ? `Até hoje, em ${nomeDoMes(d.mes)}.` : `Em ${nomeDoMes(d.mes)}.`}
                  />
                  <Total
                    titulo="Valor"
                    valor={t ? dinheiro(t.valor) : null}
                    nota={`Soma dos pedidos ${palavra}.`}
                  />
                  <Total
                    titulo="De clientes novos"
                    valor={t?.deClientesNovos == null ? null : numero(t.deClientesNovos)}
                    nota={
                      t?.valorDeClientesNovos == null
                        ? 'A lista do Control não diz o cliente.'
                        : `${dinheiro(t.valorDeClientesNovos)} no 1º pedido.`
                    }
                  />
                  {tipo === 'enviado' ? (
                    <Total
                      titulo="Já faturados"
                      valor={t ? numero(t.faturados) : null}
                      nota={t ? `${dinheiro(t.valorFaturado)}, pelo status do app.` : ''}
                    />
                  ) : null}
                </div>
              </section>
              {d.marcasDoControl.length > 0 ? (
                <div className="yn-alert" data-tone="info" role="status">
                  <div>{textoDoControl(d.marcasDoControl, d.mes)}</div>
                </div>
              ) : null}
              <section className="yn-card mkt-stack" aria-labelledby="vendas-lista">
                <div>
                  <h2 id="vendas-lista">Todas as vendas de {nomeDoMes(d.mes)}</h2>
                  <p className="yn-muted text-sm">
                    {t
                      ? `${plural(t.pedidos, `pedido ${palavra.slice(0, -1)}`, `pedidos ${palavra}`)}, do mais novo ao mais antigo. Do cliente, só o código do CSP 360.`
                      : 'Sem dados: o CSP 360 ainda não foi lido.'}
                  </p>
                </div>
                <Tabela
                  colunas={colunas(filtros.marca === 'todas', d.vendas ?? [])}
                  linhas={d.vendas ?? []}
                  chaveDaLinha={(v) => v.chave}
                  empilhar
                  porVez={POR_VEZ}
                  legenda={`Vendas de ${nomeDoMes(d.mes)}`}
                  vazio={
                    <Vazio
                      icone={ShoppingCart}
                      titulo={`Nenhum pedido ${palavra.slice(0, -1)} em ${nomeDoMes(d.mes)}`}
                      texto={
                        d.parcial
                          ? 'Os pedidos do mês aparecem aqui depois de cada leitura do CSP 360.'
                          : 'Escolha outro mês ou outra marca no topo.'
                      }
                    />
                  }
                />
              </section>
            </>
          );
        }}
      </Tela>
    </>
  );
}

function Total({ titulo, valor, nota }: { titulo: string; valor: string | null; nota: string }) {
  return (
    <div className="yn-card yn-kpi">
      <p className="yn-eyebrow">{titulo}</p>
      {valor === null ? (
        <p className="yn-kpi__value yn-kpi__value--empty">Sem dados</p>
      ) : (
        <p className="yn-kpi__value">{valor}</p>
      )}
      {nota ? <p className="yn-muted text-sm">{nota}</p> : null}
    </div>
  );
}
