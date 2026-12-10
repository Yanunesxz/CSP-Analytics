/**
 * "Reler valores pagos" (decisão 0072): relê os comprovantes ligados às contas pagas do mês e corrige o valor pago
 * para o líquido que saiu da conta ("Valor a pagar", depois de abatimento e desconto), nunca o valor do título.
 */
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../components/ui';
import { plural } from '../../lib/format';
import { baixarArquivo, chamar } from './acoes';
import { lerComprovante } from './EnviarComprovante';

export interface ComprovantePago {
  id: string;
  code: string;
  /** Cheque sem foto (decisão 0083): não tem o que reler. */
  file_path: string | null;
  file_name: string | null;
  amount_cents: number | null;
  paid_on: string | null;
  bill_code: string;
  bill_paid_cents: number | null;
}

/** O que muda no comprovante ligado: o valor lido, quando é outro; a data só se faltava. */
export function correcaoDoPago(
  c: Pick<ComprovantePago, 'amount_cents' | 'paid_on' | 'bill_paid_cents'>,
  lido: { valorCentavos: number | null; pagoEm: string | null },
): Record<string, string | number> | null {
  const p: Record<string, string | number> = {};
  const valor = lido.valorCentavos;
  if (valor !== null && valor > 0 && (valor !== c.amount_cents || valor !== c.bill_paid_cents)) {
    p.amount_cents = valor;
  }
  if (c.paid_on === null && lido.pagoEm) p.paid_on = lido.pagoEm;
  return Object.keys(p).length ? p : null;
}

export function RelerPagos({ mes, aoMudar }: { mes: string; aoMudar: () => void }) {
  const { avisar } = useToast();
  const [lendo, setLendo] = useState<{ feitos: number; total: number } | null>(null);

  const reler = async () => {
    setLendo({ feitos: 0, total: 0 });
    const r = await chamar<ComprovantePago[]>('ap_paid_receipts', { p_month: mes });
    if (!r.ok) {
      setLendo(null);
      avisar(r.mensagem);
      return;
    }
    const lista = r.dados.filter((c): c is ComprovantePago & { file_path: string } => c.file_path !== null);
    let corrigidos = 0;
    let falhas = 0;
    for (const [i, c] of lista.entries()) {
      setLendo({ feitos: i, total: lista.length });
      const arquivo = await baixarArquivo(c.file_path, c.file_name);
      const lido = arquivo ? await lerComprovante(arquivo).catch(() => null) : null;
      if (!lido || lido.lido.valorCentavos === null) {
        falhas++;
        continue;
      }
      const p = correcaoDoPago(c, lido.lido);
      if (!p) continue;
      const u = await chamar('ap_update_receipt', { p_id: c.id, p });
      if (u.ok) corrigidos++;
      else falhas++;
    }
    setLendo(null);
    avisar(
      lista.length === 0
        ? 'Nenhum comprovante ligado a conta paga neste mês.'
        : `${plural(lista.length, 'comprovante relido', 'comprovantes relidos')}, ` +
            `${plural(corrigidos, 'valor corrigido', 'valores corrigidos')} para o líquido pago.` +
            (falhas ? ` ${plural(falhas, 'não deu para ler', 'não deram para ler')}: confira à mão.` : ''),
    );
    aoMudar();
  };

  return (
    <button
      className="yn-btn yn-btn--secondary"
      type="button"
      disabled={lendo !== null}
      aria-busy={lendo !== null}
      onClick={() => void reler()}
      title="Relê os comprovantes das contas pagas do mês e usa o valor líquido que saiu da conta."
    >
      <RefreshCw strokeWidth={1.75} aria-hidden="true" />
      {lendo
        ? lendo.total
          ? `Lendo ${lendo.feitos + 1} de ${lendo.total}`
          : 'Buscando'
        : 'Reler valores pagos'}
    </button>
  );
}
