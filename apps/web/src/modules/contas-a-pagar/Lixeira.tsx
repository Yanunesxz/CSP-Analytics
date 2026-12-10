/**
 * Lixeira (decisão 0070, pedido do dono: "coloca ngc da lixeira"): o boleto e o comprovante excluídos nos últimos
 * 90 dias, com "Restaurar". O boleto volta como estava; o comprovante volta sem boleto ligado, para ligar de novo.
 * Só quem confere (dono e sócio).
 */

import { RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { rotulo, type EmpresaDeConta } from '@csp-mkt/shared';
import { Vazio, useToast } from '../../components/ui';
import { data, dataHora, dinheiro } from '../../lib/format';
import { chamar } from './acoes';

interface Excluido {
  id: string;
  code: string;
  amount_cents: number | null;
  deleted_at: string;
  deleted_by: string | null;
  file_path: string | null;
  company?: EmpresaDeConta | null;
  beneficiary?: string | null;
  due_on?: string | null;
  payee?: string | null;
  paid_on?: string | null;
  kept_code?: string | null;
}

interface Lixo {
  bills: Excluido[];
  receipts: Excluido[];
}

/** O que mostrar de cada item excluído, numa linha. */
export function descricaoDoExcluido(tipo: 'bill' | 'receipt', x: Excluido): string {
  const valor = x.amount_cents === null ? 'valor a cadastrar' : dinheiro(x.amount_cents);
  if (tipo === 'bill') {
    return [
      x.company ? rotulo('apCompany', x.company) : null,
      x.beneficiary ?? 'Beneficiário a cadastrar',
      valor,
      x.due_on ? `vence ${data(x.due_on)}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return [
    x.payee ? `para ${x.payee}` : 'Recebedor a cadastrar',
    valor,
    x.paid_on ? `pago em ${data(x.paid_on)}` : null,
    x.kept_code ? `repetido de ${x.kept_code}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Lixeira({ aoMudar }: { aoMudar: () => void }) {
  const { avisar } = useToast();
  const [lixo, setLixo] = useState<Lixo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [restaurando, setRestaurando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    const r = await chamar<Lixo>('ap_trash', {});
    if (r.ok) setLixo(r.dados);
    else setErro(r.mensagem);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const restaurar = async (tipo: 'bill' | 'receipt', x: Excluido) => {
    setRestaurando(x.id);
    const r = await chamar('ap_restore', { p_kind: tipo, p_id: x.id });
    setRestaurando(null);
    avisar(
      r.ok
        ? tipo === 'bill'
          ? `${x.code} voltou para as contas.`
          : `${x.code} voltou para Comprovantes a conferir.`
        : r.mensagem,
    );
    await carregar();
    if (r.ok) aoMudar();
  };

  if (erro) {
    return (
      <Vazio
        erro
        icone={Trash2}
        titulo="Não deu para abrir a lixeira"
        texto={erro}
        aoTentarDeNovo={() => void carregar()}
      />
    );
  }
  if (!lixo) {
    return (
      <section className="yn-card mkt-stack" aria-busy="true" aria-label="Lixeira">
        <div className="yn-skeleton" style={{ width: '60%' }} />
        <div className="yn-skeleton" style={{ width: '40%' }} />
      </section>
    );
  }
  if (lixo.bills.length === 0 && lixo.receipts.length === 0) {
    return (
      <Vazio
        icone={Trash2}
        titulo="A lixeira está vazia"
        texto="O documento ou comprovante excluído fica aqui por 90 dias, para restaurar se precisar."
      />
    );
  }

  const grupo = (tipo: 'bill' | 'receipt', titulo: string, itens: Excluido[]) =>
    itens.length === 0 ? null : (
      <section className="yn-card mkt-stack" aria-label={titulo}>
        <h2>{titulo}</h2>
        <dl className="yn-dl yn-dl--rows">
          {itens.map((x) => (
            <div key={x.id}>
              <dt>
                <strong>{x.code}</strong> · {descricaoDoExcluido(tipo, x)}
                <span className="yn-muted text-sm" style={{ display: 'block' }}>
                  Excluído em {dataHora(x.deleted_at)}
                  {x.deleted_by ? ` por ${x.deleted_by}` : ''}
                </span>
              </dt>
              <dd>
                <button
                  className="yn-btn yn-btn--secondary yn-btn--sm"
                  type="button"
                  disabled={restaurando !== null}
                  aria-busy={restaurando === x.id}
                  onClick={() => void restaurar(tipo, x)}
                >
                  <RotateCcw strokeWidth={1.75} aria-hidden="true" />
                  Restaurar
                </button>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    );

  return (
    <div className="mkt-stack">
      <p className="yn-muted text-sm">
        O que foi excluído nos últimos 90 dias. O boleto volta como estava; o comprovante volta para
        Comprovantes a conferir, sem boleto ligado.
      </p>
      {grupo('bill', 'Boletos e Pix excluídos', lixo.bills)}
      {grupo('receipt', 'Comprovantes excluídos', lixo.receipts)}
    </div>
  );
}
