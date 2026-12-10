/**
 * Os campos do boleto que a leitura preenche e a pessoa pode mudar (decisão 0058): na tela de enviar, antes de
 * salvar, e no "Editar" da lista, depois de salvo. A linha digitável que fecha completa valor, vencimento, competência
 * e categoria que ainda estão em branco, sem trocar o que foi digitado.
 */

import { useEffect, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import {
  CATEGORIAS_DE_CONTA,
  categoriaDoSegmento,
  lerLinhaDigitavel,
  rotulo,
  type CategoriaDeConta,
  type EmpresaDeConta,
} from '@csp-mkt/shared';
import {
  centavosDigitados,
  valorNoCampo,
  type FormaDePagamento,
  type NomeConhecido,
} from '../../data/queries/contas';
import { nomesConhecidos } from './acoes';
import { data, dinheiro } from '../../lib/format';

export interface Campos {
  empresa: EmpresaDeConta | '';
  categoria: CategoriaDeConta | '';
  beneficiario: string;
  documento: string;
  pagador: string;
  descricao: string;
  competencia: string;
  vencimento: string;
  valor: string;
  linha: string;
  codigoDeBarras: string;
  observacoes: string;
  /** Área de Pix: '' = pela linha (com linha é boleto, sem é Pix); a pessoa pode escolher. */
  forma: FormaDePagamento | '';
  /** Chave Pix ou código copia e cola. */
  codigoPix: string;
  /** Desconto ou abatimento impresso no boleto (decisão 0073), como 167,10; '' = sem desconto. */
  desconto: string;
}

/** A forma que vale: a escolhida, ou pela linha. */
export function formaDosCampos(c: Campos): FormaDePagamento {
  return c.forma || (c.linha.replace(/\D/g, '') ? 'boleto' : 'pix');
}

export const VAZIOS: Campos = {
  empresa: '',
  categoria: '',
  beneficiario: '',
  documento: '',
  pagador: '',
  descricao: '',
  competencia: '',
  vencimento: '',
  valor: '',
  linha: '',
  codigoDeBarras: '',
  observacoes: '',
  forma: '',
  codigoPix: '',
  desconto: '',
};

/** O que a linha digitada diz: o valor e o vencimento que ela traz, ou por que não fecha. */
export function avisoDaLinha(
  linha: string,
  hoje: Date = new Date(),
): { tom: 'success' | 'danger'; texto: string } | null {
  const digitos = linha.replace(/\D/g, '');
  if (digitos.length === 0) return null;
  const lida = lerLinhaDigitavel(digitos, hoje);
  if (lida === 'tamanho')
    return digitos.length < 47
      ? null
      : {
          tom: 'danger',
          texto: 'A linha digitável tem 47 números (boleto) ou 48 (conta de consumo e imposto).',
        };
  if (lida === 'digito')
    return { tom: 'danger', texto: 'Os números não conferem. Confira se não trocou nenhum.' };
  const partes = [
    lida.valorCentavos !== null ? dinheiro(lida.valorCentavos) : null,
    lida.vencimento ? `vence ${data(lida.vencimento)}` : null,
  ].filter(Boolean);
  return { tom: 'success', texto: `Linha confere${partes.length ? `: ${partes.join(', ')}` : ''}.` };
}

/** O que impede de gravar: linha que não fecha ou valor fora do formato. */
export function camposComErro(c: Campos): boolean {
  const aviso = avisoDaLinha(c.linha);
  const linhaNaoFecha = c.linha.trim() !== '' && aviso?.tom !== 'success';
  const valorRuim = c.valor.trim() !== '' && centavosDigitados(c.valor) === null;
  return linhaNaoFecha || valorRuim;
}

/**
 * "Salvar mesmo com pendência" (pedido do dono): o que não confere não vai ao banco. A linha que não fecha sai do
 * campo e fica guardada nas Observações (para quem completar depois); o valor que não se entende fica em branco.
 */
export function semErros(c: Campos): Campos {
  const aviso = avisoDaLinha(c.linha);
  const linhaRuim = c.linha.trim() !== '' && aviso?.tom !== 'success';
  const valorRuim = c.valor.trim() !== '' && centavosDigitados(c.valor) === null;
  const nota = linhaRuim ? `Linha lida que não confere: ${c.linha.trim()}` : '';
  return {
    ...c,
    linha: linhaRuim ? '' : c.linha,
    codigoDeBarras: linhaRuim ? '' : c.codigoDeBarras,
    valor: valorRuim ? '' : c.valor,
    observacoes: [c.observacoes.trim(), nota].filter(Boolean).join(' · ').slice(0, 500),
  };
}

export function CamposDoBoleto({
  id,
  campos,
  setCampos,
  tentou,
  comDesconto = false,
}: {
  id: string;
  campos: Campos;
  setCampos: Dispatch<SetStateAction<Campos>>;
  tentou: boolean;
  /** Na conferência do boleto lido: mostra o desconto impresso (o Editar tem o campo dele). */
  comDesconto?: boolean;
}) {
  const [nomes, setNomes] = useState<NomeConhecido[]>([]);
  useEffect(() => {
    let vivo = true;
    void nomesConhecidos().then((n) => {
      if (vivo) setNomes(n);
    });
    return () => {
      vivo = false;
    };
  }, []);

  /** Escolher um nome da lista completa o nome inteiro e, se faltar, o CNPJ dele. */
  const mudarBeneficiario = (e: ChangeEvent<HTMLInputElement>) => {
    const texto = e.target.value;
    const escolhido = nomes.find((n) => n.nome === texto);
    setCampos((c) => ({
      ...c,
      beneficiario: texto,
      documento: c.documento || escolhido?.documento || '',
    }));
  };

  const mudar =
    (campo: keyof Campos) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setCampos((c) => ({ ...c, [campo]: e.target.value }));

  /** A linha digitável preenche valor, vencimento e categoria que ainda estão em branco (nunca troca o digitado). */
  const mudarLinha = (texto: string) => {
    const lida = lerLinhaDigitavel(texto);
    setCampos((c) =>
      typeof lida === 'string'
        ? { ...c, linha: texto, codigoDeBarras: '' }
        : {
            ...c,
            linha: texto,
            codigoDeBarras: lida.codigoDeBarras,
            valor: c.valor || valorNoCampo(lida.valorCentavos),
            vencimento: c.vencimento || lida.vencimento || '',
            competencia: c.competencia || (lida.vencimento ? lida.vencimento.slice(0, 7) : ''),
            categoria: c.categoria || categoriaDoSegmento(lida.segmento) || '',
          },
    );
  };

  const avisoLinha = avisoDaLinha(campos.linha);
  const valorInvalido = tentou && campos.valor.trim() !== '' && centavosDigitados(campos.valor) === null;
  const linhaRuim = tentou && avisoLinha?.tom === 'danger';
  const linhaIncompleta = tentou && campos.linha.trim() !== '' && avisoLinha === null;

  return (
    <div className="yn-form-grid">
      <div className="yn-field yn-field--full">
        <label className="yn-label" htmlFor={`${id}-linha`}>
          Linha digitável
        </label>
        <input
          id={`${id}-linha`}
          className="yn-input"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Os números embaixo do código de barras"
          value={campos.linha}
          onChange={(e) => mudarLinha(e.target.value)}
          aria-invalid={linhaRuim || linhaIncompleta || undefined}
          aria-describedby={`${id}-linha-aviso`}
        />
        {avisoLinha ? (
          <span
            id={`${id}-linha-aviso`}
            className={avisoLinha.tom === 'danger' ? 'yn-error' : 'yn-hint'}
            style={avisoLinha.tom === 'success' ? { color: 'var(--color-success)' } : undefined}
          >
            {avisoLinha.texto}
          </span>
        ) : (
          <span id={`${id}-linha-aviso`} className={linhaIncompleta ? 'yn-error' : 'yn-hint'}>
            {linhaIncompleta
              ? 'Faltam números: a linha tem 47 ou 48.'
              : 'Pode colar com pontos e espaços. Evita lançar o mesmo boleto duas vezes.'}
          </span>
        )}
      </div>
      <div className="yn-field yn-field--full">
        <label className="yn-label" htmlFor={`${id}-beneficiario`}>
          Beneficiário
        </label>
        <input
          id={`${id}-beneficiario`}
          className="yn-input"
          value={campos.beneficiario}
          onChange={mudarBeneficiario}
          maxLength={120}
          list={`${id}-nomes`}
          autoComplete="off"
        />
        <datalist id={`${id}-nomes`}>
          {nomes.map((n) => (
            <option key={`${n.documento ?? ''}-${n.nome}`} value={n.nome} />
          ))}
        </datalist>
        <span className="yn-hint">Comece a digitar e escolha um nome já usado.</span>
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-forma`}>
          Forma de pagamento
        </label>
        <select
          id={`${id}-forma`}
          className="yn-input"
          value={formaDosCampos(campos)}
          onChange={(e) => setCampos((c) => ({ ...c, forma: e.target.value as FormaDePagamento }))}
        >
          <option value="boleto">Boleto</option>
          <option value="pix">Pix</option>
        </select>
        <span className="yn-hint">Sem linha digitável, entra como Pix.</span>
      </div>
      {formaDosCampos(campos) === 'pix' ? (
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-pix`}>
            Chave ou código Pix
          </label>
          <input
            id={`${id}-pix`}
            className="yn-input"
            value={campos.codigoPix}
            onChange={mudar('codigoPix')}
            maxLength={512}
            autoComplete="off"
          />
          <span className="yn-hint">
            O copia e cola ou a chave (CNPJ, e-mail, telefone). Vira o "Copiar Pix".
          </span>
        </div>
      ) : null}
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-valor`}>
          Valor do boleto
        </label>
        <input
          id={`${id}-valor`}
          className="yn-input"
          inputMode="decimal"
          placeholder="0,00"
          value={campos.valor}
          onChange={mudar('valor')}
          aria-invalid={valorInvalido || undefined}
          aria-describedby={valorInvalido ? `${id}-valor-erro` : undefined}
        />
        {valorInvalido ? (
          <span className="yn-error" id={`${id}-valor-erro`}>
            Use o formato 1.234,56.
          </span>
        ) : null}
      </div>
      {comDesconto ? (
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-desconto-lido`}>
            Desconto no boleto
          </label>
          <input
            id={`${id}-desconto-lido`}
            className="yn-input"
            inputMode="decimal"
            placeholder="0,00"
            value={campos.desconto}
            onChange={mudar('desconto')}
          />
          <span className="yn-hint">
            Desconto ou abatimento impresso. O valor fica; a pagar sai com o desconto.
          </span>
        </div>
      ) : null}
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-vencimento`}>
          Vencimento
        </label>
        <input
          id={`${id}-vencimento`}
          className="yn-input"
          type="date"
          value={campos.vencimento}
          onChange={mudar('vencimento')}
        />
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
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-competencia`}>
          Competência
        </label>
        <input
          id={`${id}-competencia`}
          className="yn-input"
          type="month"
          value={campos.competencia}
          onChange={mudar('competencia')}
        />
      </div>
      <div className="yn-field">
        <label className="yn-label" htmlFor={`${id}-documento`}>
          CNPJ ou CPF do beneficiário
        </label>
        <input
          id={`${id}-documento`}
          className="yn-input"
          inputMode="numeric"
          value={campos.documento}
          onChange={mudar('documento')}
        />
      </div>
      <div className="yn-field yn-field--full">
        <label className="yn-label" htmlFor={`${id}-descricao`}>
          Descrição
        </label>
        <input
          id={`${id}-descricao`}
          className="yn-input"
          value={campos.descricao}
          onChange={mudar('descricao')}
          maxLength={200}
        />
      </div>
    </div>
  );
}
