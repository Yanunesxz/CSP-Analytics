/**
 * Resumo simples (rota /resumo): uma tela para mandar a quem não trabalha com marketing. Diz, em
 * frases e em quatro números, quanto foi gasto em anúncio, o que esse gasto trouxe (pessoas
 * interessadas e clientes novos), quanto custou cada cliente novo e quanto voltou; depois, para onde
 * o dinheiro foi (canal, marca e campanha por campanha) e o que cada palavra quer dizer.
 *
 * Os números são os mesmos da Visão geral e da Chegada de clientes (tarefa T1), com outro nome.
 * A tela só lê: a única ação é copiar o link, com a marca e o período, para enviar.
 *
 * No modo Supabase: filtros no topo (marca, ver dia a dia ou mês, enviado ou faturado), depois o mês corrente em
 * poucas palavras, o enviado e o faturado lado a lado, e embaixo o dia a dia dos últimos 14 dias (api.kpi_days) ou
 * o mês (api.kpi_months: números, gráfico, funil, canais, vendedores e uma linha por mês); no fim, para quem vê as
 * contas, quanto entrou e quanto saiu (api.ap_in_out, decisão 0088). O modo demonstração continua com o resumo do período, sobre o store.
 */

import { Copy, RefreshCw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { PageHeader } from '../../components/layout/pagina';
import { BarraDeFiltros, Tela, useToast } from '../../components/ui';
import { resumoSimples } from '../../data/queries/resumo-simples';
import { useConsultaDaApi, type ConsultaDaApi } from '../../data/api';
import {
  diferencasDaApi,
  mesAMesDaApi,
  type DiferencasDosMeses,
  type MesAMes,
} from '../../data/queries/mes-a-mes-api';
import { useConsulta } from '../../data/store';
import { modoDeAcesso, useSessao } from '../../lib/auth';
import { pode, type ApiKpiMonths, type ApiKpiMonthsCompare } from '@csp-mkt/shared';
import { EmPoucasPalavras } from './EmPoucasPalavras';
import { Numeros } from './Numeros';
import { OndeFoiGasto } from './OndeFoiGasto';
import { NoCelular } from './NoCelular';
import { Palavras } from './Palavras';
import { Campanhas, PorCanalEMarca } from './Tabelas';
import { EmPoucasPalavrasDoBanco, MesAMesDoBanco, mesesComDado } from './MesAMes';
import { FiltrosDoResumo, useVerNoResumo } from './Filtros';
import { EnviadoEFaturado } from './EnviadoEFaturado';
import { DiaADiaDoBanco } from './DiaADia';
import { filtroDoPedido, useTipoDePedido } from './pedido';
import { linkDoResumo } from './textos';
import { EntrouESaiu } from './EntrouESaiu';

// O modo não muda com a página aberta: a escolha é feita uma vez, fora do componente.
const DO_BANCO = modoDeAcesso() === 'supabase';

/**
 * Lê o mês a mês dos dois tipos (enviado e faturado): o do seletor desenha a tela e os dois juntos fazem o
 * "Enviado e faturado, lado a lado".
 */
function useMesAMes(): {
  principal: ConsultaDaApi<MesAMes>;
  enviado: ConsultaDaApi<MesAMes>;
  faturado: ConsultaDaApi<MesAMes>;
} {
  const tipo = useTipoDePedido();
  const atualizado = (r: ApiKpiMonths) => r.updated_at;
  const enviado = useConsultaDaApi('kpi_months', mesAMesDaApi, atualizado, filtroDoPedido('enviado'));
  const faturado = useConsultaDaApi('kpi_months', mesAMesDaApi, atualizado, filtroDoPedido('faturado'));
  return { principal: tipo === 'faturado' ? faturado : enviado, enviado, faturado };
}

/** A diferença faturado − enviado de cada mês, feita no banco. */
function useDiferencas(): ConsultaDaApi<DiferencasDosMeses> {
  return useConsultaDaApi('kpi_months_compare', diferencasDaApi, (r: ApiKpiMonthsCompare) => r.updated_at);
}

export default function ResumoSimples() {
  return DO_BANCO ? <ResumoDoBanco /> : <ResumoDaDemonstracao />;
}

function useCopiarLink(filtros: Parameters<typeof linkDoResumo>[1]) {
  const { avisar } = useToast();
  const { marca, periodo, comparar } = filtros;
  const copiarLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(linkDoResumo(window.location.origin, { marca, periodo, comparar }));
      avisar('Link copiado. Cole na conversa para enviar.');
    } catch {
      avisar('Não deu para copiar: copie o endereço da barra do navegador.', { tom: 'danger' });
    }
  }, [marca, periodo, comparar, avisar]);
  return useMemo(
    () => (
      <button className="yn-btn yn-btn--secondary" type="button" onClick={copiarLink}>
        <Copy strokeWidth={1.75} aria-hidden="true" />
        Copiar link
      </button>
    ),
    [copiarLink],
  );
}

const VAZIO_DO_RESUMO = {
  titulo: 'Nenhum número ainda',
  texto:
    'O resumo aparece quando os conectores trazem os primeiros dados. Veja o que falta ligar em Conectores.',
};

/**
 * "Atualizar" (pedido do dono, no lugar de "Copiar link" no banco): lê de novo o dia a dia e os meses do banco. Não
 * dispara a leitura do CRM: o que entra no banco depende do worker (o aviso do Dia a dia diz quando foi a última).
 */
function BotaoAtualizar({ aoAtualizar, lendo }: { aoAtualizar: () => void; lendo: boolean }) {
  return (
    <button
      className="yn-btn yn-btn--secondary"
      type="button"
      onClick={aoAtualizar}
      disabled={lendo}
      aria-busy={lendo || undefined}
    >
      {lendo ? null : <RefreshCw strokeWidth={1.75} aria-hidden="true" />}
      {lendo ? 'Atualizando' : 'Atualizar'}
    </button>
  );
}

function ResumoDoBanco() {
  const { principal, enviado, faturado } = useMesAMes();
  const { resultado, recarregar } = principal;
  const { perfil } = useSessao();
  const veContas = pode(perfil?.role, 'ver_contas');
  const ver = useVerNoResumo();
  // Trocar a chave monta o Dia a dia de novo, e ele lê de novo do banco.
  const [vez, setVez] = useState(0);
  const diferencas = useDiferencas();
  const recarregarEnviado = enviado.recarregar;
  const recarregarFaturado = faturado.recarregar;
  const recarregarDiferencas = diferencas.recarregar;
  const atualizar = useCallback(() => {
    setVez((v) => v + 1);
    recarregarEnviado();
    recarregarFaturado();
    recarregarDiferencas();
  }, [recarregarEnviado, recarregarFaturado, recarregarDiferencas]);
  const acao = <BotaoAtualizar aoAtualizar={atualizar} lendo={resultado.estado === 'carregando'} />;
  const lendoLadoALado =
    faturado.resultado.estado === 'carregando' || enviado.resultado.estado === 'carregando';
  return (
    <>
      <PageHeader grupo="Início" titulo="Resumo simples" acao={acao} atualizadoEm={resultado.atualizadoEm} />
      {/* Pedido do dono (04/12/2026): os filtros juntos, bem em cima; depois as frases, o enviado e o faturado, e só
          então o dia a dia ou o mês, como escolhido em "Ver". */}
      <FiltrosDoResumo />
      <Tela resultado={resultado} aoTentarDeNovo={recarregar} vazio={VAZIO_DO_RESUMO}>
        {(r) => (
          <>
            <EmPoucasPalavrasDoBanco r={r} filtros={resultado.filtros} />
            <EnviadoEFaturado
              enviado={mesesComDado(enviado.resultado.dados?.meses ?? r.meses)}
              faturado={faturado.resultado.dados?.meses ?? null}
              diferencas={diferencas.resultado.dados?.porMes ?? null}
              carregandoFaturado={lendoLadoALado}
            />
          </>
        )}
      </Tela>
      {ver === 'dia' ? (
        <DiaADiaDoBanco key={vez} />
      ) : resultado.dados && resultado.estado !== 'carregando' && resultado.estado !== 'erro' ? (
        <MesAMesDoBanco r={resultado.dados} />
      ) : null}
      {resultado.dados ? (
        <>
          <Palavras />
          <NoCelular />
        </>
      ) : null}
      {/* Pedido do dono (14/12/2026, decisão 0088): no final, quanto entrou e quanto saiu. Só quem vê as contas. */}
      {veContas ? <EntrouESaiu key={vez} /> : null}
    </>
  );
}

function ResumoDaDemonstracao() {
  const resultado = useConsulta(resumoSimples);
  const acao = useCopiarLink(resultado.filtros);

  return (
    <>
      <PageHeader grupo="Início" titulo="Resumo simples" acao={acao} atualizadoEm={resultado.atualizadoEm} />
      <BarraDeFiltros campos={[]} />
      <Tela resultado={resultado} vazio={VAZIO_DO_RESUMO}>
        {(r, estado) => (
          <>
            <EmPoucasPalavras r={r} filtros={resultado.filtros} />
            <Numeros r={r} />
            <OndeFoiGasto r={r} semDados={estado === 'sem-dados'} />
            <PorCanalEMarca r={r} />
            <Campanhas r={r} semDados={estado === 'sem-dados'} />
            <Palavras />
            <NoCelular />
          </>
        )}
      </Tela>
    </>
  );
}
