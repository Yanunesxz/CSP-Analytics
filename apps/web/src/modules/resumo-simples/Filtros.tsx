/**
 * Os filtros do Resumo no banco, todos juntos no topo, antes de qualquer número (pedido do dono em 04/12/2026: "filtro
 * bem em cima antes de mostrar tudo"). Três escolhas, cada uma com o nome em cima: a marca, o que ver (o dia a dia dos
 * últimos 14 dias ou o mês) e como contar os pedidos (enviado ou faturado). Tudo fica na URL (`?marca=`, `?ver=`,
 * `?pedido=`), para o link funcionar quando compartilhado.
 */

import { useSearchParams } from 'react-router-dom';
import { SeletorDeMarca } from './MaisDoMes';
import { SeletorDePedido } from './pedido';

export type VerNoResumo = 'dia' | 'mes';

/** O que o Resumo mostra embaixo das frases: o dia a dia (padrão) ou o mês. */
export function verDaUrl(valor: string | null): VerNoResumo {
  return valor === 'mes' ? 'mes' : 'dia';
}

export function useVerNoResumo(): VerNoResumo {
  const [params] = useSearchParams();
  return verDaUrl(params.get('ver'));
}

const OPCOES: Array<{ ver: VerNoResumo; rotulo: string }> = [
  { ver: 'dia', rotulo: 'Dia a dia (14 dias)' },
  { ver: 'mes', rotulo: 'Mês' },
];

function SeletorDoQueVer() {
  const ver = useVerNoResumo();
  const [, setParams] = useSearchParams();
  const escolher = (proximo: VerNoResumo) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (proximo === 'dia') p.delete('ver');
        else p.set('ver', proximo);
        return p;
      },
      { replace: true },
    );
  return (
    <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-labelledby="filtro-ver">
      {OPCOES.map((o) => (
        <button key={o.ver} type="button" aria-pressed={ver === o.ver} onClick={() => escolher(o.ver)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export function FiltrosDoResumo() {
  return (
    <section className="yn-card mkt-filtros-do-resumo" aria-label="Filtros">
      <div className="mkt-filtro">
        <p className="yn-eyebrow">Marca</p>
        <SeletorDeMarca />
      </div>
      <div className="mkt-filtro">
        <p className="yn-eyebrow" id="filtro-ver">
          Ver
        </p>
        <SeletorDoQueVer />
      </div>
      <div className="mkt-filtro">
        <p className="yn-eyebrow">Contar pedidos</p>
        <SeletorDePedido />
      </div>
    </section>
  );
}
