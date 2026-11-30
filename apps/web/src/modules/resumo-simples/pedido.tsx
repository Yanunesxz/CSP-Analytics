/**
 * Pedido enviado ou faturado no Resumo (`?pedido=faturado`). O banco filtra (`order_kind` em `api.kpi_months`); aqui só
 * o seletor e as palavras. O CRM não guarda a data do faturamento: o faturado conta no dia do envio. Enquanto o app
 * dos representantes acerta o faturado, a opção diz "em ajuste".
 */

import { useSearchParams } from 'react-router-dom';

export type TipoDePedido = 'enviado' | 'faturado';

export function useTipoDePedido(): TipoDePedido {
  const [params] = useSearchParams();
  return params.get('pedido') === 'faturado' ? 'faturado' : 'enviado';
}

/** O filtro do banco para o tipo: nada no enviado (o padrão). */
export function filtroDoPedido(tipo: TipoDePedido): Record<string, string> | undefined {
  return tipo === 'faturado' ? { order_kind: 'invoiced' } : undefined;
}

export const PALAVRAS_DO_PEDIDO: Record<
  TipoDePedido,
  { titulo: string; um: string; varios: string; aviso: string }
> = {
  enviado: {
    titulo: 'Pedidos enviados',
    um: 'pedido enviado',
    varios: 'pedidos enviados',
    aviso: 'Valor dos pedidos enviados, não faturado.',
  },
  faturado: {
    titulo: 'Pedidos faturados',
    um: 'pedido faturado',
    varios: 'pedidos faturados',
    aviso: 'Valor dos pedidos faturados (em ajuste no app), contados no dia do envio.',
  },
};

const OPCOES: Array<{ tipo: TipoDePedido; rotulo: string }> = [
  { tipo: 'enviado', rotulo: 'Enviado' },
  { tipo: 'faturado', rotulo: 'Faturado (em ajuste)' },
];

export function SeletorDePedido() {
  const tipo = useTipoDePedido();
  const [, setParams] = useSearchParams();
  const escolher = (proximo: TipoDePedido) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        if (proximo === 'enviado') p.delete('pedido');
        else p.set('pedido', proximo);
        return p;
      },
      { replace: true },
    );
  return (
    <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="Pedidos contados">
      {OPCOES.map((o) => (
        <button key={o.tipo} type="button" aria-pressed={tipo === o.tipo} onClick={() => escolher(o.tipo)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/* ---------- Em "Quem mais vendeu" ---------- */

/** O tipo do card "Quem mais vendeu" (`?vendas=`): troca ali mesmo; sem escolha, segue o do topo. */
export function useTipoDaVenda(): TipoDePedido {
  const [params] = useSearchParams();
  const doTopo = useTipoDePedido();
  const v = params.get('vendas');
  return v === 'faturado' || v === 'enviado' ? v : doTopo;
}

export function SeletorDaVenda() {
  const tipo = useTipoDaVenda();
  const [, setParams] = useSearchParams();
  const escolher = (proximo: TipoDePedido) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual);
        p.set('vendas', proximo);
        return p;
      },
      { replace: true },
    );
  return (
    <div className="yn-segmented mkt-segmentado-cheio" role="group" aria-label="Vendas contadas">
      {OPCOES.map((o) => (
        <button key={o.tipo} type="button" aria-pressed={tipo === o.tipo} onClick={() => escolher(o.tipo)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}
