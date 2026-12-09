/**
 * "Lançar Pix" (decisão 0066, pedido do dono em 09/12/2026: "Coloca opção de lançar pix e junto com pix outra foto e
 * escrito uma observação"; "Aí tem que ser pix observação e etc"): a conta Pix digitada à mão, sem precisar de
 * boleto. Chave ou copia e cola, valor, vencimento, beneficiário, categoria e observação; as fotos (o print do Pix,
 * a nota, o pedido) são opcionais, até 5.
 */

import { Camera, ImagePlus, X } from 'lucide-react';
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { CATEGORIAS_DE_CONTA, rotulo, type CategoriaDeConta, type EmpresaDeConta } from '@csp-mkt/shared';
import { marcaUnicaAtual } from '../../lib/auth';
import {
  ARQUIVO_ACEITO,
  centavosDigitados,
  descontoDigitado,
  tipoDoArquivo,
  type NomeConhecido,
} from '../../data/queries/contas';
import { Janela } from '../trafego-ia/Janela';
import { chamar, nomesConhecidos, subirArquivo } from './acoes';
import { empresasPermitidas } from './empresas';

export const FOTOS_DO_PIX = 5;

export interface CamposDoPix {
  empresa: EmpresaDeConta | '';
  beneficiario: string;
  codigoPix: string;
  valor: string;
  vencimento: string;
  categoria: CategoriaDeConta | '';
  observacoes: string;
  /** Desconto (decisão 0067), em reais como digitado. */
  desconto: string;
}

/** O que falta para gravar; vazio = pode salvar. */
export function faltaNoPix(c: CamposDoPix): string[] {
  const falta: string[] = [];
  if (!c.empresa) falta.push('empresa');
  if (!c.beneficiario.trim()) falta.push('beneficiário');
  const valor = centavosDigitados(c.valor);
  if (valor === null) falta.push('valor');
  const desconto = c.desconto.trim() ? descontoDigitado(c.desconto, valor) : 0;
  if (desconto === null || (valor !== null && desconto > valor)) falta.push('desconto');
  return falta;
}

export function pedidoDoPix(c: CamposDoPix, fotos: { file_path: string; file_name: string }[]) {
  return {
    company: c.empresa,
    beneficiary: c.beneficiario.trim(),
    pix_code: c.codigoPix.trim(),
    amount_cents: centavosDigitados(c.valor),
    due_on: c.vencimento,
    category: c.categoria,
    notes: c.observacoes.trim(),
    files: fotos,
  };
}

export function LancarPix({
  aoFechar,
  aoSalvar,
}: {
  aoFechar: () => void;
  aoSalvar: (codigo: string) => void;
}) {
  const id = useId();
  const [campos, setCampos] = useState<CamposDoPix>(() => {
    const opcoes = empresasPermitidas();
    return {
      empresa: marcaUnicaAtual() ?? (opcoes.length === 1 ? (opcoes[0] ?? '') : ''),
      beneficiario: '',
      codigoPix: '',
      valor: '',
      vencimento: '',
      categoria: '',
      observacoes: '',
      desconto: '',
    };
  });
  const [fotos, setFotos] = useState<File[]>([]);
  const [nomes, setNomes] = useState<NomeConhecido[]>([]);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void nomesConhecidos().then(setNomes);
  }, []);

  const mudar =
    (campo: keyof CamposDoPix) =>
    (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setCampos((c) => ({ ...c, [campo]: e.target.value }));

  const escolherFotos = (e: ChangeEvent<HTMLInputElement>) => {
    const novas = Array.from(e.target.files ?? []).filter((f) => tipoDoArquivo(f));
    e.target.value = '';
    setFotos((atuais) => [...atuais, ...novas].slice(0, FOTOS_DO_PIX));
  };

  const falta = faltaNoPix(campos);
  const valorRuim = campos.valor.trim() !== '' && centavosDigitados(campos.valor) === null;
  const sujo =
    fotos.length > 0 || Object.entries(campos).some(([k, v]) => k !== 'empresa' && String(v).trim() !== '');

  const salvar = async () => {
    setTentou(true);
    if (falta.length > 0) return;
    setSalvando(true);
    setErro(null);
    const subidas: { file_path: string; file_name: string }[] = [];
    for (const f of fotos) {
      const s = await subirArquivo('boletos', f);
      if (!s.ok) {
        setSalvando(false);
        setErro(s.mensagem);
        return;
      }
      subidas.push({ file_path: s.dados, file_name: f.name });
    }
    const r = await chamar<{ id: string; code: string }>('ap_create_pix', {
      p: pedidoDoPix(campos, subidas),
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    const desconto = campos.desconto.trim()
      ? descontoDigitado(campos.desconto, centavosDigitados(campos.valor))
      : 0;
    if (desconto) {
      const d = await chamar('ap_set_discount', { p_id: r.dados.id, p: { discount_cents: desconto } });
      if (!d.ok) {
        setErro(`Pix ${r.dados.code} lançado, mas o desconto não entrou: ${d.mensagem}. Ponha no Editar.`);
        return;
      }
    }
    void nomesConhecidos(true);
    aoSalvar(r.dados.code);
  };

  return (
    <Janela
      titulo="Lançar Pix"
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={sujo}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Lançar Pix'}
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
            onChange={mudar('empresa')}
            aria-invalid={(tentou && !campos.empresa) || undefined}
          >
            <option value="">Escolha</option>
            {empresasPermitidas().map((e) => (
              <option key={e} value={e}>
                {rotulo('apCompany', e)}
              </option>
            ))}
          </select>
          {tentou && !campos.empresa ? <span className="yn-error">Escolha a empresa.</span> : null}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-categoria`}>
            Categoria
          </label>
          <select
            id={`${id}-categoria`}
            className="yn-input"
            value={campos.categoria}
            onChange={mudar('categoria')}
          >
            <option value="">A definir</option>
            {CATEGORIAS_DE_CONTA.map((c) => (
              <option key={c} value={c}>
                {rotulo('apCategory', c)}
              </option>
            ))}
          </select>
        </div>
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-beneficiario`}>
            Para quem
          </label>
          <input
            id={`${id}-beneficiario`}
            className="yn-input"
            value={campos.beneficiario}
            onChange={mudar('beneficiario')}
            maxLength={120}
            list={`${id}-nomes`}
            autoComplete="off"
            aria-invalid={(tentou && !campos.beneficiario.trim()) || undefined}
          />
          <datalist id={`${id}-nomes`}>
            {nomes.map((n) => (
              <option key={`${n.documento ?? ''}-${n.nome}`} value={n.nome} />
            ))}
          </datalist>
          {tentou && !campos.beneficiario.trim() ? (
            <span className="yn-error">Diga para quem é o Pix.</span>
          ) : (
            <span className="yn-hint">Comece a digitar e escolha um nome já usado.</span>
          )}
        </div>
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-pix`}>
            Chave Pix ou copia e cola
          </label>
          <input
            id={`${id}-pix`}
            className="yn-input"
            value={campos.codigoPix}
            onChange={mudar('codigoPix')}
            maxLength={500}
            autoComplete="off"
          />
          <span className="yn-hint">
            CNPJ, CPF, e-mail, telefone, chave aleatória ou o código copia e cola.
          </span>
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-valor`}>
            Valor (R$)
          </label>
          <input
            id={`${id}-valor`}
            className="yn-input"
            inputMode="decimal"
            value={campos.valor}
            onChange={mudar('valor')}
            aria-invalid={valorRuim || (tentou && centavosDigitados(campos.valor) === null) || undefined}
          />
          {valorRuim || (tentou && centavosDigitados(campos.valor) === null) ? (
            <span className="yn-error">Escreva o valor, ex.: 350,00.</span>
          ) : null}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-desconto`}>
            Desconto (R$ ou %, opcional)
          </label>
          <input
            id={`${id}-desconto`}
            className="yn-input"
            inputMode="decimal"
            value={campos.desconto}
            onChange={mudar('desconto')}
            aria-invalid={(tentou && falta.includes('desconto')) || undefined}
          />
          {tentou && falta.includes('desconto') ? (
            <span className="yn-error">O desconto não pode passar do valor. Escreva como 50,00 ou 5%.</span>
          ) : (
            <span className="yn-hint">O valor fica como está; o desconto vai à parte.</span>
          )}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-vencimento`}>
            Pagar até
          </label>
          <input
            id={`${id}-vencimento`}
            className="yn-input"
            type="date"
            value={campos.vencimento}
            onChange={mudar('vencimento')}
          />
        </div>
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-obs`}>
            Observação
          </label>
          <textarea
            id={`${id}-obs`}
            className="yn-input"
            value={campos.observacoes}
            onChange={mudar('observacoes')}
            maxLength={500}
            placeholder="Ex.: linha preta 120, pedido 88"
          />
        </div>
        <div className="yn-field yn-field--full">
          <span className="yn-label">Fotos (opcional, até {FOTOS_DO_PIX})</span>
          <div className="mkt-actions">
            <label className="yn-btn yn-btn--secondary yn-btn--sm">
              <Camera strokeWidth={1.75} aria-hidden="true" />
              Tirar foto
              <input type="file" accept="image/*" capture="environment" hidden onChange={escolherFotos} />
            </label>
            <label className="yn-btn yn-btn--secondary yn-btn--sm">
              <ImagePlus strokeWidth={1.75} aria-hidden="true" />
              Escolher fotos ou PDF
              <input type="file" accept={ARQUIVO_ACEITO} multiple hidden onChange={escolherFotos} />
            </label>
          </div>
          <span className="yn-hint">O print do Pix, a nota, o pedido: o que ajudar a conferir depois.</span>
          {fotos.length ? (
            <ul className="mkt-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {fotos.map((f, i) => (
                <li key={`${f.name}-${i}`} className="yn-file">
                  <ImagePlus strokeWidth={1.75} aria-hidden="true" />
                  <p className="yn-file__name">{f.name}</p>
                  <button
                    className="yn-btn yn-btn--ghost yn-btn--sm yn-btn--icon"
                    type="button"
                    aria-label={`Tirar ${f.name}`}
                    onClick={() => setFotos((atuais) => atuais.filter((_, j) => j !== i))}
                  >
                    <X strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}
    </Janela>
  );
}
