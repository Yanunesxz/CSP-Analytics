/**
 * Aba "Enviar boleto" (a tela da Paola, do escritório, decisões 0056 e 0057): uma área grande para escolher o PDF, a
 * foto ou o print. No celular, tocar nela abre a câmera, a galeria ou os arquivos. O sistema lê tudo sozinho:
 * do PDF, o texto; da foto, o OCR grátis no navegador; e, se ainda faltar valor, vencimento ou linha, a IA no
 * servidor, como reserva. Categoria vem do que o dono já deu a esse beneficiário, do segmento, da IA ou do nome;
 * empresa vem do CNPJ do pagador. À vista ficam só Empresa e Observações; o resto se corrige em "Corrigir dados".
 * O que não achou fica em branco ("A cadastrar"), nunca inventado.
 */

import { Camera, FileText, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  CATEGORIAS_DE_CONTA,
  EMPRESAS_DE_CONTAS,
  categoriaDoSegmento,
  juntarBoletoDaIa,
  lerBoletoDoTexto,
  lerLinhaDigitavel,
  rotulo,
  type BoletoDaIa,
  type CategoriaDeConta,
  type EmpresaDeConta,
} from '@csp-mkt/shared';
import {
  ARQUIVOS_ACEITOS,
  centavosDigitados,
  preencherBoleto,
  tipoDoArquivo,
  valorNoCampo,
} from '../../data/queries/contas';
import { data, dinheiro } from '../../lib/format';
import { lerComIa } from '../../lib/ia';
import { textoDoArquivo } from '../../lib/leitura';
import { imagemDaPrimeiraPagina } from '../../lib/pdf';
import { chamar, subirArquivo, sugerir } from './acoes';

interface Campos {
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
}

const VAZIOS: Campos = {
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
};

const EMPRESA_GUARDADA = 'contas-empresa';

function empresaGuardada(): EmpresaDeConta | '' {
  try {
    const e = localStorage.getItem(EMPRESA_GUARDADA);
    return (EMPRESAS_DE_CONTAS as readonly string[]).includes(e ?? '') ? (e as EmpresaDeConta) : '';
  } catch {
    return '';
  }
}

export type Leitura = 'nada' | 'lendo' | 'lendo-ia' | 'lido' | 'lido-ia' | 'conferir' | 'falhou' | 'tipo';

export function avisoDaLeitura(
  leitura: Leitura,
): { tom: 'info' | 'warning' | 'success'; texto: string } | null {
  if (leitura === 'lendo') return { tom: 'info', texto: 'Lendo o boleto...' };
  if (leitura === 'lendo-ia') return { tom: 'info', texto: 'A foto está difícil. Pedindo ajuda à IA...' };
  if (leitura === 'lido') return { tom: 'success', texto: 'Li o boleto e preenchi tudo. Confira e salve.' };
  if (leitura === 'lido-ia')
    return {
      tom: 'success',
      texto: 'Li o boleto com ajuda da IA. Confira valor e vencimento antes de salvar.',
    };
  if (leitura === 'conferir')
    return {
      tom: 'warning',
      texto: 'Não deu para ler tudo. Abra "Corrigir dados" e complete o que ficou em branco.',
    };
  if (leitura === 'falhou')
    return { tom: 'warning', texto: 'Não deu para ler este arquivo. Abra "Corrigir dados" e digite.' };
  if (leitura === 'tipo')
    return { tom: 'warning', texto: 'Esse tipo de arquivo não entra. Envie o PDF, a foto ou o print.' };
  return null;
}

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

/** O que ainda falta para o boleto ficar completo (abre "Corrigir dados" sozinho). */
function falta(c: Campos): boolean {
  return !c.valor || !c.vencimento || !c.beneficiario;
}

function mesDaCompetencia(competencia: string): string {
  return competencia ? `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}` : 'A cadastrar';
}

export function EnviarBoleto({ aoSalvar }: { aoSalvar: (codigo: string) => void }) {
  const id = useId();
  const campoDoArquivo = useRef<HTMLInputElement>(null);
  const leituraAtual = useRef(0);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Campos>(() => ({ ...VAZIOS, empresa: empresaGuardada() }));
  const [leitura, setLeitura] = useState<Leitura>('nada');
  const [corrigir, setCorrigir] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);

  const mudar =
    (campo: keyof Campos) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setCampos((c) => ({ ...c, [campo]: e.target.value }));

  const mudarEmpresa = (e: ChangeEvent<HTMLSelectElement>) => {
    const empresa = e.target.value as EmpresaDeConta | '';
    setCampos((c) => ({ ...c, empresa }));
    try {
      if (empresa) localStorage.setItem(EMPRESA_GUARDADA, empresa);
    } catch {
      /* sem localStorage: só não lembra */
    }
  };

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

  const escolher = async (f: File | null) => {
    const vez = ++leituraAtual.current;
    setArquivo(f);
    setErro(null);
    setCorrigir(false);
    setCampos((c) => ({ ...VAZIOS, empresa: c.empresa, observacoes: c.observacoes }));
    if (!f) {
      setLeitura('nada');
      return;
    }
    const tipo = tipoDoArquivo(f);
    if (!tipo) {
      setArquivo(null);
      setLeitura('tipo');
      return;
    }
    setLeitura('lendo');
    try {
      const { texto, porImagem } = await textoDoArquivo(f);
      let lido = lerBoletoDoTexto(texto);
      let ia: BoletoDaIa | null = null;
      // A IA só entra quando a leitura grátis não achou o essencial, ou para a categoria que nada mais sabe.
      const faltaEssencial = !lido.linha || lido.valorCentavos === null || lido.vencimento === null;
      if (faltaEssencial && vez === leituraAtual.current) {
        setLeitura('lendo-ia');
        const imagem = porImagem ? (tipo.foto ? f : await imagemDaPrimeiraPagina(f)) : null;
        ia = await lerComIa('boleto', { imagem, texto: porImagem ? null : texto });
        if (ia) lido = juntarBoletoDaIa(lido, ia);
      }
      const sugestao = await sugerir({
        beneficiary: lido.beneficiario,
        beneficiary_doc: lido.cnpjDoBeneficiario,
        payer_doc: lido.cnpjDoPagador,
      });
      let preenchido = preencherBoleto(lido, sugestao, ia);
      if (!preenchido.categoria && !ia && texto.trim()) {
        ia = await lerComIa('boleto', { texto });
        if (ia) preenchido = preencherBoleto(lido, sugestao, ia);
      }
      if (vez !== leituraAtual.current) return;
      const novos: Campos = {
        ...VAZIOS,
        categoria: preenchido.categoria ?? '',
        beneficiario: preenchido.beneficiario ?? '',
        documento: preenchido.documento ?? '',
        pagador: lido.cnpjDoPagador ?? '',
        descricao: preenchido.descricao ?? '',
        competencia: preenchido.competencia ?? '',
        vencimento: preenchido.vencimento ?? '',
        valor: valorNoCampo(preenchido.valorCentavos),
        linha: preenchido.linha ?? '',
        codigoDeBarras: preenchido.codigoDeBarras ?? '',
      };
      setCampos((c) => ({ ...novos, empresa: preenchido.empresa ?? c.empresa, observacoes: c.observacoes }));
      const incompleto = falta(novos) || lido.linhaInvalida;
      setCorrigir(incompleto);
      setLeitura(incompleto ? 'conferir' : ia ? 'lido-ia' : 'lido');
    } catch {
      if (vez !== leituraAtual.current) return;
      setCorrigir(true);
      setLeitura('falhou');
    }
  };

  const soltar = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setArrastando(false);
    void escolher(e.dataTransfer.files[0] ?? null);
  };

  const avisoLinha = avisoDaLinha(campos.linha);
  const lendo = leitura === 'lendo' || leitura === 'lendo-ia';
  const centavos = centavosDigitados(campos.valor);
  const faltaArquivo = tentou && !arquivo;
  const faltaEmpresa = tentou && !campos.empresa;
  const valorInvalido = tentou && campos.valor.trim() !== '' && centavos === null;
  const linhaRuim = tentou && avisoLinha?.tom === 'danger';
  const linhaIncompleta = tentou && campos.linha.trim() !== '' && avisoLinha === null;

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setTentou(true);
    const linhaNaoFecha = campos.linha.trim() !== '' && avisoLinha?.tom !== 'success';
    const valorRuim = campos.valor.trim() !== '' && centavos === null;
    if (linhaNaoFecha || valorRuim) setCorrigir(true);
    if (!arquivo || !campos.empresa || valorRuim || linhaNaoFecha || lendo) return;
    setSalvando(true);
    setErro(null);
    const subida = await subirArquivo('boletos', arquivo);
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
        payer_doc: campos.pagador,
        description: campos.descricao,
        competence: campos.competencia,
        due_on: campos.vencimento,
        amount_cents: centavos,
        barcode: campos.codigoDeBarras,
        digitable_line: campos.linha.replace(/\D/g, ''),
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
    // Limpa para o próximo, com a mesma empresa (quem manda vários costuma mandar da mesma).
    setCampos({ ...VAZIOS, empresa: campos.empresa });
    setArquivo(null);
    setLeitura('nada');
    setCorrigir(false);
    setTentou(false);
    if (campoDoArquivo.current) campoDoArquivo.current.value = '';
    aoSalvar(r.dados.code);
  };

  const aviso = avisoDaLeitura(leitura);
  const foto = arquivo ? tipoDoArquivo(arquivo)?.foto : false;
  const lidoAlgo = arquivo !== null && !lendo && leitura !== 'tipo';

  return (
    <form
      className="yn-card mkt-stack mkt-enviar-boleto"
      onSubmit={(e) => void salvar(e)}
      noValidate
      aria-labelledby={`${id}-titulo`}
    >
      <div>
        <h2 id={`${id}-titulo`}>Enviar boleto</h2>
        <p className="yn-muted text-sm">
          Um boleto por vez. O sistema lê sozinho e ele entra como pendente para o Wesley pagar.
        </p>
      </div>
      <div className="yn-field">
        <label
          className="yn-dropzone mkt-dropzone-grande"
          htmlFor={`${id}-arquivo`}
          data-dragging={arrastando || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={soltar}
        >
          {arquivo ? (
            foto ? (
              <Camera className="yn-icon-24" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <FileText className="yn-icon-24" strokeWidth={1.75} aria-hidden="true" />
            )
          ) : (
            <Upload className="yn-icon-24" strokeWidth={1.75} aria-hidden="true" />
          )}
          <strong>{arquivo ? arquivo.name : 'Toque para escolher o boleto'}</strong>
          <span>
            {arquivo
              ? 'Toque de novo para trocar.'
              : 'PDF, foto ou print. No celular abre a câmera ou a galeria; no computador, pode arrastar o arquivo para cá.'}
          </span>
        </label>
        <input
          ref={campoDoArquivo}
          id={`${id}-arquivo`}
          className="yn-sr-only"
          type="file"
          accept={ARQUIVOS_ACEITOS}
          aria-invalid={faltaArquivo || undefined}
          aria-describedby={faltaArquivo ? `${id}-arquivo-erro` : undefined}
          onChange={(e) => void escolher(e.target.files?.[0] ?? null)}
        />
        {faltaArquivo ? (
          <span className="yn-error" id={`${id}-arquivo-erro`}>
            Escolha o PDF, a foto ou o print do boleto.
          </span>
        ) : null}
      </div>

      {aviso ? (
        <div className="yn-alert" data-tone={aviso.tom} role="status">
          {lendo ? <span className="yn-spinner" aria-hidden="true" /> : null}
          <div>{aviso.texto}</div>
        </div>
      ) : null}

      {lidoAlgo ? (
        <dl className="yn-dl" aria-label="O que o sistema leu">
          <div>
            <dt>Beneficiário</dt>
            <dd>{campos.beneficiario || 'A cadastrar'}</dd>
          </div>
          <div>
            <dt>Valor</dt>
            <dd>{centavos !== null ? dinheiro(centavos) : 'A cadastrar'}</dd>
          </div>
          <div>
            <dt>Vencimento</dt>
            <dd>{campos.vencimento ? data(campos.vencimento) : 'A cadastrar'}</dd>
          </div>
          <div>
            <dt>Categoria</dt>
            <dd>{campos.categoria ? rotulo('apCategory', campos.categoria) : 'A definir'}</dd>
          </div>
          <div>
            <dt>Competência</dt>
            <dd>{mesDaCompetencia(campos.competencia)}</dd>
          </div>
          <div>
            <dt>Descrição</dt>
            <dd>{campos.descricao || 'A cadastrar'}</dd>
          </div>
        </dl>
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
            onChange={mudarEmpresa}
            aria-invalid={faltaEmpresa || undefined}
            aria-describedby={faltaEmpresa ? `${id}-empresa-erro` : `${id}-empresa-dica`}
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
          ) : (
            <span className="yn-hint" id={`${id}-empresa-dica`}>
              O sistema aprende pelo CNPJ do pagador e escolhe sozinho da próxima vez.
            </span>
          )}
        </div>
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

      <details
        className="yn-accordion"
        open={corrigir}
        onToggle={(e) => setCorrigir((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>Corrigir dados</summary>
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
      </details>

      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}

      <div className="mkt-actions mkt-actions--fim">
        <button
          className="yn-btn yn-btn--primary"
          type="submit"
          disabled={salvando || lendo}
          aria-busy={salvando}
        >
          {salvando ? 'Salvando' : 'Salvar boleto'}
        </button>
      </div>
    </form>
  );
}
