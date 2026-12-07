/**
 * Tela que ainda não lê o banco (TELAS_SEM_BANCO), aberta pelo endereço no modo Supabase: diz isso com
 * clareza e aponta onde o número já aparece, em vez do vazio "ligue o conector".
 */

import { Link, useLocation } from 'react-router-dom';
import { telaSemBanco } from '../../rotas';
import { useFiltros } from '../../lib/url-state';
import { Vazio } from '../ui/Vazio';
import { GRUPOS_DO_MENU, grupoDaRota } from './Sidebar';
import { PageHeader } from './pagina';

const ROTULO_DO_DESTINO: Record<string, string> = {
  '/': 'Ver a Visão geral',
  '/resumo': 'Ver o Resumo simples',
};

export function AindaSemBanco() {
  const { pathname } = useLocation();
  const { linkCom } = useFiltros();
  const tela = telaSemBanco(pathname);
  const titulo =
    GRUPOS_DO_MENU.flatMap((g) => g.itens).find((i) => i.para === pathname.replace(/\/+$/, ''))?.rotulo ?? '';
  return (
    <>
      <PageHeader grupo={grupoDaRota(pathname)} titulo={titulo} />
      <Vazio
        titulo="Esta tela ainda não mostra os dados de verdade"
        texto={tela?.onde ?? ''}
        acao={
          tela?.para ? (
            <Link className="yn-btn yn-btn--secondary" to={linkCom(tela.para)}>
              {ROTULO_DO_DESTINO[tela.para] ?? 'Ver'}
            </Link>
          ) : undefined
        }
      />
    </>
  );
}
