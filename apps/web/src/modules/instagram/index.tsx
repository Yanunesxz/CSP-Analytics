/**
 * Instagram (/instagram), só leitura na v1: por perfil (Corpo Sensual, Plumene; "As duas" mostra
 * os dois lado a lado) seguidores e saldo no período, alcance, impressões, engajamento e salvos;
 * seguidores e alcance por dia; e os posts do período por alcance e engajamento.
 *
 * Toda conta vem do banco (`api.kpi_instagram`, modo Supabase, com o investimento da Meta por plataforma de
 * veiculação) ou de `painelInstagram` (data/queries/instagram.ts, modo demonstração). A marca vem do menu, o período
 * da barra de filtros, a visão do topo; tudo na URL. `?estado=` é honrado por useConsulta + Tela.
 */

import { Camera } from 'lucide-react';
import type { ApiKpiInstagram } from '@csp-mkt/shared';
import { PageHeader } from '../../components/layout/pagina';
import { BarraDeFiltros, Tela } from '../../components/ui';
import { useConsultaDaApi, type ConsultaDaApi } from '../../data/api';
import { painelInstagram, type PainelInstagram } from '../../data/queries/instagram';
import { painelInstagramDaApi } from '../../data/queries/instagram-api';
import { useConsulta } from '../../data/store';
import { modoDeAcesso } from '../../lib/auth';
import { useFiltros } from '../../lib/url-state';
import { Anuncios } from './Anuncios';
import { Avisos } from './Avisos';
import { Graficos } from './Graficos';
import { Perfis } from './Perfis';
import { Posts } from './Posts';

const ultimaLeitura = (r: ApiKpiInstagram) => r.source.last_success_at;

/** Modo Supabase: o painel vem de api.kpi_instagram. */
function useDoBanco(): ConsultaDaApi<PainelInstagram> {
  return useConsultaDaApi('kpi_instagram', painelInstagramDaApi, ultimaLeitura);
}

/** Modo demonstração: a consulta pura sobre o store. */
function useDaDemonstracao(): ConsultaDaApi<PainelInstagram> {
  return { resultado: useConsulta(painelInstagram), recarregar: () => undefined };
}

// O modo não muda com a página aberta: a escolha é feita uma vez, fora do componente.
const usePainel = modoDeAcesso() === 'supabase' ? useDoBanco : useDaDemonstracao;

export default function Instagram() {
  const { resultado: r, recarregar } = usePainel();

  return (
    <>
      <PageHeader
        grupo="Canais"
        titulo="Instagram"
        atualizadoEm={r.dados?.conector?.lastSyncAt ?? r.atualizadoEm}
      />
      {/* O Instagram só se filtra por marca (menu) e período: não há canal, campanha nem operador. */}
      <BarraDeFiltros campos={[]} />
      <Tela
        resultado={r}
        esqueleto="tela"
        aoTentarDeNovo={modoDeAcesso() === 'supabase' && !r.filtros.estado ? recarregar : undefined}
        vazio={{
          icone: Camera,
          titulo: 'Nenhum número do Instagram ainda',
          texto: 'Os números dos perfis aparecem aqui depois que o conector do Instagram sincronizar.',
        }}
      >
        {(painel, estado) => <Conteudo painel={painel} estado={estado} />}
      </Tela>
    </>
  );
}

function Conteudo({ painel, estado }: { painel: PainelInstagram; estado: 'ok' | 'sem-dados' }) {
  const { filtros } = useFiltros();
  const deltaTexto = filtros.comparar ? painel.intervalo.rotuloAnterior : undefined;

  return (
    <>
      <Avisos painel={painel} />
      <Perfis perfis={painel.perfis} deltaTexto={deltaTexto} />
      {painel.anuncios ? <Anuncios anuncios={painel.anuncios} deltaTexto={deltaTexto} /> : null}
      <Graficos perfis={painel.perfis} estado={estado} />
      <Posts posts={painel.posts} mostrarMarca={filtros.marca === 'todas'} estado={estado} />
    </>
  );
}
