/**
 * Configurações → Vendedores (só o dono, só com banco): o apelido de cada código REP-, para o top vendedores do Resumo
 * (decisão 0046). O nome vem do CRM quando ele tem (decisão 0047); o apelido do dono vale antes dele. Vale ao sair do campo ou no Enter, como o
 * resto da tela (sem botão Salvar). Lê `api.list_sellers()` e grava por `api.set_sales_rep_nickname`.
 */

import { UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { pode, type ApiSalesRep } from '@csp-mkt/shared';
import { Esqueleto, useToast, Vazio } from '../../components/ui';
import { modoDeAcesso, useSessao } from '../../lib/auth';
import { plural } from '../../lib/format';
import { codigoDoErro, supabase } from '../../lib/supabase';
import { reais } from '../resumo-simples/textos';
import { Secao } from './Secao';

const TIPO: Record<ApiSalesRep['kind'], string> = {
  internal_seller: 'Vendedora interna',
  field_rep: 'Representante',
};

/** A mensagem do erro ao gravar, pelo código do banco. */
export function erroDoApelido(codigo: string): string {
  if (codigo === 'REP-422') return 'Use até 40 letras, sem e-mail, telefone ou documento.';
  if (codigo === 'REP-403') return 'Só o dono dá nome aos vendedores.';
  if (codigo === 'REP-404') return 'Esse código não existe mais. Recarregue a página.';
  return `Não deu para salvar (${codigo}). Tente de novo.`;
}

export function SecaoDeVendedores() {
  const { perfil } = useSessao();
  if (modoDeAcesso() !== 'supabase' || !pode(perfil?.role, 'dar_apelido_ao_vendedor')) return null;
  return <Vendedores />;
}

function Vendedores() {
  const [lista, setLista] = useState<ApiSalesRep[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    const cliente = supabase();
    if (!cliente) return;
    let valendo = true;
    void cliente.rpc('list_sellers').then(({ data, error }) => {
      if (!valendo) return;
      if (error) setErro(codigoDoErro(error));
      else {
        setErro(null);
        setLista((data ?? []) as ApiSalesRep[]);
      }
    });
    return () => {
      valendo = false;
    };
  }, [vez]);

  let conteudo: ReactNode;
  if (erro)
    conteudo = (
      <Vazio
        erro
        titulo="Não deu para carregar os vendedores"
        texto="Tente de novo em alguns segundos."
        codigo={erro}
        aoTentarDeNovo={() => setVez((v) => v + 1)}
      />
    );
  else if (lista === null) conteudo = <Esqueleto variante="texto" quantidade={4} />;
  else if (lista.length === 0)
    conteudo = (
      <Vazio
        icone={UsersRound}
        titulo="Nenhum vendedor ainda"
        texto="Os códigos aparecem aqui quando o CRM trouxer o primeiro pedido com vendedor."
      />
    );
  else
    conteudo = (
      <div className="grid gap-4">
        {lista.map((v) => (
          <CampoDoVendedor key={v.code} vendedor={v} />
        ))}
      </div>
    );

  return (
    <Secao
      id="vendedores"
      titulo="Vendedores"
      descricao="O nome vem do CRM; dê um apelido só se quiser outro no Resumo. Sem nome no CRM, escreva aqui quem é. Vendedora interna é quem tem esse papel no CRM; o resto é representante."
    >
      {conteudo}
    </Secao>
  );
}

function CampoDoVendedor({ vendedor }: { vendedor: ApiSalesRep }) {
  const { avisar } = useToast();
  const [salvo, setSalvo] = useState(vendedor.nickname ?? '');
  const [valor, setValor] = useState(salvo);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const id = `apelido-${vendedor.code}`;

  const gravar = useCallback(async () => {
    const texto = valor.trim();
    if (texto === salvo || gravando) return;
    const cliente = supabase();
    if (!cliente) return;
    setGravando(true);
    const { data, error } = await cliente.rpc('set_sales_rep_nickname', {
      p_code: vendedor.code,
      p_nickname: texto,
    });
    setGravando(false);
    if (error) {
      setErro(erroDoApelido(codigoDoErro(error)));
      return;
    }
    const novo = (data as string | null) ?? '';
    setErro(null);
    setSalvo(novo);
    setValor(novo);
    avisar(novo ? `${vendedor.code} agora é ${novo}.` : `${vendedor.code} ficou sem nome.`);
  }, [valor, salvo, gravando, vendedor.code, avisar]);

  return (
    <div className="yn-field">
      <label className="yn-label" htmlFor={id}>
        {vendedor.name ? `${vendedor.name} · ` : ''}
        {vendedor.code} · {TIPO[vendedor.kind]}
      </label>
      <input
        id={id}
        className="yn-input"
        value={valor}
        maxLength={40}
        placeholder={vendedor.name ? 'Apelido (opcional)' : 'Nome do vendedor'}
        aria-invalid={erro ? 'true' : undefined}
        aria-describedby={`${id}-dica${erro ? ` ${id}-erro` : ''}`}
        aria-busy={gravando || undefined}
        onChange={(e) => setValor(e.currentTarget.value)}
        onBlur={() => void gravar()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <span className="yn-hint" id={`${id}-dica`}>
        Últimos 90 dias: {plural(vendedor.orders_90d, 'pedido', 'pedidos')}
        {vendedor.orders_90d > 0 ? `, ${reais(vendedor.orders_90d_cents)}` : ''}.
      </span>
      {erro ? (
        <span className="yn-error" id={`${id}-erro`}>
          {erro}
        </span>
      ) : null}
    </div>
  );
}
