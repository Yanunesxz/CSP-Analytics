/**
 * "Enviar boleto": escolhe o PDF, o sistema lê a linha digitável e o texto (sem IA, decisão 0056) e preenche o que
 * achou; a pessoa confere, escolhe a empresa e salva. O que não achou fica em branco ("A cadastrar"), nunca inventado.
 */

import { FileText, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import {
  CATEGORIAS_DE_CONTA,
  EMPRESAS_DE_CONTAS,
  categoriaDoSegmento,
  lerBoletoDoTexto,
  rotulo,
  type CategoriaDeConta,
  type EmpresaDeConta,
} from '@csp-mkt/shared';
import { centavosDigitados, valorNoCampo } from '../../data/queries/contas';
import { textoDoPdf } from '../../lib/pdf';
import { Janela } from '../trafego-ia/Janela';
import { chamar, subirPdf } from './acoes';

interface Campos {
  empresa: EmpresaDeConta | '';
  categoria: CategoriaDeConta | '';
  beneficiario: string;
  documento: string;
  descricao: string;
  competencia: string;
  vencimento: string;
  valor: string;
  linha: string;
  codigoDeBarras: string;
  observacoes: string;
}

const VAZIOS: Campos = {
  empresa: '',
  categoria: '',
  beneficiario: '',
  documento: '',
  descricao: '',
  competencia: '',
  vencimento: '',
  valor: '',
  linha: '',
  codigoDeBarras: '',
  observacoes: '',
};

export type Leitura = 'nada' | 'lendo' | 'lido' | 'sem-texto' | 'linha-invalida' | 'falhou';

export function avisoDaLeitura(
  leitura: Leitura,
): { tom: 'info' | 'warning' | 'success'; texto: string } | null {
  if (leitura === 'lendo') return { tom: 'info', texto: 'Lendo o PDF...' };
  if (leitura === 'lido')
    return { tom: 'success', texto: 'Li o PDF e preenchi o que achei. Confira antes de salvar.' };
  if (leitura === 'sem-texto')
    return { tom: 'warning', texto: 'O PDF não tem texto (deve ser foto ou escaneado). Digite os dados.' };
  if (leitura === 'linha-invalida')
    return {
      tom: 'warning',
      texto: 'Achei uma linha digitável, mas os dígitos não fecham. Confira o valor e o vencimento.',
    };
  if (leitura === 'falhou') return { tom: 'warning', texto: 'Não deu para ler este PDF. Digite os dados.' };
  return null;
}

export function EnviarBoleto({
  aoFechar,
  aoSalvar,
}: {
  aoFechar: () => void;
  aoSalvar: (codigo: string) => void;
}) {
  const id = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIOS);
  const [leitura, setLeitura] = useState<Leitura>('nada');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);

  const mudar =
    (campo: keyof Campos) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setCampos((c) => ({ ...c, [campo]: e.target.value }));

  const escolher = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setArquivo(f);
    setErro(null);
    if (!f) return;
    setLeitura('lendo');
    try {
      const texto = await textoDoPdf(f);
      if (texto.trim().length < 20) {
        setLeitura('sem-texto');
        return;
      }
      const lido = lerBoletoDoTexto(texto);
      setCampos((c) => ({
        ...c,
        categoria: c.categoria || categoriaDoSegmento(lido.linha?.segmento ?? null) || '',
        beneficiario: c.beneficiario || lido.beneficiario || '',
        documento: c.documento || lido.cnpjDoBeneficiario || '',
        vencimento: c.vencimento || lido.vencimento || '',
        competencia: c.competencia || (lido.vencimento ? lido.vencimento.slice(0, 7) : ''),
        valor: c.valor || valorNoCampo(lido.valorCentavos),
        linha: lido.linha?.linha ?? '',
        codigoDeBarras: lido.linha?.codigoDeBarras ?? '',
      }));
      setLeitura(lido.linhaInvalida ? 'linha-invalida' : 'lido');
    } catch {
      setLeitura('falhou');
    }
  };

  const faltaArquivo = tentou && !arquivo;
  const faltaEmpresa = tentou && !campos.empresa;
  const valorInvalido = tentou && campos.valor.trim() !== '' && centavosDigitados(campos.valor) === null;

  const salvar = async () => {
    setTentou(true);
    if (
      !arquivo ||
      !campos.empresa ||
      (campos.valor.trim() !== '' && centavosDigitados(campos.valor) === null)
    )
      return;
    setSalvando(true);
    setErro(null);
    const subida = await subirPdf('boletos', arquivo);
    if (!subida.ok) {
      setErro(subida.mensagem);
      setSalvando(false);
      return;
    }
    const r = await chamar<{ code: string }>('ap_create_bill', {
      p: {
        company: campos.empresa,
        category: campos.categoria || null,
        beneficiary: campos.beneficiario,
        beneficiary_doc: campos.documento,
        description: campos.descricao,
        competence: campos.competencia,
        due_on: campos.vencimento,
        amount_cents: centavosDigitados(campos.valor),
        barcode: campos.codigoDeBarras,
        digitable_line: campos.linha,
        notes: campos.observacoes,
        file_path: subida.dados,
        file_name: arquivo.name,
      },
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    aoSalvar(r.dados.code);
  };

  const aviso = avisoDaLeitura(leitura);

  return (
    <Janela
      titulo="Enviar boleto"
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={arquivo !== null}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Salvar boleto'}
        </button>
      }
    >
      <div className="yn-field">
        <label className="yn-dropzone" htmlFor={`${id}-pdf`}>
          {arquivo ? (
            <FileText strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Upload strokeWidth={1.75} aria-hidden="true" />
          )}
          <strong>{arquivo ? arquivo.name : 'Escolher o PDF do boleto'}</strong>
          <span>Só PDF. O original fica guardado do jeito que veio.</span>
        </label>
        <input
          id={`${id}-pdf`}
          className="yn-sr-only"
          type="file"
          accept="application/pdf,.pdf"
          data-foco-inicial
          aria-invalid={faltaArquivo || undefined}
          aria-describedby={faltaArquivo ? `${id}-pdf-erro` : undefined}
          onChange={(e) => void escolher(e)}
        />
        {faltaArquivo ? (
          <span className="yn-error" id={`${id}-pdf-erro`}>
            Escolha o PDF do boleto.
          </span>
        ) : null}
      </div>

      {aviso ? (
        <div className="yn-alert" data-tone={aviso.tom} role="status">
          <div>{aviso.texto}</div>
        </div>
      ) : null}

      <div className="yn-form-grid">
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-empresa`}>
            Empresa
          </label>
          <select
            id={`${id}-empresa`}
            className="yn-input"
            value={campos.empresa}
            onChange={mudar('empresa')}
            aria-invalid={faltaEmpresa || undefined}
            aria-describedby={faltaEmpresa ? `${id}-empresa-erro` : undefined}
          >
            <option value="">Escolha</option>
            {EMPRESAS_DE_CONTAS.map((e) => (
              <option key={e} value={e}>
                {rotulo('apCompany', e)}
              </option>
            ))}
          </select>
          {faltaEmpresa ? (
            <span className="yn-error" id={`${id}-empresa-erro`}>
              Escolha a empresa que paga.
            </span>
          ) : null}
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
            Beneficiário
          </label>
          <input
            id={`${id}-beneficiario`}
            className="yn-input"
            value={campos.beneficiario}
            onChange={mudar('beneficiario')}
            maxLength={120}
          />
        </div>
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
          <span className="yn-hint">O mês a que a despesa pertence.</span>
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
            placeholder="Ex.: conta de luz da fábrica"
          />
        </div>
        {campos.linha ? (
          <div className="yn-field yn-field--full">
            <span className="yn-label">Linha digitável</span>
            <span className="yn-muted text-sm" style={{ overflowWrap: 'anywhere' }}>
              {campos.linha}
            </span>
          </div>
        ) : null}
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-obs`}>
            Observações
          </label>
          <textarea
            id={`${id}-obs`}
            className="yn-input"
            value={campos.observacoes}
            onChange={mudar('observacoes')}
            maxLength={500}
          />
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
