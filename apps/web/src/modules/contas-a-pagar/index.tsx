/**
 * CSP Contas a Pagar (rota /contas, decisão 0056): o escritório sobe os boletos, o Wesley vê os pendentes, paga e sobe
 * o comprovante, e o sistema liga o comprovante ao boleto certo (sozinho só quando não há dúvida). Abas em `?aba=`
 * (enviar, pendentes, pagos, comprovantes, resumo), empresa em `?empresa=` e mês em `?mes=AAAA-MM`. O escritório
 * (papel `finance`) abre direto em "Enviar boleto", a tela grande da Paola (decisão 0057); o dono, em Pendentes.
 *
 * No modo Supabase tudo vem de `api.ap_list` e `api.ap_summary`; na demonstração, de exemplos prontos (exemplo.ts).
 * O financeiro não vê número de marketing; dono, sócio e financeiro conferem o vínculo duvidoso (decisão 0078). Pago só com comprovante.
 */

import {
  Banknote,
  CalendarCheck,
  Copy,
  FileText,
  Images,
  Inbox,
  QrCode,
  Link2,
  Paperclip,
  Pencil,
  Percent,
  Receipt,
  RefreshCw,
  Upload,
  Trash2,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CATEGORIAS_DE_CONTA,
  EMPRESAS_DE_CONTAS,
  SITUACOES_NO_SISTEMA,
  pode,
  rotulo,
  type CategoriaDeConta,
  type EmpresaDeConta,
  type SituacaoNoSistema,
} from '@csp-mkt/shared';
import { empresasPermitidas } from './empresas';
import { PageHeader } from '../../components/layout/pagina';
import { Badge, Tabela, Tela, Vazio, useToast, type Coluna } from '../../components/ui';
import {
  boletoParaOComprovante,
  centavosDigitados,
  emOrdemDeCodigo,
  valorAPagar,
  listaDaApi,
  valorNoCampo,
  resumoDaApi,
  rotulosDasPendencias,
  type Boleto,
  type FormaDePagamento,
  type Comprovante,
  type ListaDeContas,
  type RespostaDaLista,
  type RespostaDoResumo,
  type ResumoDasContas,
} from '../../data/queries/contas';
import type { Resultado } from '../../data/store';
import { marcaUnicaAtual, modoDeAcesso, useSessao } from '../../lib/auth';
import { data, dinheiro, plural, VAZIO } from '../../lib/format';
import { codigoDoErro, supabase } from '../../lib/supabase';
import { useFiltros } from '../../lib/url-state';
import { nomeDoMes } from '../vendas-do-mes/textos';
import { abrirArquivo, baixarArquivo, chamar, listarContas } from './acoes';
import { ajusteDoComprovante, lerComprovante } from './EnviarComprovante';
import { EditarBoleto } from './EditarBoleto';
import { EnviarBoleto } from './EnviarBoleto';
import { terminados, useLote } from './lote';
import { LeituraPelaIa } from './LeituraPelaIa';
import { ReleituraDasContas } from './ReleituraDasContas';
import { LancarPix } from './LancarPix';
import { AdicionarDesconto } from './AdicionarDesconto';
import { FotosDaConta } from './FotosDaConta';
import { Lixeira } from './Lixeira';
import { RelerPagos } from './RelerPagos';
import { ConfirmarLigacao } from './ConfirmarLigacao';
import { PagarComCheque } from './PagarComCheque';
import {
  AnexarComprovante,
  EnviarComprovantes,
  textoDoResultado,
  type Resultado as ResultadoDoComprovante,
} from './EnviarComprovante';
import { POR_EMPRESA_DE_EXEMPLO, RESUMO_DE_EXEMPLO, listaDeExemplo } from './exemplo';
import { PorEmpresa } from './PorEmpresa';

const DO_BANCO = modoDeAcesso() === 'supabase';
const COM_EXEMPLO = import.meta.env.VITE_SAMPLE_DATA === 'true';

/** Pago depois do vencimento (o agendado para depois do vencimento, decisão 0086) aparece como atraso. */
function dataDoPagamento(b: { pagoEm: string | null; vencimento: string | null }, prefixo = ''): ReactNode {
  if (b.pagoEm && b.vencimento && b.pagoEm > b.vencimento) {
    return (
      <span className="yn-deadline" data-state="late">
        {prefixo}
        {data(b.pagoEm)} · Pago com atraso
      </span>
    );
  }
  return `${prefixo}${data(b.pagoEm)}`;
}

export const ABAS = [
  { codigo: 'enviar', rotulo: 'Enviar documentos', tab: null },
  { codigo: 'enviar-comprovantes', rotulo: 'Enviar comprovantes', tab: null },
  { codigo: 'pendentes', rotulo: 'Pendentes', tab: 'pending' },
  { codigo: 'pendencias', rotulo: 'Com pendência', tab: 'issues' },
  { codigo: 'pagos', rotulo: 'Pagos', tab: 'paid' },
  { codigo: 'comprovantes', rotulo: 'Comprovantes a conferir', tab: 'receipts' },
  { codigo: 'resumo', rotulo: 'Resumo do mês', tab: null },
  { codigo: 'lixeira', rotulo: 'Lixeira', tab: null },
] as const;
type Aba = (typeof ABAS)[number]['codigo'];

function useParametros(padrao: Aba) {
  const [params, setParams] = useSearchParams();
  const aba = (ABAS.find((a) => a.codigo === params.get('aba'))?.codigo ?? padrao) as Aba;
  const empresaUrl = params.get('empresa');
  // Sócio de uma empresa só (decisão 0062): a dele vale sempre.
  const empresa =
    marcaUnicaAtual() ??
    ((EMPRESAS_DE_CONTAS as readonly string[]).includes(empresaUrl ?? '')
      ? (empresaUrl as EmpresaDeConta)
      : null);
  const mesUrl = params.get('mes');
  const mes = mesUrl && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesUrl) ? mesUrl : null;
  const definir = useCallback(
    (chave: string, valor: string | null) =>
      setParams(
        (p) => {
          const novo = new URLSearchParams(p);
          if (valor) novo.set(chave, valor);
          else novo.delete(chave);
          return novo;
        },
        { replace: true },
      ),
    [setParams],
  );
  const agendadoUrl = params.get('agendado');
  const agendado: 'sim' | 'nao' | null = agendadoUrl === 'sim' || agendadoUrl === 'nao' ? agendadoUrl : null;
  const formaUrl = params.get('forma');
  const forma: FormaDePagamento | null = formaUrl === 'boleto' || formaUrl === 'pix' ? formaUrl : null;
  // Pesquisa (decisão 0079): em todas as contas, pagas e em aberto, a partir de 2 letras.
  const buscaUrl = (params.get('busca') ?? '').trim();
  const busca = buscaUrl.length >= 2 ? buscaUrl : null;
  return { aba, empresa, mes, agendado, forma, busca, definir };
}

/** Uma função do banco no formato `Resultado` das outras telas (carregando, erro, vazio, ok), com `?estado=`. */
function useDaApi<R extends { has_data: boolean }, T>(
  funcao: string,
  filtros: Record<string, string>,
  mapear: (r: R) => T,
  exemplo: () => R,
  ligado: boolean,
): { resultado: Resultado<T>; recarregar: () => void } {
  const { filtros: daUrl } = useFiltros();
  const chave = JSON.stringify(filtros);
  const [vez, setVez] = useState(0);
  const [leitura, setLeitura] = useState<{ chave: string; resposta: R | null; codigo: string | null } | null>(
    null,
  );

  useEffect(() => {
    if (!ligado || daUrl.estado) return;
    const pedido = `${chave}#${vez}`;
    if (!DO_BANCO) {
      const vazio = { has_data: false } as R;
      setLeitura({ chave: pedido, resposta: COM_EXEMPLO ? exemplo() : vazio, codigo: null });
      return;
    }
    let valendo = true;
    void supabase()
      ?.rpc(funcao, { p_filters: JSON.parse(chave) })
      .then(({ data: resposta, error }) => {
        if (!valendo) return;
        setLeitura({
          chave: pedido,
          resposta: error ? null : (resposta as R),
          codigo: error ? codigoDoErro(error) : null,
        });
      });
    return () => {
      valendo = false;
    };
  }, [funcao, chave, vez, ligado, daUrl.estado, exemplo]);

  const recarregar = useCallback(() => setVez((v) => v + 1), []);
  const resultado = useMemo((): Resultado<T> => {
    const base = { filtros: daUrl, codigo: null, atualizadoEm: null };
    const demo = daUrl.estado;
    if (demo === 'carregando') return { ...base, estado: 'carregando', dados: null };
    if (demo === 'erro') return { ...base, estado: 'erro', dados: null, codigo: 'DEMO-500' };
    if (demo === 'vazio') return { ...base, estado: 'vazio', dados: null };
    if (!leitura || leitura.chave !== `${chave}#${vez}`)
      return { ...base, estado: 'carregando', dados: null };
    if (leitura.codigo || !leitura.resposta)
      return { ...base, estado: 'erro', dados: null, codigo: leitura.codigo ?? 'API-500' };
    if (!leitura.resposta.has_data) return { ...base, estado: 'vazio', dados: null };
    return { ...base, estado: 'ok', dados: mapear(leitura.resposta), atualizadoEm: new Date().toISOString() };
  }, [leitura, chave, vez, daUrl, mapear]);
  return { resultado, recarregar };
}

const VAZIO_DAS_CONTAS = {
  titulo: 'Nenhum documento a pagar ainda',
  texto:
    'Envie o primeiro boleto, nota ou fatura em "Enviar documentos": PDF, foto ou print. O sistema lê e preenche sozinho.',
  icone: Inbox,
  acao: null,
};

export default function ContasAPagar() {
  const { perfil } = useSessao();
  const { avisar } = useToast();
  const podeEditar = pode(perfil?.role, 'editar_contas');
  const podeConferir = pode(perfil?.role, 'conferir_contas');
  // Ligar e anexar comprovante: também o Financeiro (decisão 0068).
  const podeLigar = pode(perfil?.role, 'ligar_contas');
  // Quem só envia (o escritório) abre na tela de enviar; quem confere, nos pendentes.
  const padrao: Aba = podeEditar && !podeConferir ? 'enviar' : 'pendentes';
  const { aba, empresa, mes, agendado, forma, busca: buscaDaUrl, definir } = useParametros(padrao);
  const busca = aba === 'enviar' || aba === 'enviar-comprovantes' ? null : buscaDaUrl;
  // Celular: as abas não cabem na largura e rolam de lado; a aba aberta fica sempre à vista.
  const abasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abas = abasRef.current;
    const atual = abas?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!abas || !atual || abas.scrollWidth <= abas.clientWidth) return;
    abas.scrollLeft = atual.offsetLeft - abas.offsetLeft - 16;
  }, [aba]);

  const irPara = (destino: Aba) => definir('aba', destino === padrao ? null : destino);
  const [janela, setJanela] = useState<
    | 'comprovantes'
    | 'pix'
    | { anexar: Boleto }
    | { editar: Boleto }
    | { fotos: Boleto }
    | { desconto: Boleto }
    | { cheque: Boleto }
    | null
  >(null);

  const tab = ABAS.find((a) => a.codigo === aba)?.tab ?? null;
  const filtrosDaLista = useMemo(() => {
    if (busca)
      return empresa ? { tab: 'all', search: busca, company: empresa } : { tab: 'all', search: busca };
    const f: Record<string, string> = { tab: tab ?? 'pending' };
    if (empresa) f.company = empresa;
    if (mes) f.month = mes;
    if (agendado && tab !== 'paid' && tab !== 'receipts') f.scheduled = agendado === 'sim' ? 'yes' : 'no';
    if (forma && tab !== 'receipts') f.method = forma;
    return f;
  }, [tab, empresa, mes, agendado, forma, busca]);
  const filtrosDoResumo = useMemo(() => {
    const f: Record<string, string> = {};
    if (empresa) f.company = empresa;
    if (mes) f.month = mes;
    return f;
  }, [empresa, mes]);

  const exemploDaLista = useCallback(() => {
    if (busca) {
      const r = listaDeExemplo('pending', empresa);
      const todas = [...r.bills, ...listaDeExemplo('paid', empresa).bills];
      const chave = busca.toLowerCase();
      return {
        ...r,
        bills: todas.filter((b) => `${b.code} ${b.beneficiary ?? ''}`.toLowerCase().includes(chave)),
      };
    }
    const r = listaDeExemplo(tab ?? 'pending', empresa, agendado);
    return forma
      ? { ...r, bills: r.bills.filter((b) => (b.digitable_line ? 'boleto' : 'pix') === forma) }
      : r;
  }, [tab, empresa, agendado, forma, busca]);
  const exemploDoResumo = useCallback(() => RESUMO_DE_EXEMPLO, []);
  const lista = useDaApi<RespostaDaLista, ListaDeContas>(
    'ap_list',
    filtrosDaLista,
    listaDaApi,
    exemploDaLista,
    busca !== null || (tab !== null && aba !== 'enviar'),
  );
  const resumo = useDaApi<RespostaDoResumo, ResumoDasContas>(
    'ap_summary',
    filtrosDoResumo,
    resumoDaApi,
    exemploDoResumo,
    aba === 'resumo',
  );

  const recarregarTudo = () => {
    lista.recarregar();
    resumo.recarregar();
  };

  // Agendado cuja data já chegou vira pago (decisão 0086). Uma vez ao abrir a tela; se algum virou, recarrega.
  const baixaDosAgendados = useRef(false);
  useEffect(() => {
    if (!DO_BANCO || baixaDosAgendados.current) return;
    baixaDosAgendados.current = true;
    void chamar<{ settled: number }>('ap_settle_scheduled', {}).then((r) => {
      // Falhou (sessão ainda carregando, por exemplo): tenta de novo na próxima vez; o banco também roda de hora em hora.
      if (!r.ok) baixaDosAgendados.current = false;
      if (r.ok && r.dados.settled > 0) {
        lista.recarregar();
        resumo.recarregar();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ao abrir; se falhou, de novo ao trocar de aba
  }, [aba]);

  // "Lançar Pix" (decisão 0066) fica à vista para quem envia, inclusive na tela de enviar boleto.
  const acao = podeEditar ? (
    <span className="mkt-actions">
      <button className="yn-btn yn-btn--secondary" type="button" onClick={() => setJanela('pix')}>
        <QrCode strokeWidth={1.75} aria-hidden="true" />
        Lançar Pix
      </button>
      {aba !== 'enviar' && aba !== 'enviar-comprovantes' ? (
        <button className="yn-btn yn-btn--primary" type="button" onClick={() => irPara('enviar')}>
          <Upload strokeWidth={1.75} aria-hidden="true" />
          Enviar documentos
        </button>
      ) : null}
    </span>
  ) : undefined;

  const contagens = lista.resultado.dados?.contagens;
  // O lote de boletos segue lendo em segundo plano: fora da aba de enviar, um aviso mostra o andamento.
  const { lote: loteEmAndamento, rodando: loteRodando } = useLote();

  return (
    <>
      <PageHeader grupo="Financeiro" titulo="Contas a Pagar" acao={acao} />

      {loteRodando && loteEmAndamento && aba !== 'enviar' ? (
        <div className="yn-alert" data-tone="info" role="status">
          <span className="yn-spinner" aria-hidden="true" />
          <div>
            Lendo e salvando boletos: {terminados(loteEmAndamento)} de {loteEmAndamento.length} prontos.{' '}
            <button
              className="yn-btn yn-btn--ghost yn-btn--sm"
              type="button"
              onClick={() => irPara('enviar')}
            >
              Ver andamento
            </button>
          </div>
        </div>
      ) : null}

      {aba !== 'enviar' && aba !== 'enviar-comprovantes' ? (
        <section className="yn-card mkt-filtros-do-resumo mkt-filtros-das-contas" aria-label="Filtros">
          <CampoDePesquisa valor={buscaDaUrl ?? ''} aoMudar={(v) => definir('busca', v || null)} />
          <div className="mkt-filtro">
            <label className="yn-eyebrow" htmlFor="contas-empresa">
              Empresa
            </label>
            <select
              id="contas-empresa"
              className="yn-input"
              value={empresa ?? ''}
              onChange={(e) => definir('empresa', e.target.value || null)}
            >
              {marcaUnicaAtual() ? null : <option value="">As quatro</option>}
              {empresasPermitidas().map((e) => (
                <option key={e} value={e}>
                  {rotulo('apCompany', e)}
                </option>
              ))}
            </select>
          </div>
          {aba === 'pagos' || aba === 'resumo' ? (
            <div className="mkt-filtro">
              <label className="yn-eyebrow" htmlFor="contas-mes">
                Mês
              </label>
              <input
                id="contas-mes"
                className="yn-input"
                type="month"
                value={mes ?? lista.resultado.dados?.mes ?? resumo.resultado.dados?.mes ?? ''}
                onChange={(e) => definir('mes', e.target.value || null)}
              />
            </div>
          ) : null}
          {aba === 'pagos' && podeEditar && DO_BANCO && (mes ?? lista.resultado.dados?.mes) ? (
            <div className="mkt-filtro">
              <span className="yn-eyebrow">Valor líquido</span>
              <RelerPagos mes={(mes ?? lista.resultado.dados?.mes) as string} aoMudar={recarregarTudo} />
            </div>
          ) : null}
          {podeEditar ? (
            <div className="mkt-filtro">
              <span className="yn-eyebrow">Pagou?</span>
              <button
                className="yn-btn yn-btn--secondary"
                type="button"
                onClick={() => irPara('enviar-comprovantes')}
              >
                <Receipt strokeWidth={1.75} aria-hidden="true" />
                Enviar comprovantes
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="yn-tabs" role="tablist" aria-label="Contas" ref={abasRef}>
        {ABAS.filter((a) => a.codigo !== 'lixeira' || (podeConferir && DO_BANCO)).map((a) => (
          <button
            key={a.codigo}
            className="yn-tab"
            role="tab"
            type="button"
            aria-selected={aba === a.codigo}
            onClick={() => irPara(a.codigo)}
          >
            {a.rotulo}
            {a.codigo === 'pendentes' && contagens
              ? ` (${contagens.pendentes + contagens.semComprovante})`
              : null}
            {a.codigo === 'comprovantes' && contagens?.aConferir ? ` (${contagens.aConferir})` : null}
          </button>
        ))}
      </div>

      {aba === 'enviar-comprovantes' ? (
        podeEditar ? (
          <EnviarComprovantes
            naPagina
            aoFechar={() => undefined}
            aoTerminar={(salvos) => {
              avisar(salvos === 1 ? '1 comprovante enviado.' : `${salvos} comprovantes enviados.`);
              recarregarTudo();
            }}
          />
        ) : (
          <Vazio
            icone={Inbox}
            titulo="Seu papel não envia comprovantes"
            texto="Veja os documentos a pagar em Pendentes."
          />
        )
      ) : aba === 'enviar' ? (
        podeEditar ? (
          <EnviarBoleto
            aoSalvar={(codigo) => {
              avisar(`Boleto ${codigo} salvo como pendente. Pode mandar o próximo.`);
              recarregarTudo();
            }}
            aoTerminarLote={recarregarTudo}
            aoSalvarComprovante={(texto) => {
              avisar(texto);
              recarregarTudo();
            }}
          />
        ) : (
          <Vazio
            icone={Inbox}
            titulo="Seu papel não envia documentos a pagar"
            texto="Quem envia é o escritório. Veja os documentos a pagar em Pendentes."
          />
        )
      ) : busca ? (
        <Tela
          resultado={lista.resultado}
          aoTentarDeNovo={DO_BANCO ? lista.recarregar : undefined}
          vazio={VAZIO_DAS_CONTAS}
        >
          {(d) => (
            <Boletos
              boletos={d.boletos}
              pagos={false}
              pesquisa={busca}
              aoLimparPesquisa={() => definir('busca', null)}
              soPendencias={false}
              agendado={null}
              aoFiltrarAgendado={() => undefined}
              forma={null}
              aoFiltrarForma={() => undefined}
              mes={d.mes}
              contagens={d.contagens}
              podeEditar={podeEditar}
              podeLigar={podeLigar}
              aoAnexar={(b) => setJanela({ anexar: b })}
              aoEditar={(b) => setJanela({ editar: b })}
              aoFotos={(b) => setJanela({ fotos: b })}
              aoDesconto={(b) => setJanela({ desconto: b })}
              aoCheque={(b) => setJanela({ cheque: b })}
              aoMudar={recarregarTudo}
            />
          )}
        </Tela>
      ) : aba === 'lixeira' ? (
        podeConferir && DO_BANCO ? (
          <Lixeira aoMudar={recarregarTudo} />
        ) : (
          <Vazio
            icone={Inbox}
            titulo="A lixeira é de quem confere"
            texto="O dono, o sócio e o financeiro veem e restauram o que foi excluído."
          />
        )
      ) : tab !== null ? (
        <Tela
          resultado={lista.resultado}
          aoTentarDeNovo={DO_BANCO ? lista.recarregar : undefined}
          vazio={VAZIO_DAS_CONTAS}
        >
          {(d) =>
            aba === 'comprovantes' ? (
              <Comprovantes
                comprovantes={d.comprovantes}
                podeConferir={podeConferir}
                podeLigar={podeLigar}
                podeEditar={podeEditar}
                aoMudar={recarregarTudo}
              />
            ) : (
              <Boletos
                boletos={d.boletos}
                pagos={aba === 'pagos'}
                soPendencias={aba === 'pendencias'}
                agendado={agendado}
                aoFiltrarAgendado={(v) => definir('agendado', v)}
                forma={forma}
                aoFiltrarForma={(v) => definir('forma', v)}
                mes={d.mes}
                contagens={d.contagens}
                podeEditar={podeEditar}
                podeLigar={podeLigar}
                aoAnexar={(b) => setJanela({ anexar: b })}
                aoEditar={(b) => setJanela({ editar: b })}
                aoFotos={(b) => setJanela({ fotos: b })}
                aoDesconto={(b) => setJanela({ desconto: b })}
                aoCheque={(b) => setJanela({ cheque: b })}
                aoMudar={recarregarTudo}
              />
            )
          }
        </Tela>
      ) : (
        <Tela
          resultado={resumo.resultado}
          aoTentarDeNovo={DO_BANCO ? resumo.recarregar : undefined}
          vazio={VAZIO_DAS_CONTAS}
        >
          {(d) => (
            <Resumo
              resumo={d}
              porEmpresa={
                DO_BANCO || COM_EXEMPLO ? (
                  <PorEmpresa
                    mes={d.mes}
                    empresa={empresa}
                    exemplo={DO_BANCO ? null : POR_EMPRESA_DE_EXEMPLO}
                    aoEscolher={(e) => definir('empresa', e)}
                  />
                ) : null
              }
            />
          )}
        </Tela>
      )}

      {aba === 'resumo' && podeConferir && DO_BANCO ? <LeituraPelaIa /> : null}
      {aba === 'resumo' && podeConferir && DO_BANCO ? (
        <ReleituraDasContas aoTerminar={recarregarTudo} />
      ) : null}

      {janela === 'comprovantes' ? (
        <EnviarComprovantes
          aoFechar={() => setJanela(null)}
          aoTerminar={(salvos) => {
            setJanela(null);
            avisar(salvos === 1 ? '1 comprovante enviado.' : `${salvos} comprovantes enviados.`);
            recarregarTudo();
          }}
        />
      ) : null}
      {janela === 'pix' ? (
        <LancarPix
          aoFechar={() => setJanela(null)}
          aoSalvar={(codigo) => {
            setJanela(null);
            avisar(`Pix ${codigo} lançado. Está em Pendentes, no filtro Pix.`);
            recarregarTudo();
          }}
        />
      ) : null}
      {janela !== null && typeof janela === 'object' && 'desconto' in janela ? (
        <AdicionarDesconto
          boleto={janela.desconto}
          aoFechar={() => setJanela(null)}
          aoSalvar={(texto) => {
            setJanela(null);
            avisar(texto);
            recarregarTudo();
          }}
        />
      ) : null}
      {janela !== null && typeof janela === 'object' && 'cheque' in janela ? (
        <PagarComCheque
          boleto={janela.cheque}
          aoFechar={() => setJanela(null)}
          aoSalvar={(texto) => {
            setJanela(null);
            avisar(texto);
            recarregarTudo();
          }}
        />
      ) : null}
      {janela !== null && typeof janela === 'object' && 'fotos' in janela ? (
        <FotosDaConta
          boleto={janela.fotos}
          podeEditar={podeEditar}
          aoFechar={() => setJanela(null)}
          aoMudar={recarregarTudo}
        />
      ) : null}
      {janela !== null && janela !== 'comprovantes' && janela !== 'pix' && 'editar' in janela ? (
        <EditarBoleto
          boleto={janela.editar}
          aoFechar={() => setJanela(null)}
          aoSalvar={(codigo) => {
            setJanela(null);
            avisar(`Boleto ${codigo} atualizado.`);
            recarregarTudo();
          }}
          aoExcluir={(codigo) => {
            setJanela(null);
            avisar(`Boleto ${codigo} excluído.`);
            recarregarTudo();
          }}
          comprovantes={
            DO_BANCO
              ? {
                  podeExcluir: podeConferir,
                  aoExcluir: (codigo) => {
                    setJanela(null);
                    avisar(`Comprovante ${codigo} excluído. A cópia está na Lixeira.`);
                    recarregarTudo();
                  },
                }
              : undefined
          }
        />
      ) : null}
      {janela !== null && typeof janela === 'object' && 'anexar' in janela ? (
        <AnexarComprovante
          boleto={janela.anexar}
          aoFechar={() => setJanela(null)}
          aoSalvar={(r: ResultadoDoComprovante) => {
            setJanela(null);
            avisar(textoDoResultado(r));
            recarregarTudo();
          }}
        />
      ) : null}
    </>
  );
}

function BotaoArquivo({
  caminho,
  rotulo: texto,
  soIcone = false,
}: {
  caminho: string;
  rotulo: string;
  /** Na linha da lista (pedido do dono: "tela pequena, tem que usar muito afastado no PC"): só o ícone, com dica. */
  soIcone?: boolean;
}) {
  const { avisar } = useToast();
  return (
    <button
      className={`yn-btn yn-btn--ghost yn-btn--sm${soIcone ? ' yn-btn--icon' : ''}`}
      type="button"
      aria-label={soIcone ? `Ver ${texto.toLowerCase()}` : undefined}
      title={soIcone ? `Ver ${texto.toLowerCase()}` : undefined}
      onClick={() => void abrirArquivo(caminho).then((erro) => (erro ? avisar(erro) : undefined))}
    >
      <FileText strokeWidth={1.75} aria-hidden="true" />
      {soIcone ? null : texto}
    </button>
  );
}

/** Botão só com ícone na linha da lista: o nome vai no aria-label e na dica. */
function BotaoDaLinha({
  rotulo: texto,
  aoClicar,
  children,
}: {
  rotulo: string;
  aoClicar: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className="yn-btn yn-btn--ghost yn-btn--sm yn-btn--icon"
      type="button"
      aria-label={texto}
      title={texto}
      onClick={aoClicar}
    >
      {children}
    </button>
  );
}

/** Troca um campo do boleto (categoria ou situação no sistema) com a trava otimista. */
function useEditarBoleto(aoMudar: () => void) {
  const { avisar } = useToast();
  return async (b: Boleto, campos: Record<string, string | null>) => {
    const r = await chamar('ap_update_bill', { p_id: b.id, p: campos, p_updated_at: b.atualizadoEm });
    if (!r.ok) avisar(r.mensagem);
    aoMudar();
  };
}

function Boletos({
  boletos: recebidos,
  pagos,
  pesquisa = null,
  aoLimparPesquisa,
  soPendencias,
  agendado,
  aoFiltrarAgendado,
  forma,
  aoFiltrarForma,
  mes,
  contagens,
  podeEditar,
  podeLigar,
  aoAnexar,
  aoEditar,
  aoFotos,
  aoDesconto,
  aoCheque,
  aoMudar,
}: {
  boletos: Boleto[];
  pagos: boolean;
  /** Pesquisa em todas as contas (decisão 0079): título, colunas de pago e em aberto juntas, sem os filtros da aba. */
  pesquisa?: string | null;
  aoLimparPesquisa?: () => void;
  soPendencias: boolean;
  agendado: 'sim' | 'nao' | null;
  aoFiltrarAgendado: (v: 'sim' | 'nao' | null) => void;
  forma: FormaDePagamento | null;
  aoFiltrarForma: (v: FormaDePagamento | null) => void;
  mes: string;
  contagens: ListaDeContas['contagens'];
  podeEditar: boolean;
  podeLigar: boolean;
  aoAnexar: (b: Boleto) => void;
  aoEditar: (b: Boleto) => void;
  /** Fotos da conta (decisão 0066): o arquivo e as fotos a mais. */
  aoFotos: (b: Boleto) => void;
  /** "Adicionar desconto" na linha (decisão 0069). */
  aoDesconto: (b: Boleto) => void;
  /** Pagar com cheque (decisão 0083): quem liga comprovante. */
  aoCheque: (b: Boleto) => void;
  aoMudar: () => void;
}) {
  // Sempre na ordem do código (pedido do dono em 10/12/2026: "coloque para sempre aparecerem em ordem").
  const boletos = useMemo(() => emOrdemDeCodigo(recebidos), [recebidos]);
  const editar = useEditarBoleto(aoMudar);
  const { avisar } = useToast();
  // "Copiar código para pagamento" (pedido do dono): a linha digitável, só números, para colar no app do banco.
  const marcarAgendado = async (b: Boleto, sim: boolean) => {
    const r = await chamar('ap_mark_scheduled', { p_bill: b.id, p_scheduled: sim });
    if (!r.ok) avisar(r.mensagem);
    else avisar(sim ? `${b.codigo} marcado como pagamento agendado.` : `${b.codigo} voltou a "a agendar".`);
    aoMudar();
  };
  // Na área de Pix, copia a chave ou o código copia e cola.
  const codigoParaCopiar = (b: Boleto): string | null =>
    b.forma === 'pix' ? b.codigoPix : b.linha ? b.linha.replace(/\D/g, '') : null;
  const copiarCodigo = async (b: Boleto) => {
    const codigo = codigoParaCopiar(b);
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      avisar(
        b.forma === 'pix'
          ? `Pix do ${b.codigo} copiado. Cole no app do banco, em Pix.`
          : `Código do ${b.codigo} copiado. Cole no app do banco.`,
      );
    } catch {
      avisar('Não deu para copiar. Abra o arquivo e copie o código dele.');
    }
  };

  const ePago = (b: Boleto) => pagos || b.pagamento === 'paid';
  const colunas: Coluna<Boleto>[] = [
    {
      chave: 'codigo',
      titulo: 'Conta',
      valor: (b) => `${b.codigo}${b.forma === 'pix' ? ' Pix' : ''}`,
      render: (b) => (
        <span className="mkt-actions">
          {b.codigo}
          {b.forma === 'pix' ? <span className="yn-chip">Pix</span> : null}
        </span>
      ),
    },
    { chave: 'empresa', titulo: 'Empresa', valor: (b) => rotulo('apCompany', b.empresa) },
    { chave: 'beneficiario', titulo: 'Beneficiário', valor: (b) => b.beneficiario ?? 'A cadastrar' },
    ...(pagos
      ? []
      : [
          {
            chave: 'pendencia',
            titulo: 'Pendência',
            valor: (b: Boleto) => rotulosDasPendencias(b.pendencias).join(', '),
            render: (b: Boleto) =>
              b.pendencias.length > 0 ? (
                <span className="mkt-pendencias">
                  {rotulosDasPendencias(b.pendencias).map((r) => (
                    <span key={r} className="yn-badge" data-tone="warning">
                      {r}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="yn-muted">Completo</span>
              ),
          },
        ]),
    pagos
      ? { chave: 'pago', titulo: 'Pago em', valor: (b) => b.pagoEm, render: (b) => dataDoPagamento(b) }
      : {
          chave: 'vencimento',
          titulo: pesquisa ? 'Vencimento ou pago em' : 'Vencimento',
          valor: (b) => (pesquisa && b.pagamento === 'paid' ? b.pagoEm : b.vencimento),
          render: (b) =>
            pesquisa && b.pagamento === 'paid' ? (
              dataDoPagamento(b, 'Pago em ')
            ) : b.vencido ? (
              <span className="yn-deadline" data-state="late">
                {data(b.vencimento)} · Vencido
              </span>
            ) : (
              data(b.vencimento)
            ),
        },
    {
      chave: 'valor',
      titulo: pagos ? 'Valor pago' : 'Valor',
      numerica: true,
      valor: (b) => (ePago(b) ? b.valorPago : b.valor),
      render: (b) =>
        ePago(b) ? (
          dinheiro(b.valorPago)
        ) : b.valor === null ? (
          'A cadastrar'
        ) : b.desconto > 0 ? (
          <span>
            {dinheiro(valorAPagar(b))}
            <span className="yn-muted text-sm" style={{ display: 'block' }}>
              {dinheiro(b.valor)} com {dinheiro(b.desconto)} de desconto
              {b.obsDoDesconto ? ` · ${b.obsDoDesconto}` : ''}
            </span>
          </span>
        ) : (
          dinheiro(b.valor)
        ),
    },
    {
      chave: 'categoria',
      titulo: 'Categoria',
      valor: (b) => (b.categoria ? rotulo('apCategory', b.categoria) : 'A definir'),
      render: (b) =>
        podeEditar ? (
          <select
            className="yn-input"
            aria-label={`Categoria do ${b.codigo}`}
            value={b.categoria ?? ''}
            onChange={(e) => void editar(b, { category: e.target.value || null })}
          >
            <option value="">A definir</option>
            {CATEGORIAS_DE_CONTA.map((c: CategoriaDeConta) => (
              <option key={c} value={c}>
                {rotulo('apCategory', c)}
              </option>
            ))}
          </select>
        ) : b.categoria ? (
          rotulo('apCategory', b.categoria)
        ) : (
          'A definir'
        ),
    },
    {
      chave: 'situacao',
      titulo: 'Pagamento',
      valor: (b) => rotulo('apPaymentStatus', b.pagamento),
      render: (b) =>
        b.agendadoEm && b.pagamento !== 'paid' ? (
          <span className="yn-badge" data-tone="info">
            Pagamento agendado
          </span>
        ) : (
          <Badge lista="apPaymentStatus" codigo={b.pagamento} />
        ),
    },
    {
      chave: 'sistema',
      titulo: 'No sistema',
      valor: (b) => rotulo('apSystemStatus', b.sistema),
      render: (b) =>
        podeEditar ? (
          <select
            className="yn-input"
            aria-label={`Situação no sistema do ${b.codigo}`}
            value={b.sistema}
            onChange={(e) => void editar(b, { system_status: e.target.value })}
          >
            {SITUACOES_NO_SISTEMA.map((s: SituacaoNoSistema) => (
              <option key={s} value={s}>
                {rotulo('apSystemStatus', s)}
              </option>
            ))}
          </select>
        ) : (
          <Badge lista="apSystemStatus" codigo={b.sistema} />
        ),
    },
    {
      chave: 'acoes',
      titulo: 'Arquivos e ações',
      render: (b) => (
        <span className="mkt-actions mkt-acoes-da-linha">
          {!ePago(b) && codigoParaCopiar(b) ? (
            <button
              className="yn-btn yn-btn--secondary yn-btn--sm"
              type="button"
              aria-label={`${b.forma === 'pix' ? 'Copiar Pix' : 'Copiar código para pagamento'} do ${b.codigo}`}
              onClick={() => void copiarCodigo(b)}
            >
              <Copy strokeWidth={1.75} aria-hidden="true" />
              {b.forma === 'pix' ? 'Copiar Pix' : 'Copiar código'}
            </button>
          ) : null}
          {podeLigar && b.pagamento !== 'paid' ? (
            <button
              className="yn-btn yn-btn--secondary yn-btn--sm"
              type="button"
              aria-label={`Anexar comprovante no ${b.codigo}`}
              onClick={() => aoAnexar(b)}
            >
              <Paperclip strokeWidth={1.75} aria-hidden="true" />
              Anexar
            </button>
          ) : null}
          {podeLigar && b.pagamento !== 'paid' ? (
            <BotaoDaLinha rotulo={`Pagar ${b.codigo} com cheque`} aoClicar={() => aoCheque(b)}>
              <Banknote strokeWidth={1.75} aria-hidden="true" />
            </BotaoDaLinha>
          ) : null}
          {b.arquivoDoComprovante ? (
            <BotaoArquivo caminho={b.arquivoDoComprovante} rotulo={b.comprovante ?? 'Comprovante'} />
          ) : null}
          {b.arquivo ? (
            <BotaoArquivo soIcone caminho={b.arquivo} rotulo={b.forma === 'pix' ? 'Arquivo' : 'Boleto'} />
          ) : null}
          <BotaoDaLinha rotulo={`Fotos do ${b.codigo}`} aoClicar={() => aoFotos(b)}>
            <Images strokeWidth={1.75} aria-hidden="true" />
          </BotaoDaLinha>
          {!ePago(b) && podeEditar ? (
            <BotaoDaLinha
              rotulo={b.agendadoEm ? `Desmarcar agendado do ${b.codigo}` : `Marcar ${b.codigo} como agendado`}
              aoClicar={() => void marcarAgendado(b, !b.agendadoEm)}
            >
              <CalendarCheck strokeWidth={1.75} aria-hidden="true" />
            </BotaoDaLinha>
          ) : null}
          {podeEditar && !ePago(b) ? (
            <BotaoDaLinha
              rotulo={`${b.desconto > 0 ? 'Mudar desconto' : 'Adicionar desconto'} no ${b.codigo}`}
              aoClicar={() => aoDesconto(b)}
            >
              <Percent strokeWidth={1.75} aria-hidden="true" />
            </BotaoDaLinha>
          ) : null}
          {podeEditar ? (
            <BotaoDaLinha rotulo={`Editar ${b.codigo}`} aoClicar={() => aoEditar(b)}>
              <Pencil strokeWidth={1.75} aria-hidden="true" />
            </BotaoDaLinha>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <section className="yn-card mkt-stack mkt-contas-lista" aria-labelledby="contas-lista">
      <div>
        <h2 id="contas-lista">
          {pesquisa
            ? `Pesquisa: “${pesquisa}”`
            : pagos
              ? `Pagos em ${nomeDoMes(mes)}`
              : soPendencias
                ? 'Boletos com pendência'
                : 'Boletos em aberto'}
        </h2>
        <p className="yn-muted text-sm">
          {pesquisa
            ? `${plural(boletos.length, 'conta encontrada', 'contas encontradas')} em todas as contas, pagas e em aberto, de qualquer mês.`
            : soPendencias
              ? `${plural(contagens.comPendencia, 'documento em aberto', 'documentos em aberto')} com dado faltando ou parecido com outro. Complete em Editar: ao completar, ele sai daqui sozinho.`
              : pagos
                ? `${plural(boletos.length, 'documento pago', 'documentos pagos')}, com comprovante, pela data do pagamento.`
                : `${plural(contagens.pendentes, 'pendente', 'pendentes')}, ${plural(contagens.vencidos, 'vencido', 'vencidos')}. Os vencidos de meses anteriores também aparecem. Pago só sai daqui com o comprovante.`}
        </p>
      </div>
      {pesquisa ? (
        <div className="mkt-actions">
          <button className="yn-btn yn-btn--secondary" type="button" onClick={aoLimparPesquisa}>
            <X strokeWidth={1.75} aria-hidden="true" />
            Limpar pesquisa
          </button>
        </div>
      ) : (
        <div className="yn-segmented" role="group" aria-label="Forma de pagamento">
          {(
            [
              ['boleto', 'Boletos'],
              ['pix', 'Pix'],
              [null, 'Todos'],
            ] as const
          ).map(([valor, nome]) => (
            <button
              key={nome}
              type="button"
              aria-pressed={forma === valor}
              onClick={() => aoFiltrarForma(valor)}
            >
              {nome}
              {!pagos && valor ? (
                <span className="yn-count">{valor === 'pix' ? contagens.pix : contagens.boletos}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
      {!pagos && !pesquisa ? (
        <div className="yn-chips" role="group" aria-label="Filtrar por agendamento">
          {(
            [
              [null, 'Todos'],
              ['nao', 'A agendar'],
              ['sim', 'Pagamento agendado'],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={rotulo}
              type="button"
              className="yn-chip"
              aria-pressed={agendado === valor}
              onClick={() => aoFiltrarAgendado(valor)}
            >
              {rotulo}
              {valor === 'sim' ? <span className="yn-count">{contagens.agendados}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <Tabela
        colunas={colunas}
        linhas={boletos}
        chaveDaLinha={(b) => b.id}
        empilhar
        porVez={50}
        legenda={pesquisa ? 'Resultado da pesquisa' : pagos ? 'Boletos pagos' : 'Boletos em aberto'}
        vazio={
          <Vazio
            icone={Inbox}
            titulo={
              pesquisa
                ? `Nada encontrado para “${pesquisa}”`
                : pagos
                  ? `Nenhum documento pago em ${nomeDoMes(mes)}`
                  : soPendencias
                    ? 'Nenhum documento com pendência'
                    : 'Nenhum documento em aberto'
            }
            texto={
              pesquisa
                ? 'Procure pelo código, nome, valor (1.234,56), linha digitável, CNPJ ou código do comprovante.'
                : pagos
                  ? 'Escolha outro mês no topo.'
                  : soPendencias
                    ? 'Todos os documentos em aberto estão completos.'
                    : 'Tudo pago. Os novos documentos aparecem aqui ao serem enviados.'
            }
          />
        }
      />
    </section>
  );
}

function Comprovantes({
  comprovantes: recebidos,
  podeConferir,
  podeLigar,
  podeEditar,
  aoMudar,
}: {
  comprovantes: Comprovante[];
  podeConferir: boolean;
  /** Ligar comprovante ao boleto (decisão 0068): dono, sócio e o escritório. */
  podeLigar: boolean;
  podeEditar: boolean;
  aoMudar: () => void;
}) {
  const comprovantes = useMemo(() => emOrdemDeCodigo(recebidos), [recebidos]);
  const { avisar } = useToast();
  const [gravando, setGravando] = useState<string | null>(null);
  // Excluir o comprovante repetido (pedido do dono): confirmação na própria linha; a cópia fica guardada no banco.
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const excluir = async (c: Comprovante) => {
    setGravando(c.id);
    const r = await chamar('ap_delete_receipt', { p_id: c.id });
    setGravando(null);
    setExcluindo(null);
    avisar(r.ok ? `${c.codigo} excluído.` : r.mensagem);
    aoMudar();
  };

  /**
   * "Ligar todos" (decisão 0065, pedido do dono: "botão pra atrelar os comprovantes em massa"): para cada comprovante,
   * o boleto em aberto pelo nome e valor, depois só o nome, depois só o valor, depois o único candidato. Um por vez,
   * sem dar o mesmo boleto a dois. O que ficou em dúvida segue aqui para escolher à mão.
   */
  const [emMassa, setEmMassa] = useState(false);
  const ligarTodos = async () => {
    setEmMassa(true);
    const lista = await listarContas('pending');
    if (!lista.ok) {
      setEmMassa(false);
      avisar(lista.mensagem);
      return;
    }
    let abertos = lista.dados.boletos;
    let ligados = 0;
    let falhas = 0;
    for (const c of comprovantes) {
      const escolha = boletoParaOComprovante(c, abertos);
      if (!escolha) continue;
      const r = await chamar('ap_link_receipt', { p_receipt: c.id, p_bill: escolha.boleto.id });
      if (r.ok) {
        ligados++;
        // Agendamento não paga: o boleto segue em aberto, mas já tem dono.
        abertos = abertos.filter((b) => b.id !== escolha.boleto.id);
      } else falhas++;
    }
    setEmMassa(false);
    const ficaram = comprovantes.length - ligados - falhas;
    avisar(
      `${plural(ligados, 'comprovante ligado', 'comprovantes ligados')}.` +
        (ficaram > 0 ? ` ${plural(ficaram, 'ficou', 'ficaram')} para escolher à mão.` : '') +
        (falhas > 0 ? ` ${plural(falhas, 'não ligou', 'não ligaram')}.` : ''),
    );
    aoMudar();
  };

  /**
   * "Reler os sem valor" (decisão 0071, pedido do dono: "depois vou clicar pra sincronizar"): baixa cada comprovante
   * sem valor ou sem data, lê de novo (com a IA no PDF inteiro, na foto ou no print) e completa o que estava em branco.
   * O banco procura o boleto de novo sozinho; o resto fica para "Ligar todos".
   */
  const semLeitura = comprovantes.filter((c) => c.valor === null || c.pagoEm === null);
  const [relendo, setRelendo] = useState<{ feitos: number; total: number } | null>(null);
  // "Reler os sem valor" completa o que falta; "Reler todos com a IA" (decisão 0082) lê de novo cada comprovante
  // inteiro e corrige valor, data e quem recebeu pelo que a IA leu.
  const relerTodos = async (modo: 'sem-valor' | 'todos') => {
    const lista = modo === 'todos' ? comprovantes : semLeitura;
    setRelendo({ feitos: 0, total: lista.length });
    let corrigidos = 0;
    let iguais = 0;
    let ligados = 0;
    let falhas = 0;
    for (const [i, c] of lista.entries()) {
      const arquivo = await baixarArquivo(c.arquivo, c.nomeDoArquivo);
      const lido = arquivo ? await lerComprovante(arquivo).catch(() => null) : null;
      if (!lido || (modo === 'todos' && !lido.comIa)) falhas++;
      else {
        const p = ajusteDoComprovante(c, lido.lido, modo === 'todos');
        if (!p) iguais++;
        else {
          const r = await chamar<{ bill_code: string | null }>('ap_update_receipt', { p_id: c.id, p });
          if (r.ok) {
            corrigidos++;
            if (r.dados.bill_code) ligados++;
          } else falhas++;
        }
      }
      setRelendo({ feitos: i + 1, total: lista.length });
    }
    setRelendo(null);
    avisar(
      `${plural(corrigidos, 'comprovante atualizado', 'comprovantes atualizados')}` +
        (ligados ? `, ${plural(ligados, 'já ligado', 'já ligados')} ao boleto` : '') +
        (iguais ? `; ${plural(iguais, 'já estava certo', 'já estavam certos')}` : '') +
        '.' +
        (falhas
          ? ` A IA não leu ${plural(falhas, 'comprovante', 'comprovantes')}: confira o limite no Console ou complete à mão.`
          : ''),
    );
    aoMudar();
  };

  // Confirmação antes de ligar (pedido do dono em 10/12/2026), com o que bate e o que não bate.
  const [confirmando, setConfirmando] = useState<{
    c: Comprovante;
    b: Comprovante['candidatos'][number];
  } | null>(null);
  const ligar = async (c: Comprovante, boleto: { id: string; codigo: string }) => {
    setGravando(c.id);
    const r = await chamar('ap_link_receipt', { p_receipt: c.id, p_bill: boleto.id });
    setGravando(null);
    setConfirmando(null);
    avisar(
      r.ok
        ? c.agendado
          ? `${c.codigo} ligado ao ${boleto.codigo}. O boleto ficou com pagamento agendado.`
          : `${c.codigo} ligado ao ${boleto.codigo}. O boleto ficou pago.`
        : r.mensagem,
    );
    aoMudar();
  };

  if (comprovantes.length === 0) {
    return (
      <Vazio
        icone={Receipt}
        titulo="Nenhum comprovante a conferir"
        texto="Todo comprovante enviado já está ligado ao documento dele."
      />
    );
  }

  return (
    <section className="mkt-stack" aria-label="Comprovantes a conferir">
      {confirmando ? (
        <ConfirmarLigacao
          comprovante={confirmando.c}
          boleto={confirmando.b}
          gravando={gravando === confirmando.c.id}
          aoConfirmar={() => void ligar(confirmando.c, confirmando.b)}
          aoFechar={() => setConfirmando(null)}
        />
      ) : null}
      {podeEditar && DO_BANCO && comprovantes.length > 0 ? (
        <div className="mkt-actions">
          <button
            className="yn-btn yn-btn--secondary"
            type="button"
            disabled={relendo !== null || emMassa || gravando !== null}
            aria-busy={relendo !== null}
            onClick={() => void relerTodos('todos')}
          >
            <RefreshCw strokeWidth={1.75} aria-hidden="true" />
            {relendo
              ? `Lendo ${relendo.feitos} de ${relendo.total}`
              : `Reler todos com a IA (${comprovantes.length})`}
          </button>
          {semLeitura.length > 0 && !relendo ? (
            <button
              className="yn-btn yn-btn--ghost"
              type="button"
              disabled={emMassa || gravando !== null}
              onClick={() => void relerTodos('sem-valor')}
            >
              Só os sem valor ({semLeitura.length})
            </button>
          ) : null}
          <span className="yn-muted text-sm">
            A IA lê de novo cada comprovante inteiro e corrige valor, data e quem recebeu.
          </span>
        </div>
      ) : null}
      {podeLigar && DO_BANCO ? (
        <div className="mkt-actions">
          <button
            className="yn-btn yn-btn--secondary"
            type="button"
            disabled={emMassa || gravando !== null}
            aria-busy={emMassa}
            onClick={() => void ligarTodos()}
          >
            <Link2 strokeWidth={1.75} aria-hidden="true" />
            {emMassa ? 'Ligando' : 'Ligar todos'}
          </button>
          <span className="yn-muted text-sm">
            Liga pelo código de pagamento; sem ele, só quando valor e nome batem juntos. Só o valor não liga:
            o que ficar em dúvida continua aqui.
          </span>
        </div>
      ) : null}
      {comprovantes.map((c) => (
        <article key={c.id} className="yn-decision">
          <div className="yn-decision__head">
            <div>
              <p className="yn-decision__title">
                {c.codigo} · {c.valor === null ? 'Valor a cadastrar' : dinheiro(c.valor)}
              </p>
              <p className="yn-muted text-sm">
                {c.agendado
                  ? 'Agendamento: ligue ao boleto e ele fica com pagamento agendado'
                  : c.pagoEm
                    ? `Pago em ${data(c.pagoEm)}`
                    : 'Data a cadastrar'}
                {c.recebedor ? ` · para ${c.recebedor}` : ''}
              </p>
            </div>
            <Badge lista="apLinkStatus" codigo={c.vinculo} />
          </div>
          {podeEditar && !c.agendado && (c.valor === null || c.pagoEm === null) ? (
            <CompletarComprovante comprovante={c} aoMudar={aoMudar} />
          ) : null}
          {c.candidatos.length > 0 ? (
            <dl className="yn-dl yn-dl--rows">
              {c.candidatos.map((b) => (
                <div key={b.id}>
                  <dt>
                    {b.codigo} · {rotulo('apCompany', b.empresa)} · {b.beneficiario ?? 'A cadastrar'} · vence{' '}
                    {data(b.vencimento)}
                  </dt>
                  <dd>
                    <span className="mkt-actions">
                      {dinheiro(b.valor)}
                      {podeLigar ? (
                        <button
                          className="yn-btn yn-btn--secondary yn-btn--sm"
                          type="button"
                          disabled={gravando === c.id}
                          aria-busy={gravando === c.id}
                          onClick={() => setConfirmando({ c, b })}
                        >
                          Conferir com {b.codigo}
                        </button>
                      ) : null}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="yn-muted text-sm">
              Nenhum documento em aberto bate com ele. Envie o documento e ele aparece aqui.
            </p>
          )}
          <div className="yn-decision__actions">
            <BotaoArquivo caminho={c.arquivo} rotulo="Ver comprovante" />
            {podeConferir ? (
              excluindo === c.id ? (
                <>
                  <span className="text-sm">Excluir o {c.codigo}?</span>
                  <button
                    className="yn-btn yn-btn--secondary yn-btn--sm"
                    type="button"
                    onClick={() => setExcluindo(null)}
                  >
                    Manter
                  </button>
                  <button
                    className="yn-btn yn-btn--danger yn-btn--sm"
                    type="button"
                    disabled={gravando === c.id}
                    aria-busy={gravando === c.id}
                    onClick={() => void excluir(c)}
                  >
                    Excluir {c.codigo}
                  </button>
                </>
              ) : (
                <button
                  className="yn-btn yn-btn--ghost yn-btn--sm"
                  type="button"
                  onClick={() => setExcluindo(c.id)}
                >
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  Excluir
                </button>
              )
            ) : null}
            {!podeLigar ? <span className="yn-muted text-sm">O dono confere e escolhe o boleto.</span> : null}
          </div>
        </article>
      ))}
    </section>
  );
}

function Resumo({ resumo: r, porEmpresa }: { resumo: ResumoDasContas; porEmpresa: ReactNode }) {
  return (
    <>
      <section className="mkt-grid-kpis" aria-label={`Resumo de ${nomeDoMes(r.mes)}`}>
        <Numero
          titulo="Pago no mês"
          valor={dinheiro(r.pago)}
          nota={`${plural(r.boletosPagos, 'boleto', 'boletos')} com comprovante.`}
        />
        <Numero
          titulo="Em aberto até o fim do mês"
          valor={dinheiro(r.emAberto)}
          nota={`${plural(r.boletosEmAberto, 'boleto', 'boletos')}, vencidos inclusive${r.semValor ? `; ${r.semValor} sem valor` : ''}.`}
        />
        <Numero
          titulo="Comprovante sem documento"
          valor={dinheiro(r.valorSemBoleto)}
          nota={`${plural(r.comprovantesSemBoleto, 'comprovante', 'comprovantes')} a conferir.`}
        />
        <Numero
          titulo="A lançar no sistema"
          valor={String(r.aLancar)}
          nota="Pagos que ainda não foram lançados."
        />
        <Numero
          titulo="Juros e multas"
          valor={dinheiro(r.juros)}
          nota={r.descontos ? `Descontos: ${dinheiro(r.descontos)}.` : 'Pago acima do valor do boleto.'}
        />
      </section>

      {porEmpresa}

      <section className="yn-card mkt-stack" aria-labelledby="contas-por-empresa">
        <h2 id="contas-por-empresa">Pago por empresa e categoria (contas do sistema)</h2>
        <Tabela
          colunas={[
            { chave: 'empresa', titulo: 'Empresa', valor: (l) => rotulo('apCompany', l.empresa) },
            { chave: 'categoria', titulo: 'Categoria', valor: (l) => rotulo('apCategory', l.categoria) },
            { chave: 'boletos', titulo: 'Boletos', numerica: true, valor: (l) => l.boletos },
            {
              chave: 'pago',
              titulo: 'Pago',
              numerica: true,
              valor: (l) => l.pago,
              render: (l) => dinheiro(l.pago),
            },
          ]}
          linhas={r.porCategoria}
          chaveDaLinha={(l) => `${l.empresa}-${l.categoria}`}
          empilhar
          legenda="Pago por empresa e categoria"
          vazio={
            <Vazio
              icone={Inbox}
              titulo={`Nada pago em ${nomeDoMes(r.mes)}`}
              texto="Os pagos com comprovante aparecem aqui."
            />
          }
        />
        {r.porForma.length > 0 ? (
          <dl className="yn-dl">
            {r.porForma.map((f) => (
              <div key={f.forma}>
                <dt>{f.forma === 'pix' ? 'Pago em Pix' : 'Pago em boleto'}</dt>
                <dd>
                  {dinheiro(f.pago)} · {plural(f.boletos, 'conta', 'contas')}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {r.porEmpresa.length > 1 ? (
          <dl className="yn-dl">
            {r.porEmpresa.map((e) => (
              <div key={e.empresa}>
                <dt>{rotulo('apCompany', e.empresa)}</dt>
                <dd>{dinheiro(e.pago)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>

      <section className="yn-card mkt-stack" aria-labelledby="contas-meses">
        <h2 id="contas-meses">Pago nos últimos 6 meses</h2>
        <Tabela
          colunas={[
            { chave: 'mes', titulo: 'Mês', valor: (m) => m.mes, render: (m) => nomeDoMes(m.mes) },
            { chave: 'boletos', titulo: 'Boletos', numerica: true, valor: (m) => m.boletos },
            {
              chave: 'pago',
              titulo: 'Pago',
              numerica: true,
              valor: (m) => m.pago,
              render: (m) => (m.boletos ? dinheiro(m.pago) : VAZIO),
            },
          ]}
          linhas={r.meses}
          chaveDaLinha={(m) => m.mes}
          empilhar
          legenda="Pago por mês"
        />
      </section>
    </>
  );
}

function Numero({ titulo, valor, nota }: { titulo: string; valor: string; nota: string }) {
  return (
    <div className="yn-card yn-kpi">
      <p className="yn-eyebrow">{titulo}</p>
      <p className="yn-kpi__value">{valor}</p>
      <p className="yn-muted text-sm">{nota}</p>
    </div>
  );
}

/** A foto não deu valor ou data: a pessoa completa olhando o comprovante, e o sistema procura o boleto de novo. */
function CompletarComprovante({
  comprovante: c,
  aoMudar,
}: {
  comprovante: Comprovante;
  aoMudar: () => void;
}) {
  const { avisar } = useToast();
  const [valor, setValor] = useState(c.valor === null ? '' : valorNoCampo(c.valor));
  const [pagoEm, setPagoEm] = useState(c.pagoEm ?? '');
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const centavos = centavosDigitados(valor);
  const valorRuim = tentou && centavos === null;
  const faltaData = tentou && !pagoEm;

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setTentou(true);
    if (centavos === null || !pagoEm) return;
    setGravando(true);
    const r = await chamar<{ code: string; link_status: Comprovante['vinculo']; bill_code: string | null }>(
      'ap_update_receipt',
      { p_id: c.id, p: { amount_cents: centavos, paid_on: pagoEm } },
    );
    setGravando(false);
    avisar(
      r.ok
        ? textoDoResultado({
            codigo: r.dados.code,
            vinculo: r.dados.link_status,
            boleto: r.dados.bill_code,
            agendado: c.agendado,
          })
        : r.mensagem,
    );
    if (r.ok) aoMudar();
  };

  return (
    <form className="yn-form-grid mkt-completar" onSubmit={(e) => void salvar(e)} noValidate>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${c.id}-valor`}>
          Valor pago
        </label>
        <input
          id={`${c.id}-valor`}
          className="yn-input"
          inputMode="decimal"
          placeholder="0,00"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          aria-invalid={valorRuim || undefined}
          aria-describedby={valorRuim ? `${c.id}-valor-erro` : undefined}
        />
        {valorRuim ? (
          <span className="yn-error" id={`${c.id}-valor-erro`}>
            Informe o valor, no formato 1.234,56.
          </span>
        ) : null}
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${c.id}-data`}>
          Data do pagamento
        </label>
        <input
          id={`${c.id}-data`}
          className="yn-input"
          type="date"
          value={pagoEm}
          onChange={(e) => setPagoEm(e.target.value)}
          aria-invalid={faltaData || undefined}
          aria-describedby={faltaData ? `${c.id}-data-erro` : undefined}
        />
        {faltaData ? (
          <span className="yn-error" id={`${c.id}-data-erro`}>
            Informe a data.
          </span>
        ) : null}
      </div>
      <div className="mkt-actions mkt-actions--fim yn-field--full">
        <button className="yn-btn yn-btn--secondary" type="submit" disabled={gravando} aria-busy={gravando}>
          Completar e procurar o boleto
        </button>
      </div>
    </form>
  );
}

/**
 * Pesquisa em todas as contas (decisão 0079, pedido do dono: "pesquisar todos de todos os boletos, até dos pagos e não
 * pagos"). Guarda na URL (?busca=) depois de uma pausa na digitação.
 */
function CampoDePesquisa({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  useEffect(() => {
    if (texto.trim() === valor.trim()) return;
    const t = window.setTimeout(() => aoMudar(texto.trim()), 350);
    return () => window.clearTimeout(t);
  }, [texto, valor, aoMudar]);
  return (
    <div className="mkt-filtro mkt-filtro--pesquisa">
      <label className="yn-eyebrow" htmlFor="contas-pesquisa">
        Pesquisar em todas
      </label>
      <div className="yn-input-wrap">
        <Search strokeWidth={1.75} aria-hidden="true" />
        <input
          id="contas-pesquisa"
          className="yn-input"
          type="search"
          placeholder="Código, nome, valor, linha ou CNPJ"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
    </div>
  );
}
