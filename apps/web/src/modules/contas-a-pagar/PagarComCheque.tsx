/**
 * "Pagar com cheque" (decisão 0083, pedido do dono: "lança função pro cheque, porque não tem comprovante, né"). O
 * cheque não tem comprovante digital: o número dele é a prova. Grava o cheque como comprovante já ligado e dá baixa,
 * com a data em que o cheque cai ("bom para"). A foto do cheque é opcional.
 */

import { useId, useState } from 'react';
import {
  ARQUIVO_ACEITO,
  centavosDigitados,
  valorAPagar,
  valorNoCampo,
  type Boleto,
} from '../../data/queries/contas';
import { dinheiro } from '../../lib/format';
import { diaSp } from '../../lib/datas';
import { Janela } from '../trafego-ia/Janela';
import { chamar, subirArquivo } from './acoes';

/** O que falta para gravar, por campo; vazio = pode gravar. */
export function errosDoCheque(c: { numero: string; valor: string; bomPara: string }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!c.numero.trim()) e.numero = 'Informe o número do cheque.';
  else if (c.numero.trim().length > 30) e.numero = 'O número tem no máximo 30 caracteres.';
  const v = centavosDigitados(c.valor);
  if (v === null || v <= 0) e.valor = 'Escreva o valor como 1.234,56.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.bomPara)) e.bomPara = 'Escolha a data em que o cheque cai.';
  return e;
}

export function PagarComCheque({
  boleto,
  aoFechar,
  aoSalvar,
}: {
  boleto: Boleto;
  aoFechar: () => void;
  aoSalvar: (mensagem: string) => void;
}) {
  const id = useId();
  const aPagar = valorAPagar(boleto);
  const [numero, setNumero] = useState('');
  const [banco, setBanco] = useState('');
  const [valor, setValor] = useState(() => (aPagar !== null ? valorNoCampo(aPagar) : ''));
  const [bomPara, setBomPara] = useState(() => diaSp(new Date()));
  const [foto, setFoto] = useState<File | null>(null);
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const erros = errosDoCheque({ numero, valor, bomPara });
  const sujo = Boolean(numero.trim() || banco.trim() || foto || obs.trim());

  const salvar = async () => {
    setTentou(true);
    if (Object.keys(erros).length) return;
    setSalvando(true);
    setErro(null);
    let caminho: string | null = null;
    if (foto) {
      const subiu = await subirArquivo('comprovantes', foto);
      if (!subiu.ok) {
        setSalvando(false);
        setErro(subiu.mensagem);
        return;
      }
      caminho = subiu.dados;
    }
    const r = await chamar<{ code: string }>('ap_pay_by_check', {
      p_bill: boleto.id,
      p: {
        check_number: numero.trim(),
        check_bank: banco.trim() || null,
        amount_cents: centavosDigitados(valor),
        good_for: bomPara,
        file_path: caminho,
        file_name: foto?.name ?? null,
        notes: obs.trim() || null,
      },
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    aoSalvar(`${boleto.codigo} pago com o cheque nº ${numero.trim()} (${r.dados.code}).`);
  };

  const campo = (nome: string) =>
    tentou && erros[nome] ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-${nome}-erro` } : {};
  const erroDe = (nome: string) =>
    tentou && erros[nome] ? (
      <span className="yn-error" id={`${id}-${nome}-erro`}>
        {erros[nome]}
      </span>
    ) : null;

  return (
    <Janela
      titulo={`Pagar ${boleto.codigo} com cheque`}
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={sujo}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Dar baixa com o cheque'}
        </button>
      }
    >
      <p className="yn-muted text-sm">
        {boleto.beneficiario ?? 'Beneficiário a cadastrar'}
        {aPagar !== null ? ` · a pagar ${dinheiro(aPagar)}` : ''}. O cheque fica como comprovante desta conta.
      </p>
      <div className="yn-form-grid">
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-numero`}>
            Número do cheque
          </label>
          <input
            id={`${id}-numero`}
            className="yn-input"
            inputMode="numeric"
            data-foco-inicial
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            {...campo('numero')}
          />
          {erroDe('numero')}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-banco`}>
            Banco (se quiser)
          </label>
          <input
            id={`${id}-banco`}
            className="yn-input"
            value={banco}
            maxLength={80}
            onChange={(e) => setBanco(e.target.value)}
            placeholder="Ex.: Itaú"
          />
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-valor`}>
            Valor do cheque (R$)
          </label>
          <input
            id={`${id}-valor`}
            className="yn-input"
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            {...campo('valor')}
          />
          {erroDe('valor')}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-bom-para`}>
            Bom para
          </label>
          <input
            id={`${id}-bom-para`}
            className="yn-input"
            type="date"
            value={bomPara}
            onChange={(e) => setBomPara(e.target.value)}
            {...campo('bomPara')}
            aria-describedby={tentou && erros.bomPara ? `${id}-bomPara-erro` : `${id}-bom-para-dica`}
          />
          {erroDe('bomPara') ?? (
            <span className="yn-hint" id={`${id}-bom-para-dica`}>
              A data em que o cheque cai. Vira a data paga da conta.
            </span>
          )}
        </div>
      </div>
      <div className="yn-field">
        <span className="yn-label">Foto do cheque (se quiser)</span>
        <label className="yn-btn yn-btn--secondary" style={{ justifySelf: 'start' }}>
          {foto ? 'Trocar a foto' : 'Escolher foto ou PDF'}
          <input
            type="file"
            accept={ARQUIVO_ACEITO}
            hidden
            onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
          />
        </label>
        {foto ? <span className="yn-hint">{foto.name}</span> : null}
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-obs`}>
          Observação (se quiser)
        </label>
        <textarea
          id={`${id}-obs`}
          className="yn-input"
          value={obs}
          maxLength={300}
          onChange={(e) => setObs(e.target.value)}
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
