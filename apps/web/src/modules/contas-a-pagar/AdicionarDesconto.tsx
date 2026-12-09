/**
 * "Adicionar desconto" direto na linha da conta (decisão 0069, pedido do dono: "nos boletos que a gente tem ter a
 * opção de tipo 'adicionar desconto'" e "colocar observação se quiser"). O valor do documento não muda: o desconto
 * vai à parte (decisão 0067) e o comprovante com o valor descontado também liga.
 */

import { useId, useState } from 'react';
import { descontoDigitado, valorNoCampo, type Boleto } from '../../data/queries/contas';
import { dinheiro } from '../../lib/format';
import { Janela } from '../trafego-ia/Janela';
import { chamar } from './acoes';

/** Erro do desconto digitado (em R$ ou com %), ou `null` quando dá para gravar ('' = tirar o desconto). */
export function erroDoDesconto(digitado: string, valor: number | null): string | null {
  if (!digitado.trim()) return null;
  if (digitado.includes('%') && valor === null) return 'Sem o valor da conta não dá para calcular a %.';
  const c = descontoDigitado(digitado, valor);
  if (c === null || c < 0)
    return digitado.includes('%') ? 'Escreva a % como 5 ou 2,5 (até 100).' : 'Escreva o desconto como 50,00.';
  if (valor !== null && c > valor) return 'O desconto não pode passar do valor.';
  return null;
}

export function AdicionarDesconto({
  boleto,
  aoFechar,
  aoSalvar,
}: {
  boleto: Boleto;
  aoFechar: () => void;
  aoSalvar: (mensagem: string) => void;
}) {
  const id = useId();
  const [desconto, setDesconto] = useState(() => (boleto.desconto ? valorNoCampo(boleto.desconto) : ''));
  // Em R$ ou em % do valor (pedido do dono: "desconto tem que fazer cálculo por % também").
  const [emPorcento, setEmPorcento] = useState(false);
  const digitado = emPorcento && desconto.trim() ? `${desconto}%` : desconto;
  const [obs, setObs] = useState(boleto.obsDoDesconto ?? '');
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const erroDoCampo = erroDoDesconto(digitado, boleto.valor);
  const centavos = desconto.trim() ? (descontoDigitado(digitado, boleto.valor) ?? 0) : 0;
  const sujo = centavos !== boleto.desconto || obs.trim() !== (boleto.obsDoDesconto ?? '');

  const salvar = async () => {
    setTentou(true);
    if (erroDoCampo) return;
    setSalvando(true);
    setErro(null);
    const r = await chamar('ap_set_discount', {
      p_id: boleto.id,
      p: { discount_cents: centavos, discount_note: obs.trim() || null },
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    aoSalvar(
      centavos
        ? `Desconto de ${dinheiro(centavos)} no ${boleto.codigo}.`
        : `Desconto tirado do ${boleto.codigo}.`,
    );
  };

  return (
    <Janela
      titulo={`Desconto no ${boleto.codigo}`}
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={sujo}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Salvar desconto'}
        </button>
      }
    >
      <div className="yn-segmented" role="group" aria-label="Desconto em">
        {(
          [
            [false, 'Em R$'],
            [true, 'Em %'],
          ] as const
        ).map(([v, texto]) => (
          <button
            key={texto}
            type="button"
            aria-pressed={emPorcento === v}
            onClick={() => {
              if (emPorcento === v) return;
              setEmPorcento(v);
              setDesconto('');
            }}
          >
            {texto}
          </button>
        ))}
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-desconto`}>
          {emPorcento ? 'Desconto (%)' : 'Desconto (R$)'}
        </label>
        <input
          id={`${id}-desconto`}
          className="yn-input"
          inputMode="decimal"
          data-foco-inicial
          value={desconto}
          onChange={(e) => setDesconto(e.target.value)}
          aria-invalid={(tentou && erroDoCampo !== null) || undefined}
          aria-describedby={`${id}-desconto-dica`}
        />
        <span id={`${id}-desconto-dica`} className={tentou && erroDoCampo ? 'yn-error' : 'yn-hint'}>
          {tentou && erroDoCampo
            ? erroDoCampo
            : boleto.valor !== null && centavos && !erroDoCampo
              ? `${emPorcento ? `${desconto.trim()}% = ${dinheiro(centavos)}. ` : ''}Valor ${dinheiro(boleto.valor)}; a pagar: ${dinheiro(boleto.valor - centavos)}.`
              : 'Em branco tira o desconto. O valor do documento não muda.'}
        </span>
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-obs`}>
          Observação (se quiser)
        </label>
        <textarea
          id={`${id}-obs`}
          className="yn-input"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          maxLength={500}
          placeholder="Ex.: pagamento à vista, combinado com o fornecedor"
        />
      </div>
      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}
    </Janela>
  );
}
