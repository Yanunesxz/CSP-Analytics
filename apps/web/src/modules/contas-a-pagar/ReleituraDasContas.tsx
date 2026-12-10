/**
 * "Reler todas as contas" no Resumo, só para quem confere (decisão 0065, pedido do dono em 09/12/2026: "preciso
 * analisar TODOS dnv", "oq é pix vai pro pix oq é boleto vai pro boleto e oq é comprovante vai pro comprovante").
 * Baixa o arquivo de cada conta já lançada e lê de novo com a leitura nova: o nome conhecido ou o da IA, o CNPJ, o
 * que estava em branco, a linha (que faz virar boleto) e o código Pix. Comprovante lançado como boleto vira
 * comprovante (api.ap_bill_to_receipt) e o banco tenta ligar ao boleto certo. Roda em segundo plano.
 */

import { RefreshCw } from 'lucide-react';
import { useId } from 'react';
import { useToast } from '../../components/ui';
import type { SituacaoDoVinculo } from '@csp-mkt/shared';
import type { Boleto } from '../../data/queries/contas';
import { plural } from '../../lib/format';
import { baixarArquivo, chamar, listarContas } from './acoes';
import { lerUmBoleto } from './EnviarBoleto';
import { dadosDoComprovante, lerComprovante } from './EnviarComprovante';
import {
  ajusteDaReleitura,
  limparReleitura,
  rodarReleitura,
  useReleitura,
  type ItemDaReleitura,
} from './releitura';

/** Lê uma conta de novo e grava o que mudou. */
export async function relerUmaConta(b: Boleto): Promise<Omit<ItemDaReleitura, 'boleto'>> {
  if (!b.arquivo) return { estado: 'igual', texto: 'Lançado à mão, sem foto' };
  const arquivo = await baixarArquivo(b.arquivo, b.nomeDoArquivo);
  if (!arquivo) return { estado: 'erro', texto: 'O arquivo não abriu' };
  const r = await lerUmBoleto(arquivo);
  if (!r) return { estado: 'erro', texto: 'Tipo de arquivo que não entra' };
  if (r.comprovante) {
    if (b.pagamento === 'paid' || b.comprovante)
      return { estado: 'igual', texto: 'Parece comprovante, mas já tem comprovante ligado: ficou como está' };
    const { lido } = await lerComprovante(arquivo);
    const g = await chamar<{ code: string; link_status: SituacaoDoVinculo; linked_bill_code: string | null }>(
      'ap_bill_to_receipt',
      { p_id: b.id, p: dadosDoComprovante(lido) },
    );
    if (!g.ok) return { estado: 'erro', texto: g.mensagem };
    return {
      estado: 'corrigido',
      texto: `Era comprovante: virou ${g.dados.code}${
        g.dados.linked_bill_code ? `, ligado ao ${g.dados.linked_bill_code}` : ', em Comprovantes para ligar'
      }`,
    };
  }
  const a = ajusteDaReleitura(b, r.campos);
  if (Object.keys(a.p).length === 0 && !a.pix && !a.desconto) return { estado: 'igual' };
  if (Object.keys(a.p).length > 0) {
    const u = await chamar('ap_update_bill', { p_id: b.id, p: a.p, p_updated_at: b.atualizadoEm });
    if (!u.ok) return { estado: 'erro', texto: u.mensagem };
  }
  if (a.pix) {
    const f = await chamar('ap_set_payment', { p_id: b.id, p: { pix_code: a.pix } });
    if (!f.ok) return { estado: 'erro', texto: f.mensagem };
  }
  if (a.desconto) {
    const d = await chamar('ap_set_discount', {
      p_id: b.id,
      p: { discount_cents: a.desconto, discount_note: 'Desconto impresso no boleto' },
    });
    if (!d.ok) return { estado: 'erro', texto: d.mensagem };
  }
  return { estado: 'corrigido', texto: a.mudancas.join(' · ') || 'Ajustado' };
}

const ROTULO: Record<ItemDaReleitura['estado'], { texto: string; tom?: 'success' | 'warning' | 'danger' }> = {
  espera: { texto: 'Na fila' },
  lendo: { texto: 'Lendo' },
  corrigido: { texto: 'Corrigido', tom: 'success' },
  igual: { texto: 'Sem mudança' },
  erro: { texto: 'Não deu', tom: 'danger' },
};

export function ReleituraDasContas({ aoTerminar }: { aoTerminar: () => void }) {
  const id = useId();
  const { itens, rodando } = useReleitura();
  const { avisar } = useToast();
  const prontos = itens?.filter((i) => i.estado !== 'espera' && i.estado !== 'lendo').length ?? 0;
  const corrigidos = itens?.filter((i) => i.estado === 'corrigido') ?? [];
  const erros = itens?.filter((i) => i.estado === 'erro') ?? [];

  const comecar = async (quais: 'pending' | 'all') => {
    const lista = await listarContas(quais);
    if (!lista.ok) {
      avisar(lista.mensagem);
      return;
    }
    await rodarReleitura(lista.dados.boletos, relerUmaConta, aoTerminar);
  };

  const mostrar = [...corrigidos, ...erros];

  return (
    <section className="yn-card mkt-stack" aria-labelledby={`${id}-titulo`}>
      <div>
        <h2 id={`${id}-titulo`} className="mkt-titulo-com-icone">
          <RefreshCw strokeWidth={1.75} aria-hidden="true" />
          Reler todas as contas
        </h2>
        <p className="yn-muted text-sm">
          Lê de novo o arquivo de cada conta já lançada: corrige o nome e o CNPJ, preenche o que ficou em
          branco, separa Pix e boleto e manda para os comprovantes o que era comprovante. O que alguém já
          digitou não é apagado. Também acha o desconto ou abatimento impresso das contas em aberto. Usa a
          leitura pela IA: confira o teto do dia acima antes de começar.
        </p>
      </div>
      {itens ? (
        <>
          <p className="text-sm" role="status">
            {rodando ? <span className="yn-spinner" aria-hidden="true" /> : null} {prontos} de {itens.length}{' '}
            lidas · {plural(corrigidos.length, 'corrigida', 'corrigidas')}
            {erros.length ? ` · ${plural(erros.length, 'com erro', 'com erro')}` : ''}
          </p>
          <progress className="yn-progress" value={prontos} max={itens.length} />
          {mostrar.length ? (
            <div className="yn-table-wrap">
              <table className="yn-table yn-table--stack">
                <thead>
                  <tr>
                    <th scope="col">Conta</th>
                    <th scope="col">Situação</th>
                    <th scope="col">O que mudou</th>
                  </tr>
                </thead>
                <tbody>
                  {mostrar.map((i) => (
                    <tr key={i.boleto.id}>
                      <td>
                        {i.boleto.codigo} · {i.boleto.beneficiario ?? 'Sem nome'}
                      </td>
                      <td data-label="Situação">
                        <span className="yn-badge" data-tone={ROTULO[i.estado].tom}>
                          {ROTULO[i.estado].texto}
                        </span>
                      </td>
                      <td data-label="O que mudou" style={{ whiteSpace: 'normal' }}>
                        {i.texto ?? ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="mkt-actions mkt-actions--fim">
        {itens && !rodando ? (
          <button className="yn-btn yn-btn--ghost" type="button" onClick={limparReleitura}>
            Limpar
          </button>
        ) : null}
        <button
          className="yn-btn yn-btn--secondary"
          type="button"
          disabled={rodando}
          onClick={() => void comecar('pending')}
        >
          Reler só as pendentes
        </button>
        <button
          className="yn-btn yn-btn--secondary"
          type="button"
          disabled={rodando}
          aria-busy={rodando}
          onClick={() => void comecar('all')}
        >
          {rodando ? 'Relendo' : 'Reler todas'}
        </button>
      </div>
    </section>
  );
}
