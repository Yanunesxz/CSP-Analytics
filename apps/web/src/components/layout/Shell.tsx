/**
 * Casca (.yn-shell) do padrão, modelo gaveta: menu lateral, scrim, coluna principal com faixas
 * (modo demonstração, versão nova), barra do topo, .yn-content com a rota e o crédito "Criado por
 * Yan Nunes", obrigatório em sistema de cliente (decisão 0039).
 * O script da casca vira estado: navAberta (data-nav="open") e menuRecolhido (data-sidebar="collapsed",
 * guardado em localStorage "menu-recolhido").
 */

import { Moon, RefreshCw, Sun } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { store } from '../../data/store';
import { useSessao } from '../../lib/auth';
import { alternarTema } from '../../lib/tema';
import { recarregar, useVersaoNova } from '../../lib/versao';
import { Esqueleto } from '../ui/Esqueleto';
import { ToastProvider, useToast } from '../ui/ToastRegion';
import { Entrar, PerfilComFalha, SemAcesso } from './Entrar';
import { PaginaProvider } from './pagina';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

function lerRecolhido(): boolean {
  try {
    return Boolean(localStorage.getItem('menu-recolhido'));
  } catch {
    return false;
  }
}

function FaixaDemonstracao() {
  const { avisar } = useToast();
  if (!store.demonstracao) return null;
  return (
    <div className="yn-banner" role="status">
      <p>
        {store.comDadosDeExemplo
          ? 'Modo demonstração · dados de exemplo'
          : 'Modo demonstração · sem dados de exemplo'}
      </p>
      {store.comDadosDeExemplo ? (
        <button
          className="yn-btn yn-btn--sm yn-btn--secondary"
          type="button"
          onClick={() => {
            store.recomecar();
            avisar('Dados de exemplo restaurados.');
          }}
        >
          Recomeçar
        </button>
      ) : null}
    </div>
  );
}

function FaixaVersaoNova() {
  const nova = useVersaoNova();
  if (!nova) return null;
  return (
    <div className="yn-banner" data-tone="info" role="status">
      <RefreshCw strokeWidth={1.75} aria-hidden="true" />
      <p>Versão nova disponível. Atualize para continuar com a versão mais recente.</p>
      <button className="yn-btn yn-btn--sm yn-btn--secondary" type="button" onClick={recarregar}>
        Atualizar
      </button>
    </div>
  );
}

function Credito() {
  return (
    <footer className="yn-credit">
      Criado por{' '}
      <a href="https://github.com/Yanunesxz" rel="noopener" target="_blank">
        Yan Nunes
      </a>
    </footer>
  );
}

/** A tela de quem ainda não entrou: a assinatura, o tema e o cartão no meio, sem a casca do sistema. */
function Porta({ children }: { children: ReactNode }) {
  return (
    <div className="mkt-porta">
      <FaixaVersaoNova />
      <header className="mkt-porta__topo">
        <div className="yn-sidebar__brand">
          <span>CSP</span>
          <span className="yn-sidebar__product">MKT</span>
        </div>
        <button
          className="yn-btn yn-btn--ghost yn-btn--icon"
          type="button"
          data-alternar-tema
          aria-label="Alternar tema claro e escuro"
          onClick={alternarTema}
        >
          <Moon strokeWidth={1.75} aria-hidden="true" className="yn-only-light" />
          <Sun strokeWidth={1.75} aria-hidden="true" className="yn-only-dark" />
        </button>
      </header>
      <main className="mkt-porta__meio">{children}</main>
      <Credito />
    </div>
  );
}

function Casca() {
  const { perfil, carregando, modo, semAcesso, erro } = useSessao();
  const location = useLocation();
  const [navAberta, setNavAberta] = useState(false);
  const [menuRecolhido, setMenuRecolhido] = useState(lerRecolhido);

  const definirGaveta = useCallback((aberta: boolean) => {
    setNavAberta(aberta);
    if (aberta) {
      window.setTimeout(() => document.querySelector<HTMLAnchorElement>('.yn-nav a')?.focus(), 0);
    } else {
      document.querySelector<HTMLButtonElement>('.yn-nav-toggle')?.focus();
    }
  }, []);

  const definirRecolhido = useCallback((sim: boolean) => {
    setMenuRecolhido(sim);
    try {
      localStorage.setItem('menu-recolhido', sim ? '1' : '');
    } catch {
      /* sem localStorage: vale só nesta aba */
    }
  }, []);

  // Fecha a gaveta e volta ao topo ao trocar de tela. Com #âncora, quem rola é a tela de destino.
  useEffect(() => {
    setNavAberta(false);
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [location.pathname]);

  // Esc fecha a gaveta
  useEffect(() => {
    if (!navAberta) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') definirGaveta(false);
    };
    addEventListener('keydown', aoTeclar);
    return () => removeEventListener('keydown', aoTeclar);
  }, [navAberta, definirGaveta]);

  // Sem login (modo Supabase), a tela é só a porta: nada de menu, marca ou visão de quem ainda não entrou.
  if (!carregando && !perfil && modo === 'supabase')
    return <Porta>{erro ? <PerfilComFalha codigo={erro} /> : semAcesso ? <SemAcesso /> : <Entrar />}</Porta>;

  const conteudo: ReactNode = carregando ? <Esqueleto variante="tela" /> : <Outlet />;

  return (
    <div
      className="yn-shell"
      data-nav={navAberta ? 'open' : undefined}
      data-sidebar={menuRecolhido ? 'collapsed' : undefined}
    >
      <Sidebar
        recolhido={menuRecolhido}
        aoRecolher={() => definirRecolhido(!menuRecolhido)}
        aoNavegar={() => setNavAberta(false)}
        aoEscolherMarca={() => {
          if (navAberta) definirGaveta(false);
        }}
      />
      <div className="yn-scrim" aria-hidden="true" onClick={() => definirGaveta(false)} />
      <div className="yn-main">
        <FaixaDemonstracao />
        <FaixaVersaoNova />
        <Topbar navAberta={navAberta} aoAbrirMenu={() => definirGaveta(!navAberta)} />
        <main className="yn-content">{conteudo}</main>
        <Credito />
      </div>
    </div>
  );
}

export function Shell() {
  return (
    <ToastProvider>
      <PaginaProvider>
        <Casca />
      </PaginaProvider>
    </ToastProvider>
  );
}
