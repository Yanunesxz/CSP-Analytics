/**
 * Rota protegida por papel (decisão 0011): a mesma regra de packages/shared que esconde o item
 * do menu. A tela esconder não é segurança: a RLS da fase 3 confere o papel de novo no banco.
 */

import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { pode, type Acao } from '@csp-mkt/shared';
import { useSessao } from '../../lib/auth';
import { Esqueleto } from '../ui/Esqueleto';
import { Vazio } from '../ui/Vazio';

/**
 * `desvio`: para onde vai quem não pode e ainda vê números. O Visualizador entra pelo Resumo simples quando abre o
 * início (decisão 0055), em vez de dar de cara com "sem acesso".
 */
export function RotaProtegida({
  acao,
  desvio,
  children,
}: {
  acao: Acao;
  desvio?: string;
  children: ReactNode;
}) {
  const { perfil, carregando } = useSessao();
  const { search } = useLocation();
  if (carregando) return <Esqueleto variante="tela" />;
  if (!pode(perfil?.role, acao)) {
    if (desvio && pode(perfil?.role, 'ver_numeros'))
      return <Navigate to={{ pathname: desvio, search }} replace />;
    // O Financeiro (decisão 0056) só tem o Contas a Pagar: o início e o Resumo levam para lá.
    if (desvio && pode(perfil?.role, 'ver_contas'))
      return <Navigate to={{ pathname: '/contas', search }} replace />;
    return (
      <Vazio
        icone={Lock}
        titulo="Você não tem acesso a esta tela"
        texto="Peça ao dono do sistema para liberar o seu papel em Usuários."
      />
    );
  }
  return <>{children}</>;
}
