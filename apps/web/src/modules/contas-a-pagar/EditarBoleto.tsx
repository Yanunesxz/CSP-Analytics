/**
 * "Editar" na lista (decisão 0058, pedido do dono: "tem que preencher automatico e se a pessoa quiser mudar alguma
 * info"): o boleto já salvo abre num painel com tudo o que a leitura preencheu, para mudar qualquer campo. Grava
 * com a trava otimista (CAP-409 stale se outra pessoa mudou antes) e recusa a linha que já é de outro boleto.
 */

import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { rotulo, type EmpresaDeConta } from '@csp-mkt/shared';
import { empresasPermitidas } from './empresas';
import { centavosDigitados, descontoDigitado, valorNoCampo, type Boleto } from '../../data/queries/contas';
import { dinheiro } from '../../lib/format';
import { Janela } from '../trafego-ia/Janela';
import { chamar } from './acoes';
import { ComprovantesDaConta } from './ComprovantesDaConta';
import { CamposDoBoleto, VAZIOS, camposComErro, formaDosCampos, type Campos } from './CamposDoBoleto';

export function camposDoBoleto(b: Boleto): Campos {
  return {
    ...VAZIOS,
    empresa: b.empresa,
    categoria: b.categoria ?? '',
    beneficiario: b.beneficiario ?? '',
    documento: b.documento ?? '',
    descricao: b.descricao ?? '',
    competencia: b.competencia ?? '',
    vencimento: b.vencimento ?? '',
    valor: valorNoCampo(b.valor),
    linha: b.linha ?? '',
    observacoes: b.observacoes ?? '',
    // Igual à regra da linha fica '' (automática); diferente, foi escolhida à mão.
    forma: b.forma === (b.linha ? 'boleto' : 'pix') ? '' : b.forma,
    codigoPix: b.codigoPix ?? '',
  };
}

/** Forma e código Pix vão por api.ap_set_payment; `null` quando nada mudou. */
export function mudancaDaForma(antes: Campos, depois: Campos): Record<string, string | null> | null {
  const p: Record<string, string | null> = {};
  if (formaDosCampos(depois) !== formaDosCampos(antes)) p.method = formaDosCampos(depois);
  if (depois.codigoPix.trim() !== antes.codigoPix.trim()) p.pix_code = depois.codigoPix.trim() || null;
  return Object.keys(p).length ? p : null;
}

/** Só o que mudou vai ao banco; a linha, com o código de barras que ela gera (ou os dois em branco). */
export function mudancas(antes: Campos, depois: Campos): Record<string, string | number | null> {
  const p: Record<string, string | number | null> = {};
  if (depois.empresa !== antes.empresa) p.company = depois.empresa;
  if (depois.categoria !== antes.categoria) p.category = depois.categoria || null;
  if (depois.beneficiario !== antes.beneficiario) p.beneficiary = depois.beneficiario;
  if (depois.documento !== antes.documento) p.beneficiary_doc = depois.documento;
  if (depois.descricao !== antes.descricao) p.description = depois.descricao;
  if (depois.competencia !== antes.competencia) p.competence = depois.competencia;
  if (depois.vencimento !== antes.vencimento) p.due_on = depois.vencimento;
  if (depois.valor !== antes.valor) p.amount_cents = centavosDigitados(depois.valor);
  if (depois.observacoes !== antes.observacoes) p.notes = depois.observacoes;
  if (depois.linha.replace(/\D/g, '') !== antes.linha.replace(/\D/g, '')) {
    p.digitable_line = depois.linha.replace(/\D/g, '');
    p.barcode = depois.codigoDeBarras;
  }
  return p;
}

export function EditarBoleto({
  boleto,
  aoFechar,
  aoSalvar,
  aoExcluir,
  comprovantes,
}: {
  boleto: Boleto;
  aoFechar: () => void;
  aoSalvar: (codigo: string) => void;
  /** Comprovantes ligados (decisão 0074): só no modo com banco; excluir só para quem confere. */
  comprovantes?: { podeExcluir: boolean; aoExcluir: (codigo: string) => void };
  /** Só aparece para boleto em aberto e sem comprovante (o banco confere de novo). */
  aoExcluir?: (codigo: string) => void;
}) {
  const id = useId();
  const [antes] = useState(() => camposDoBoleto(boleto));
  const [campos, setCampos] = useState<Campos>(antes);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const podeExcluir = aoExcluir !== undefined && boleto.pagamento !== 'paid' && !boleto.comprovante;

  const excluir = async () => {
    setSalvando(true);
    setErro(null);
    const r = await chamar<{ code: string }>('ap_delete_bill', {
      p_id: boleto.id,
      p_updated_at: boleto.atualizadoEm,
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      setConfirmarExclusao(false);
      return;
    }
    aoExcluir?.(r.dados.code);
  };
  const p = mudancas(antes, campos);
  // Conta paga (decisão 0072): a forma não muda mais (o banco recusa); o valor pago é o líquido e muda aqui.
  const pago = boleto.pagamento === 'paid';
  const forma = pago ? null : mudancaDaForma(antes, campos);
  const [valorPago, setValorPago] = useState(() => valorNoCampo(boleto.valorPago));
  const pagoCentavos = centavosDigitados(valorPago);
  const pagoRuim = pago && (pagoCentavos === null || pagoCentavos <= 0);
  const pagoMudou = pago && !pagoRuim && pagoCentavos !== boleto.valorPago;
  // Desconto (decisão 0067): o valor do documento fica; o desconto vai à parte.
  const [desconto, setDesconto] = useState(() => (boleto.desconto ? valorNoCampo(boleto.desconto) : ''));
  const valorCentavos = centavosDigitados(campos.valor);
  const descontoCentavos = desconto.trim() ? descontoDigitado(desconto, valorCentavos) : 0;
  const descontoRuim =
    descontoCentavos === null || (valorCentavos !== null && descontoCentavos > valorCentavos);
  const descontoMudou = !descontoRuim && descontoCentavos !== boleto.desconto;
  const sujo = Object.keys(p).length > 0 || forma !== null || descontoMudou || pagoMudou;

  const salvar = async () => {
    setTentou(true);
    if (camposComErro(campos) || !campos.empresa || descontoRuim || pagoRuim) return;
    if (!sujo) {
      aoFechar();
      return;
    }
    setSalvando(true);
    setErro(null);
    if (Object.keys(p).length > 0) {
      const r = await chamar<{ code: string }>('ap_update_bill', {
        p_id: boleto.id,
        p,
        p_updated_at: boleto.atualizadoEm,
      });
      if (!r.ok) {
        setSalvando(false);
        setErro(r.mensagem);
        return;
      }
    }
    // Depois da linha: ganhar a linha volta para boleto; a escolha da pessoa vale por último.
    if (forma) {
      const f = await chamar('ap_set_payment', { p_id: boleto.id, p: forma });
      if (!f.ok) {
        setSalvando(false);
        setErro(f.mensagem);
        return;
      }
    }
    if (descontoMudou) {
      const d = await chamar('ap_set_discount', { p_id: boleto.id, p: { discount_cents: descontoCentavos } });
      if (!d.ok) {
        setSalvando(false);
        setErro(d.mensagem);
        return;
      }
    }
    if (pagoMudou) {
      const v = await chamar('ap_set_paid', { p_id: boleto.id, p: { paid_cents: pagoCentavos } });
      if (!v.ok) {
        setSalvando(false);
        setErro(v.mensagem);
        return;
      }
    }
    setSalvando(false);
    aoSalvar(boleto.codigo);
  };

  return (
    <Janela
      titulo={`Editar ${boleto.codigo}`}
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={sujo}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Salvar mudanças'}
        </button>
      }
    >
      <div className="yn-form-grid">
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-empresa`}>
            Empresa
          </label>
          <select
            id={`${id}-empresa`}
            className="yn-input"
            data-foco-inicial
            value={campos.empresa}
            onChange={(e) => setCampos((c) => ({ ...c, empresa: e.target.value as EmpresaDeConta }))}
          >
            {empresasPermitidas().map((e) => (
              <option key={e} value={e}>
                {rotulo('apCompany', e)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <CamposDoBoleto id={id} campos={campos} setCampos={setCampos} tentou={tentou} />
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-desconto`}>
          Desconto (R$ ou %)
        </label>
        <input
          id={`${id}-desconto`}
          className="yn-input"
          inputMode="decimal"
          value={desconto}
          onChange={(e) => setDesconto(e.target.value)}
          aria-invalid={descontoRuim || undefined}
          aria-describedby={`${id}-desconto-dica`}
        />
        <span id={`${id}-desconto-dica`} className={descontoRuim ? 'yn-error' : 'yn-hint'}>
          {descontoRuim
            ? 'O desconto não pode passar do valor. Escreva como 50,00 ou 5%.'
            : valorCentavos !== null && descontoCentavos
              ? `O valor fica ${dinheiro(valorCentavos)}; a pagar: ${dinheiro(valorCentavos - descontoCentavos)}.`
              : 'O valor do documento não muda; o comprovante com o valor descontado também liga.'}
        </span>
      </div>
      {pago ? (
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-pago`}>
            Valor pago (líquido)
          </label>
          <input
            id={`${id}-pago`}
            className="yn-input"
            inputMode="decimal"
            value={valorPago}
            onChange={(e) => setValorPago(e.target.value)}
            aria-invalid={(tentou && pagoRuim) || undefined}
            aria-describedby={`${id}-pago-dica`}
          />
          <span id={`${id}-pago-dica`} className={tentou && pagoRuim ? 'yn-error' : 'yn-hint'}>
            {tentou && pagoRuim
              ? 'Escreva o valor que saiu da conta, como 854,32.'
              : 'O que saiu da conta, depois de abatimento e desconto. Menor que o valor e sem desconto: a diferença vira desconto.'}
          </span>
        </div>
      ) : null}
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-obs`}>
          Observações
        </label>
        <textarea
          id={`${id}-obs`}
          className="yn-input"
          value={campos.observacoes}
          onChange={(e) => setCampos((c) => ({ ...c, observacoes: e.target.value }))}
          maxLength={500}
        />
      </div>
      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}
      {comprovantes && boleto.comprovante ? (
        <ComprovantesDaConta
          idDaConta={boleto.id}
          podeExcluir={comprovantes.podeExcluir}
          aoExcluir={comprovantes.aoExcluir}
        />
      ) : null}
      {podeExcluir ? (
        <div className="mkt-completar mkt-stack">
          {confirmarExclusao ? (
            <div className="yn-alert" data-tone="danger" role="alert">
              <div className="mkt-stack">
                <div>
                  <strong className="yn-alert__title">Excluir o boleto {boleto.codigo}?</strong>
                  Ele sai das listas e isso não pode ser desfeito. Uma cópia fica guardada para consulta.
                </div>
                <div className="mkt-actions">
                  <button
                    className="yn-btn yn-btn--secondary yn-btn--sm"
                    type="button"
                    disabled={salvando}
                    onClick={() => setConfirmarExclusao(false)}
                  >
                    Manter
                  </button>
                  <button
                    className="yn-btn yn-btn--danger yn-btn--sm"
                    type="button"
                    disabled={salvando}
                    aria-busy={salvando}
                    onClick={() => void excluir()}
                  >
                    Excluir {boleto.codigo}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              className="yn-btn yn-btn--danger yn-btn--sm mkt-tirar-foto"
              type="button"
              onClick={() => setConfirmarExclusao(true)}
            >
              <Trash2 strokeWidth={1.75} aria-hidden="true" />
              Excluir boleto
            </button>
          )}
        </div>
      ) : null}
    </Janela>
  );
}
