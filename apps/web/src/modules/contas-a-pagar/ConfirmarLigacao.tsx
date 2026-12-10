/**
 * Confirmação antes de ligar o comprovante a um boleto na conferência (pedido do dono em 10/12/2026: "melhore com
 * função confirmação a parte de mudar este boleto quando tiver na conferência"; "quando aparecer, peça com cor").
 * Mostra lado a lado o que o comprovante diz e o que o boleto diz, com a cor de cada item: verde bate, amarelo
 * diferente, cinza sem dado. Nada grava até "Ligar e dar baixa".
 */

import { CircleCheck, FileX, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { arquivoDoBoleto, baixarArquivo } from './acoes';
import { VerArquivo } from './VerArquivo';
import type { Candidato, Comprovante } from '../../data/queries/contas';
import { rotulo } from '@csp-mkt/shared';
import { data, dinheiro } from '../../lib/format';
import { Janela } from '../trafego-ia/Janela';

export type Tom = 'success' | 'warning' | 'neutral';

export interface LinhaDaConferencia {
  item: string;
  comprovante: string;
  boleto: string;
  tom: Tom;
  nota: string;
}

function chaveDoNome(nome: string | null): string {
  return (nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(ltda|me|epp|eireli|s\.?a|s\/a|cia)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
}

/** O que bate e o que não bate entre o comprovante e o boleto escolhido. */
export function conferenciaDaLigacao(
  c: Pick<Comprovante, 'valor' | 'pagoEm' | 'recebedor' | 'agendado'>,
  b: Pick<Candidato, 'valor' | 'vencimento' | 'beneficiario' | 'nota'>,
): LinhaDaConferencia[] {
  const linhas: LinhaDaConferencia[] = [];

  linhas.push({
    item: 'Código de pagamento',
    comprovante: b.nota === 3 ? 'Mesma linha' : '—',
    boleto: b.nota === 3 ? 'Mesma linha' : '—',
    tom: b.nota === 3 ? 'success' : 'neutral',
    nota: b.nota === 3 ? 'O código de pagamento é o mesmo.' : 'Sem código igual: confira valor e nome.',
  });

  const valorC = c.valor;
  const valorB = b.valor;
  linhas.push({
    item: 'Valor',
    comprovante: valorC === null ? 'A cadastrar' : dinheiro(valorC),
    boleto: valorB === null ? 'A cadastrar' : dinheiro(valorB),
    tom: valorC === null || valorB === null ? 'neutral' : valorC === valorB ? 'success' : 'warning',
    nota:
      valorC === null || valorB === null
        ? 'Sem valor para comparar.'
        : valorC === valorB
          ? 'Mesmo valor.'
          : valorC > valorB
            ? `Pago ${dinheiro(valorC - valorB)} a mais (juros ou multa?).`
            : `Pago ${dinheiro(valorB - valorC)} a menos (desconto?).`,
  });

  const nC = chaveDoNome(c.recebedor);
  const nB = chaveDoNome(b.beneficiario);
  const nomeBate =
    nC !== '' && nB !== '' && (nC.includes(nB) || nB.includes(nC) || nC.slice(0, 6) === nB.slice(0, 6));
  linhas.push({
    item: 'Nome',
    comprovante: c.recebedor ?? 'A cadastrar',
    boleto: b.beneficiario ?? 'A cadastrar',
    tom: nC === '' || nB === '' ? 'neutral' : nomeBate ? 'success' : 'warning',
    nota: nC === '' || nB === '' ? 'Sem nome para comparar.' : nomeBate ? 'Mesmo nome.' : 'Nomes diferentes.',
  });

  const dias = c.pagoEm && b.vencimento ? diasEntre(b.vencimento, c.pagoEm) : null;
  linhas.push({
    item: c.agendado ? 'Agendado para / vence' : 'Pago em / vence',
    comprovante: c.pagoEm ? data(c.pagoEm) : 'A cadastrar',
    boleto: b.vencimento ? data(b.vencimento) : 'A cadastrar',
    tom: dias === null ? 'neutral' : dias <= 0 ? 'success' : 'warning',
    nota:
      dias === null
        ? 'Sem data para comparar.'
        : dias === 0
          ? 'No dia do vencimento.'
          : dias < 0
            ? `${-dias} ${dias === -1 ? 'dia' : 'dias'} antes do vencimento.`
            : `${dias} ${dias === 1 ? 'dia' : 'dias'} depois do vencimento.`,
  });

  return linhas;
}

type Arquivo =
  { estado: 'carregando' } | { estado: 'pronto'; arquivo: File } | { estado: 'sem'; motivo: string };

/** Um arquivo guardado (comprovante ou boleto) para ver na conferência. */
function ArquivoGuardado({
  buscar,
  rotulo,
}: {
  /** Devolve o caminho e o nome do arquivo; nulo quando não há arquivo. */
  buscar: () => Promise<{ caminho: string; nome: string | null } | null>;
  rotulo: string;
}) {
  const [a, setA] = useState<Arquivo>({ estado: 'carregando' });
  useEffect(() => {
    let ativo = true;
    void (async () => {
      const onde = await buscar();
      if (!onde) {
        if (ativo) setA({ estado: 'sem', motivo: `Sem arquivo do ${rotulo}.` });
        return;
      }
      const f = await baixarArquivo(onde.caminho, onde.nome);
      if (ativo)
        setA(
          f ? { estado: 'pronto', arquivo: f } : { estado: 'sem', motivo: `Não deu para abrir o ${rotulo}.` },
        );
    })();
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (a.estado === 'pronto') return <VerArquivo arquivo={a.arquivo} rotulo={rotulo} />;
  return (
    <div className="mkt-ver-arquivo">
      <div className="mkt-ver-arquivo__vazio">
        {a.estado === 'carregando' ? (
          <>
            <span className="yn-spinner" aria-hidden="true" />
            <span className="yn-muted text-sm">Abrindo o {rotulo}</span>
          </>
        ) : (
          <>
            <FileX strokeWidth={1.75} aria-hidden="true" />
            <span className="yn-muted text-sm">{a.motivo}</span>
          </>
        )}
      </div>
    </div>
  );
}

export function ConfirmarLigacao({
  comprovante: c,
  boleto: b,
  gravando,
  aoConfirmar,
  aoFechar,
}: {
  comprovante: Comprovante;
  boleto: Candidato;
  gravando: boolean;
  aoConfirmar: () => void;
  aoFechar: () => void;
}) {
  const linhas = conferenciaDaLigacao(c, b);
  const diferentes = linhas.filter((l) => l.tom === 'warning');
  return (
    <Janela
      titulo={`Conferir ${c.codigo} com ${b.codigo}`}
      larga
      aoFechar={aoFechar}
      aoEnviar={aoConfirmar}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={gravando} aria-busy={gravando}>
          {c.agendado ? 'Ligar e marcar agendado' : 'Ligar e dar baixa'}
        </button>
      }
    >
      <div className="mkt-conferir">
        <div className="mkt-conferir__arquivos">
          <section aria-label={`Comprovante ${c.codigo}`}>
            <p className="yn-eyebrow">Comprovante {c.codigo}</p>
            <ArquivoGuardado
              rotulo="comprovante"
              buscar={() => Promise.resolve({ caminho: c.arquivo, nome: c.nomeDoArquivo })}
            />
          </section>
          <section aria-label={`Boleto ${b.codigo}`}>
            <p className="yn-eyebrow">Boleto {b.codigo}</p>
            <ArquivoGuardado
              rotulo="boleto"
              buscar={async () => {
                const x = await arquivoDoBoleto(b.codigo);
                return x?.arquivo ? { caminho: x.arquivo, nome: x.nomeDoArquivo } : null;
              }}
            />
          </section>
        </div>
        <div className="mkt-stack">
          {diferentes.length === 0 ? (
            <div className="yn-alert" data-tone="success" role="status">
              <CircleCheck strokeWidth={1.75} aria-hidden="true" />
              <div>
                <strong className="yn-alert__title">Tudo o que dá para comparar bate.</strong>
                {c.agendado
                  ? `O ${b.codigo} fica com pagamento agendado.`
                  : `O ${b.codigo} fica pago com este comprovante.`}
              </div>
            </div>
          ) : (
            <div className="yn-alert" data-tone="warning" role="alert">
              <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
              <div>
                <strong className="yn-alert__title">
                  Confira: {diferentes.map((l) => l.item.toLowerCase()).join(' e ')}{' '}
                  {diferentes.length === 1 ? 'não bate' : 'não batem'}.
                </strong>
                {c.agendado
                  ? `Se confirmar, o ${b.codigo} fica com pagamento agendado.`
                  : `Se confirmar, o ${b.codigo} fica pago com este comprovante.`}
              </div>
            </div>
          )}
          <p className="yn-muted text-sm">
            {b.codigo} · {rotulo('apCompany', b.empresa)}
          </p>
          <ul className="mkt-conferencia">
            {linhas.map((l) => (
              <li key={l.item} data-tone={l.tom}>
                <p className="mkt-conferencia__item">
                  {l.tom === 'neutral' ? (
                    <strong>{l.item}</strong>
                  ) : (
                    <span className="yn-badge" data-tone={l.tom}>
                      {l.item}
                    </span>
                  )}
                  <span className="yn-muted">{l.nota}</span>
                </p>
                <dl className="mkt-conferencia__lados">
                  <div>
                    <dt>Comprovante {c.codigo}</dt>
                    <dd>{l.comprovante}</dd>
                  </div>
                  <div>
                    <dt>Boleto {b.codigo}</dt>
                    <dd>{l.boleto}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Janela>
  );
}
