/**
 * Comprovantes ligados à conta, no "Editar" (decisão 0074, pedido do dono: "lance o excluir comprovante"). Lista o que
 * está ligado (api.ap_bill_receipts), abre o arquivo e, para quem confere, exclui com confirmação na própria linha
 * (api.ap_delete_receipt: a cópia fica guardada e vai para a Lixeira; se era o único, a conta volta a pendente).
 */

import { FileText, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { data, dinheiro } from '../../lib/format';
import { abrirArquivo, chamar } from './acoes';

export interface ComprovanteDaConta {
  id: string;
  code: string;
  is_scheduled: boolean;
  amount_cents: number | null;
  paid_on: string | null;
  /** Cheque sem foto (decisão 0083) não tem arquivo. */
  file_path: string | null;
  file_name: string | null;
  payment_kind?: 'document' | 'cheque';
  check_number?: string | null;
  check_bank?: string | null;
}

/** O que a conta vira ao excluir: só o último do tipo muda a conta. */
export function efeitoDaExclusao(lista: ComprovanteDaConta[], c: ComprovanteDaConta): string {
  const outros = lista.filter((x) => x.id !== c.id && x.is_scheduled === c.is_scheduled).length;
  if (outros > 0) return 'A conta continua como está (tem outro comprovante igual).';
  return c.is_scheduled ? 'A conta deixa de ser agendada.' : 'A conta volta a pendente.';
}

export function ComprovantesDaConta({
  idDaConta,
  podeExcluir,
  aoExcluir,
}: {
  idDaConta: string;
  podeExcluir: boolean;
  aoExcluir: (codigo: string) => void;
}) {
  const [lista, setLista] = useState<ComprovanteDaConta[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    let vivo = true;
    void chamar<ComprovanteDaConta[]>('ap_bill_receipts', { p_bill: idDaConta }).then((r) => {
      if (!vivo) return;
      if (r.ok) setLista(r.dados);
      else setErro(r.mensagem);
    });
    return () => {
      vivo = false;
    };
  }, [idDaConta]);

  const excluir = async (c: ComprovanteDaConta) => {
    setExcluindo(true);
    setErro(null);
    const r = await chamar('ap_delete_receipt', { p_id: c.id });
    setExcluindo(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    aoExcluir(c.code);
  };

  if (erro) {
    return (
      <div className="yn-alert" data-tone="danger" role="alert">
        <div>{erro}</div>
      </div>
    );
  }
  if (!lista || lista.length === 0) return null;

  return (
    <div className="yn-field mkt-stack">
      <span className="yn-label">Comprovantes ligados</span>
      {lista.map((c) => (
        <div key={c.id} className="mkt-stack">
          <div className="mkt-actions">
            <span className="text-sm">
              {c.code} ·{' '}
              {c.payment_kind === 'cheque'
                ? `Cheque nº ${c.check_number ?? ''}${c.check_bank ? ` (${c.check_bank})` : ''}`
                : c.is_scheduled
                  ? 'Agendamento'
                  : 'Pagamento'}
              {c.amount_cents !== null ? ` · ${dinheiro(c.amount_cents)}` : ''}
              {c.paid_on ? ` · ${data(c.paid_on)}` : ''}
            </span>
            {c.file_path ? (
              <button
                className="yn-btn yn-btn--ghost yn-btn--sm"
                type="button"
                onClick={() => c.file_path && void abrirArquivo(c.file_path)}
              >
                <FileText strokeWidth={1.75} aria-hidden="true" />
                Ver
              </button>
            ) : null}
            {podeExcluir ? (
              <button
                className="yn-btn yn-btn--danger yn-btn--sm"
                type="button"
                disabled={excluindo}
                onClick={() => setConfirmar(c.id)}
              >
                <Trash2 strokeWidth={1.75} aria-hidden="true" />
                Excluir
              </button>
            ) : null}
          </div>
          {confirmar === c.id ? (
            <div className="yn-alert" data-tone="danger" role="alert">
              <div className="mkt-stack">
                <div>
                  <strong className="yn-alert__title">Excluir o {c.code}?</strong>
                  {efeitoDaExclusao(lista, c)} Uma cópia fica na Lixeira por 90 dias.
                </div>
                <div className="mkt-actions">
                  <button
                    className="yn-btn yn-btn--secondary yn-btn--sm"
                    type="button"
                    disabled={excluindo}
                    onClick={() => setConfirmar(null)}
                  >
                    Manter
                  </button>
                  <button
                    className="yn-btn yn-btn--danger yn-btn--sm"
                    type="button"
                    disabled={excluindo}
                    aria-busy={excluindo}
                    onClick={() => void excluir(c)}
                  >
                    Excluir {c.code}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
