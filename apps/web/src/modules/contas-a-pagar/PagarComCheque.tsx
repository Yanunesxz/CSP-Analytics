/**
 * "Pagar com cheque" (decisão 0083, pedido do dono: "lança função pro cheque, porque não tem comprovante, né"). O
 * cheque não tem comprovante digital: o número dele é a prova. Grava o cheque como comprovante já ligado e dá baixa,
 * com a data em que o cheque cai ("bom para"). A foto do cheque é opcional; quando vem, a IA lê número, banco, valor e
 * "bom para" e preenche o que estiver em branco (pedido do dono: "aí tem a foto do cheque e entra na análise").
 */

import { CATEGORIAS_DE_CONTA, rotulo, type ComprovanteDaIa } from '@csp-mkt/shared';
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
import { lerComIa } from '../../lib/ia';
import { tipoDoArquivo } from '../../data/queries/contas';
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

/** O que a IA leu da foto do cheque, já no formato dos campos; só o que veio. */
export function camposDoChequeLido(ia: ComprovanteDaIa): {
  numero?: string;
  banco?: string;
  valor?: number;
  bomPara?: string;
} {
  const r: { numero?: string; banco?: string; valor?: number; bomPara?: string } = {};
  const numero = ia.numero_cheque?.replace(/\s+/g, '').slice(0, 30);
  if (numero) r.numero = numero;
  const banco = ia.banco_cheque?.trim().slice(0, 80);
  if (banco) r.banco = banco;
  if (Number.isInteger(ia.valor_centavos) && (ia.valor_centavos ?? 0) > 0)
    r.valor = ia.valor_centavos as number;
  if (ia.data_pagamento && /^\d{4}-\d{2}-\d{2}$/.test(ia.data_pagamento)) r.bomPara = ia.data_pagamento;
  return r;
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
  const [categoria, setCategoria] = useState<string>(boleto.categoria ?? '');
  const [lendo, setLendo] = useState<'lendo' | 'leu' | 'nao-leu' | null>(null);

  // A foto entra na análise: a IA lê e preenche só o que a pessoa ainda não mudou.
  const escolherFoto = async (f: File | null) => {
    setFoto(f);
    if (!f) return;
    setLendo('lendo');
    const tipo = tipoDoArquivo(f);
    const ia = await lerComIa('comprovante', tipo?.foto ? { imagem: f } : { pdf: f });
    if (!ia) {
      setLendo('nao-leu');
      return;
    }
    const lido = camposDoChequeLido(ia);
    if (lido.numero) setNumero((x) => x.trim() || lido.numero!);
    if (lido.banco) setBanco((x) => x.trim() || lido.banco!);
    if (lido.valor) setValor(valorNoCampo(lido.valor));
    if (lido.bomPara) setBomPara(lido.bomPara);
    setLendo(Object.keys(lido).length ? 'leu' : 'nao-leu');
  };
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const erros = errosDoCheque({ numero, valor, bomPara });
  const sujo = Boolean(
    numero.trim() || banco.trim() || foto || obs.trim() || categoria !== (boleto.categoria ?? ''),
  );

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
        category: categoria || null,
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
        <button
          className="yn-btn yn-btn--primary"
          type="submit"
          disabled={salvando || lendo === 'lendo'}
          aria-busy={salvando || lendo === 'lendo'}
        >
          {salvando ? 'Salvando' : lendo === 'lendo' ? 'Lendo a foto' : 'Dar baixa com o cheque'}
        </button>
      }
    >
      <p className="yn-muted text-sm">
        {boleto.beneficiario ?? 'Beneficiário a cadastrar'}
        {aPagar !== null ? ` · a pagar ${dinheiro(aPagar)}` : ''}. O cheque fica como comprovante desta conta.
      </p>
      <div className="yn-field">
        <span className="yn-label">Foto do cheque (a IA lê e preenche)</span>
        <label className="yn-btn yn-btn--secondary" style={{ justifySelf: 'start' }}>
          {foto ? 'Trocar a foto' : 'Tirar ou escolher a foto'}
          <input
            type="file"
            accept={ARQUIVO_ACEITO}
            hidden
            onChange={(e) => void escolherFoto(e.target.files?.[0] ?? null)}
          />
        </label>
        <span className="yn-hint" role="status">
          {lendo === 'lendo'
            ? 'Lendo a foto do cheque…'
            : lendo === 'leu'
              ? `${foto?.name ?? 'Foto'}: a IA preencheu o que leu. Confira antes de dar baixa.`
              : lendo === 'nao-leu'
                ? `${foto?.name ?? 'Foto'}: a IA não leu. Preencha à mão.`
                : 'A IA lê o número, o banco, o valor e o "bom para".'}
        </span>
      </div>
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
        <label className="yn-label" htmlFor={`${id}-categoria`}>
          Categoria
        </label>
        <select
          id={`${id}-categoria`}
          className="yn-input"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
        >
          <option value="">A definir</option>
          {CATEGORIAS_DE_CONTA.map((c) => (
            <option key={c} value={c}>
              {rotulo('apCategory', c)}
            </option>
          ))}
        </select>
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
