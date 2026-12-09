/**
 * Aba "Enviar boleto" (a tela da Paola, do escritório, decisões 0056 e 0057): uma área grande para escolher o PDF, a
 * foto ou o print. No celular, tocar nela abre a câmera, a galeria ou os arquivos. O sistema lê tudo sozinho:
 * do PDF, o texto; da foto, o OCR grátis no navegador; e, se ainda faltar valor, vencimento ou linha, a IA no
 * servidor, como reserva. Categoria vem do que o dono já deu a esse beneficiário, do segmento, da IA ou do nome;
 * empresa vem do CNPJ do pagador. À vista ficam só Empresa e Observações; o resto se corrige em "Corrigir dados".
 * O que não achou fica em branco ("A cadastrar"), nunca inventado.
 */

import { Camera, CircleAlert, FileText, SkipForward, TriangleAlert, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  EMPRESAS_DE_CONTAS,
  juntarBoletoDaIa,
  lerBoletoDoTexto,
  rotulo,
  type BoletoDaIa,
  type BoletoDoPdf,
  type EmpresaDeConta,
} from '@csp-mkt/shared';
import { empresasPermitidas } from './empresas';
import { marcaUnicaAtual } from '../../lib/auth';
import {
  ARQUIVOS_ACEITOS,
  centavosDigitados,
  nomeConhecido,
  preencherBoleto,
  tipoDoArquivo,
  valorNoCampo,
} from '../../data/queries/contas';
import { data, dinheiro, plural } from '../../lib/format';
import { lerComIa } from '../../lib/ia';
import { textoDoArquivo } from '../../lib/leitura';
import { imagemDaPrimeiraPagina } from '../../lib/pdf';
import { abrirZip, eZip } from '../../lib/zip';
import {
  chamar,
  nomesConhecidos,
  procurarRepetido,
  subirArquivo,
  sugerir,
  type Gravacao,
  type Repetido,
} from './acoes';
import { CamposDoBoleto, VAZIOS, camposComErro, semErros, type Campos } from './CamposDoBoleto';
import { VerArquivo } from './VerArquivo';

const EMPRESA_GUARDADA = 'contas-empresa';

function empresaGuardada(): EmpresaDeConta | '' {
  const unica = marcaUnicaAtual();
  if (unica) return unica;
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
      texto: 'Não deu para ler tudo. Complete em "Ver e mudar os dados" o que ficou em branco.',
    };
  if (leitura === 'falhou')
    return { tom: 'warning', texto: 'Não deu para ler este arquivo. Digite em "Ver e mudar os dados".' };
  if (leitura === 'tipo')
    return {
      tom: 'warning',
      texto: 'Esse tipo de arquivo não entra. Envie o PDF, a foto, o print ou um .zip.',
    };
  return null;
}

/** O que ainda falta para o boleto ficar completo (abre "Ver e mudar os dados" sozinho). */
function falta(c: Campos): boolean {
  return !c.valor || !c.vencimento || !c.beneficiario;
}

/** O que vai ao banco para saber se o boleto já foi enviado. */
function paraConferir(c: Campos) {
  return {
    barcode: c.codigoDeBarras || null,
    digitable_line: c.linha.replace(/\D/g, '') || null,
    beneficiary: c.beneficiario || null,
    beneficiary_doc: c.documento || null,
    amount_cents: centavosDigitados(c.valor),
    due_on: c.vencimento || null,
  };
}

export interface BoletoLido {
  campos: Campos;
  /** A IA ajudou nesta leitura. */
  comIa: boolean;
  /** Faltou valor, vencimento ou beneficiário, ou a linha achada não fecha: a pessoa confere. */
  incompleto: boolean;
}

/**
 * Lê um boleto do jeito de sempre: texto do PDF ou OCR da foto, a IA só como reserva, e o que o banco já sabe
 * (categoria do beneficiário, empresa do pagador). `empresa` fica '' quando nada a identificou. Lança se o arquivo
 * não abre; `null` se o tipo não entra.
 */
export async function lerUmBoleto(
  f: File,
  aoChamarIa: () => void = () => undefined,
): Promise<BoletoLido | null> {
  const tipo = tipoDoArquivo(f);
  if (!tipo) return null;
  const { texto, porImagem } = await textoDoArquivo(f);
  const conhecidos = await nomesConhecidos();
  // O nome que já existe vence o lido: o mesmo CNPJ, ou o nome cortado ou quase igual.
  const comNomeConhecido = (b: BoletoDoPdf): BoletoDoPdf => {
    const c = nomeConhecido(b.beneficiario, b.cnpjDoBeneficiario, conhecidos);
    return c ? { ...b, beneficiario: c.nome, cnpjDoBeneficiario: b.cnpjDoBeneficiario ?? c.documento } : b;
  };
  let lido = comNomeConhecido(lerBoletoDoTexto(texto));
  let ia: BoletoDaIa | null = null;
  // A IA só entra quando a leitura grátis não achou o essencial, ou para a categoria que nada mais sabe.
  const faltaEssencial =
    !lido.linha || lido.valorCentavos === null || lido.vencimento === null || !lido.beneficiario;
  if (faltaEssencial) {
    aoChamarIa();
    const imagem = porImagem ? (tipo.foto ? f : await imagemDaPrimeiraPagina(f)) : null;
    ia = await lerComIa('boleto', { imagem, texto: porImagem ? null : texto });
    if (ia) lido = comNomeConhecido(juntarBoletoDaIa(lido, ia));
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
  const campos: Campos = {
    ...VAZIOS,
    empresa: marcaUnicaAtual() ?? preenchido.empresa ?? '',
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
  return { campos, comIa: ia !== null, incompleto: falta(campos) || lido.linhaInvalida };
}

/** Sobe o arquivo e grava o boleto. */
export async function gravarBoleto(arquivo: File, campos: Campos): Promise<Gravacao<{ code: string }>> {
  const subida = await subirArquivo('boletos', arquivo);
  if (!subida.ok) return subida;
  const gravado = await chamar<{ code: string }>('ap_create_bill', {
    p: {
      company: campos.empresa,
      category: campos.categoria || null,
      beneficiary: campos.beneficiario,
      beneficiary_doc: campos.documento,
      payer_doc: campos.pagador,
      description: campos.descricao,
      competence: campos.competencia,
      due_on: campos.vencimento,
      amount_cents: centavosDigitados(campos.valor),
      barcode: campos.codigoDeBarras,
      digitable_line: campos.linha.replace(/\D/g, ''),
      notes: campos.observacoes,
      file_path: subida.dados,
      file_name: arquivo.name,
    },
  });
  if (gravado.ok) void nomesConhecidos(true);
  return gravado;
}

/** Abre os .zip e devolve todos os arquivos, um por boleto. */
async function abrirTodos(arquivos: File[]): Promise<File[]> {
  const todos: File[] = [];
  for (const f of arquivos) {
    if (!eZip(f)) {
      todos.push(f);
      continue;
    }
    try {
      todos.push(...(await abrirZip(f)));
    } catch {
      /* .zip que não abre: fica de fora, e a tela diz que não entrou nada se for o único */
    }
  }
  return todos;
}

function mesDaCompetencia(competencia: string): string {
  return competencia ? `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}` : 'A cadastrar';
}

type ItemDoLote = {
  arquivo: File;
  estado: 'espera' | 'lendo' | 'salvando' | 'salvo' | 'conferir' | 'repetido' | 'erro';
  texto?: string;
  /** O que foi lido, para "Salvar todos com pendência" sem ler de novo. */
  campos?: Campos;
};

const ROTULO_DO_ITEM: Record<
  ItemDoLote['estado'],
  { texto: string; tom?: 'success' | 'warning' | 'danger' }
> = {
  espera: { texto: 'Na fila' },
  lendo: { texto: 'Lendo' },
  salvando: { texto: 'Salvando' },
  salvo: { texto: 'Salvo', tom: 'success' },
  conferir: { texto: 'Conferir', tom: 'warning' },
  repetido: { texto: 'Repetido, não entrou', tom: 'danger' },
  erro: { texto: 'Tipo que não entra', tom: 'danger' },
};

export function EnviarBoleto({
  aoSalvar,
  aoTerminarLote = () => undefined,
}: {
  aoSalvar: (codigo: string) => void;
  aoTerminarLote?: () => void;
}) {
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
  // O .zip: os arquivos que ainda vêm depois deste, um boleto por vez.
  const [fila, setFila] = useState<File[]>([]);
  const [daFila, setDaFila] = useState({ atual: 0, total: 0 });
  // Já existe? `igual` bloqueia; `parecidos` pedem a pessoa conferir.
  const [repetido, setRepetido] = useState<Repetido | null>(null);
  const [naoERepetido, setNaoERepetido] = useState(false);
  // Em massa: cada arquivo e o que aconteceu com ele.
  const [lote, setLote] = useState<ItemDoLote[] | null>(null);
  // Várias fotos seguidas (pedido do dono): cada foto entra aqui sem esperar a leitura; "Ler e enviar" manda todas.
  const [fotos, setFotos] = useState<File[]>([]);
  const [emMassa, setEmMassa] = useState(false);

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

  /** Escolheu arquivos: um só vai para o formulário; vários (ou um .zip com vários) vão em massa. */
  const receber = async (escolhidos: File[]) => {
    setLote(null);
    setFila([]);
    setDaFila({ atual: 0, total: 0 });
    if (escolhidos.length === 0) return;
    const todos = await abrirTodos(escolhidos);
    if (todos.length === 0) {
      setArquivo(null);
      setLeitura('tipo');
      return;
    }
    if (todos.length === 1) {
      await escolher(todos[0] ?? null);
      return;
    }
    await escolher(null);
    await enviarEmMassa(todos);
  };

  /** O próximo do .zip (depois de salvar ou ao pular este). */
  const proximo = async () => {
    const [seguinte, ...resto] = fila;
    setFila(resto);
    if (!seguinte) {
      setDaFila({ atual: 0, total: 0 });
      return;
    }
    setDaFila((d) => ({ ...d, atual: d.atual + 1 }));
    await escolher(seguinte);
  };

  const escolher = async (f: File | null) => {
    const vez = ++leituraAtual.current;
    setArquivo(f);
    setErro(null);
    setCorrigir(false);
    setRepetido(null);
    setNaoERepetido(false);
    setCampos((c) => ({ ...VAZIOS, empresa: c.empresa, observacoes: c.observacoes }));
    if (!f) {
      setLeitura('nada');
      return;
    }
    if (!tipoDoArquivo(f)) {
      setArquivo(null);
      setLeitura('tipo');
      return;
    }
    setLeitura('lendo');
    try {
      const r = await lerUmBoleto(f, () => {
        if (vez === leituraAtual.current) setLeitura('lendo-ia');
      });
      if (vez !== leituraAtual.current || !r) return;
      setCampos((c) => ({ ...r.campos, empresa: r.campos.empresa || c.empresa, observacoes: c.observacoes }));
      setRepetido(await procurarRepetido(paraConferir(r.campos)));
      setCorrigir(r.incompleto);
      setLeitura(r.incompleto ? 'conferir' : r.comIa ? 'lido-ia' : 'lido');
    } catch {
      if (vez !== leituraAtual.current) return;
      setCorrigir(true);
      setLeitura('falhou');
    }
  };

  /**
   * Em massa (pedido do dono: "deixa mandar em massa"): lê e salva um por um; o que ficou completo, com empresa e
   * sem cara de repetido, entra sozinho. O resto vai para "Conferir", que abre um por vez no formulário.
   */
  const enviarEmMassa = async (arquivos: File[]) => {
    setLote(arquivos.map((arquivo) => ({ arquivo, estado: 'espera' })));
    setEmMassa(true);
    const mudarItem = (i: number, item: ItemDoLote) =>
      setLote((atual) => (atual ?? []).map((x, j) => (j === i ? item : x)));
    for (const [i, arquivo] of arquivos.entries()) {
      mudarItem(i, { arquivo, estado: 'lendo' });
      let r: BoletoLido | null;
      try {
        r = await lerUmBoleto(arquivo);
      } catch {
        r = null;
      }
      if (!r) {
        mudarItem(i, {
          arquivo,
          estado: tipoDoArquivo(arquivo) ? 'conferir' : 'erro',
          texto: 'Não deu para ler',
          campos: { ...VAZIOS, empresa: empresaGuardada() },
        });
        continue;
      }
      const rep = await procurarRepetido(paraConferir(r.campos));
      if (rep?.igual) {
        mudarItem(i, { arquivo, estado: 'repetido', texto: `Já enviado: ${rep.igual}` });
        continue;
      }
      const motivo = !r.campos.empresa
        ? 'Sem a empresa'
        : r.incompleto
          ? 'Faltou dado'
          : (rep?.parecidos.length ?? 0) > 0
            ? `Parece com ${rep?.parecidos.map((x) => x.codigo).join(', ')}`
            : camposComErro(r.campos)
              ? 'Linha ou valor não confere'
              : null;
      if (motivo) {
        mudarItem(i, { arquivo, estado: 'conferir', texto: motivo, campos: r.campos });
        continue;
      }
      mudarItem(i, { arquivo, estado: 'salvando' });
      const g = await gravarBoleto(arquivo, r.campos);
      mudarItem(
        i,
        g.ok
          ? { arquivo, estado: 'salvo', texto: `${g.dados.code} · ${r.campos.beneficiario}` }
          : { arquivo, estado: 'conferir', texto: g.mensagem, campos: r.campos },
      );
    }
    setEmMassa(false);
    aoTerminarLote();
  };

  /** Os que ficaram para conferir entram na fila do formulário, um por vez. */
  /** "Mandar mesmo com pendência" (pedido do dono): salva os que ficaram, como estão; vão para "Com pendência". */
  const salvarTodosComPendencia = async () => {
    const itens = lote ?? [];
    setEmMassa(true);
    const mudarItem = (i: number, item: ItemDoLote) =>
      setLote((atual) => (atual ?? []).map((x, j) => (j === i ? item : x)));
    for (const [i, item] of itens.entries()) {
      if (item.estado !== 'conferir') continue;
      const c = semErros({ ...(item.campos ?? VAZIOS), empresa: item.campos?.empresa || empresaGuardada() });
      if (!c.empresa) {
        mudarItem(i, { ...item, texto: 'Sem a empresa: confira este um' });
        continue;
      }
      mudarItem(i, { ...item, estado: 'salvando' });
      const g = await gravarBoleto(item.arquivo, c);
      mudarItem(
        i,
        g.ok
          ? { arquivo: item.arquivo, estado: 'salvo', texto: `${g.dados.code} · com pendência` }
          : { ...item, texto: g.mensagem },
      );
    }
    setEmMassa(false);
    aoTerminarLote();
  };

  const conferirOsQueFicaram = async () => {
    const ficaram = (lote ?? []).filter((x) => x.estado === 'conferir').map((x) => x.arquivo);
    setLote(null);
    setFila(ficaram.slice(1));
    setDaFila({ atual: 1, total: ficaram.length });
    await escolher(ficaram[0] ?? null);
  };

  const soltar = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setArrastando(false);
    void receber(Array.from(e.dataTransfer.files));
  };

  const lendo = leitura === 'lendo' || leitura === 'lendo-ia';
  const centavos = centavosDigitados(campos.valor);
  const faltaArquivo = tentou && !arquivo;
  const faltaEmpresa = tentou && !campos.empresa;
  const precisaConferir = (repetido?.parecidos.length ?? 0) > 0 && !naoERepetido;
  // Travado por linha que não fecha, valor que não se entende ou cara de repetido: dá para mandar mesmo assim.
  const travado = !lendo && arquivo !== null && (camposComErro(campos) || precisaConferir);
  const vaiComPendencia = !lendo && arquivo !== null && !travado && falta(campos);

  const salvar = async (e: FormEvent | null, comPendencia = false) => {
    e?.preventDefault();
    setTentou(true);
    const comErro = !comPendencia && camposComErro(campos);
    if (comErro) setCorrigir(true);
    if (!arquivo || !campos.empresa || comErro || lendo) return;
    const aGravar = comPendencia ? semErros(campos) : campos;
    setSalvando(true);
    setErro(null);
    // Confere de novo com o que está na tela agora (a pessoa pode ter mudado valor, data ou linha).
    const agora = await procurarRepetido(paraConferir(aGravar));
    setRepetido(agora);
    if (agora?.igual) {
      setSalvando(false);
      return;
    }
    if ((agora?.parecidos.length ?? 0) > 0 && !naoERepetido && !comPendencia) {
      setSalvando(false);
      return;
    }
    const r = await gravarBoleto(arquivo, aGravar);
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
    setRepetido(null);
    setNaoERepetido(false);
    if (campoDoArquivo.current) campoDoArquivo.current.value = '';
    aoSalvar(r.dados.code);
    if (fila.length > 0) void proximo();
    else setDaFila({ atual: 0, total: 0 });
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
          Um boleto, vários de uma vez ou um .zip. O sistema lê sozinho e cada um entra como pendente para o
          Wesley pagar; o que ficar em dúvida aparece para você conferir.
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
          <strong>{arquivo ? arquivo.name : 'Toque para escolher os boletos'}</strong>
          <span>
            {arquivo
              ? 'Toque de novo para trocar.'
              : 'PDF, foto da galeria, print ou .zip. Pode escolher vários. No computador, pode arrastar para cá.'}
          </span>
        </label>
        <input
          ref={campoDoArquivo}
          id={`${id}-arquivo`}
          className="yn-sr-only"
          type="file"
          multiple
          disabled={emMassa}
          accept={ARQUIVOS_ACEITOS}
          aria-invalid={faltaArquivo || undefined}
          aria-describedby={faltaArquivo ? `${id}-arquivo-erro` : undefined}
          onChange={(e) => void receber(Array.from(e.target.files ?? []))}
        />
        <label className="yn-btn yn-btn--secondary mkt-tirar-foto" htmlFor={`${id}-camera`}>
          <Camera strokeWidth={1.75} aria-hidden="true" />
          {fotos.length > 0 ? 'Tirar outra foto' : 'Tirar foto do boleto'}
        </label>
        <input
          id={`${id}-camera`}
          className="yn-sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          disabled={emMassa}
          onChange={(e) => {
            const novas = Array.from(e.target.files ?? []);
            e.target.value = '';
            setFotos((atuais) => [...atuais, ...novas]);
          }}
        />
        {fotos.length > 0 ? (
          <div className="mkt-fotos" role="status">
            <span className="text-sm">
              {fotos.length === 1 ? '1 foto tirada.' : `${fotos.length} fotos tiradas.`} Tire as outras e
              depois mande ler.
            </span>
            <span className="mkt-actions">
              <button
                className="yn-btn yn-btn--ghost yn-btn--sm"
                type="button"
                onClick={() => setFotos((atuais) => atuais.slice(0, -1))}
              >
                Apagar a última
              </button>
              <button
                className="yn-btn yn-btn--secondary yn-btn--sm"
                type="button"
                disabled={emMassa}
                onClick={() => {
                  const todas = fotos;
                  setFotos([]);
                  void receber(todas);
                }}
              >
                {fotos.length === 1 ? 'Ler a foto' : `Ler e enviar as ${fotos.length}`}
              </button>
            </span>
          </div>
        ) : null}
        {faltaArquivo ? (
          <span className="yn-error" id={`${id}-arquivo-erro`}>
            Escolha o PDF, a foto ou o print do boleto.
          </span>
        ) : null}
      </div>

      {lote !== null ? (
        <div className="mkt-stack" aria-live="polite">
          <p className="yn-muted text-sm">
            {emMassa
              ? `Lendo e salvando ${lote.filter((x) => !['espera', 'lendo', 'salvando'].includes(x.estado)).length + 1} de ${lote.length}...`
              : `${plural(lote.filter((x) => x.estado === 'salvo').length, 'salvo', 'salvos')}, ${plural(lote.filter((x) => x.estado === 'conferir').length, 'para conferir', 'para conferir')}, ${plural(lote.filter((x) => x.estado === 'repetido').length, 'repetido', 'repetidos')}.`}
          </p>
          <div>
            {lote.map((item, i) => {
              const r = ROTULO_DO_ITEM[item.estado];
              return (
                <div
                  key={`${item.arquivo.name}-${i}`}
                  className="yn-file"
                  data-state={item.estado === 'erro' ? 'error' : undefined}
                >
                  {item.estado === 'lendo' || item.estado === 'salvando' ? (
                    <span className="yn-spinner" aria-hidden="true" />
                  ) : (
                    <FileText strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <div>
                    <p className="yn-file__name">{item.arquivo.name}</p>
                    {item.texto ? <p className="yn-file__meta">{item.texto}</p> : null}
                  </div>
                  {r.tom ? (
                    <span className="yn-badge" data-tone={r.tom}>
                      {r.texto}
                    </span>
                  ) : (
                    <span className="yn-file__meta">{r.texto}</span>
                  )}
                </div>
              );
            })}
          </div>
          {!emMassa ? (
            <div className="mkt-actions mkt-actions--fim">
              <button className="yn-btn yn-btn--secondary" type="button" onClick={() => setLote(null)}>
                Enviar outros
              </button>
              {lote.some((x) => x.estado === 'conferir') ? (
                <button
                  className="yn-btn yn-btn--secondary"
                  type="button"
                  onClick={() => void salvarTodosComPendencia()}
                >
                  Salvar todos com pendência
                </button>
              ) : null}
              {lote.some((x) => x.estado === 'conferir') ? (
                <button
                  className="yn-btn yn-btn--primary"
                  type="button"
                  onClick={() => void conferirOsQueFicaram()}
                >
                  Conferir os que ficaram
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {aviso ? (
            <div className="yn-alert" data-tone={aviso.tom} role="status">
              {lendo ? <span className="yn-spinner" aria-hidden="true" /> : null}
              <div>{aviso.texto}</div>
            </div>
          ) : null}

          {daFila.total > 1 ? (
            <div className="mkt-actions">
              <span className="yn-muted text-sm">
                Arquivo {daFila.atual} de {daFila.total} para conferir
              </span>
              {fila.length > 0 ? (
                <button
                  className="yn-btn yn-btn--ghost yn-btn--sm"
                  type="button"
                  disabled={salvando || lendo}
                  onClick={() => void proximo()}
                >
                  <SkipForward strokeWidth={1.75} aria-hidden="true" />
                  Pular este
                </button>
              ) : null}
            </div>
          ) : null}

          {repetido?.igual ? (
            <div className="yn-alert" data-tone="danger" role="alert">
              <CircleAlert strokeWidth={1.75} aria-hidden="true" />
              <div>
                <strong className="yn-alert__title">Este boleto já foi enviado: {repetido.igual}.</strong>
                Tem a mesma linha digitável. Ele não entra de novo
                {fila.length > 0 ? '; toque em "Pular este" para seguir o .zip.' : '.'}
              </div>
            </div>
          ) : repetido && repetido.parecidos.length > 0 ? (
            <div className="yn-alert" data-tone="warning" role="status">
              <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
              <div className="mkt-stack">
                <div>
                  <strong className="yn-alert__title">Parece repetido. Confira antes de salvar.</strong>
                  Mesmo beneficiário, valor e vencimento de{' '}
                  {repetido.parecidos
                    .map(
                      (x) =>
                        `${x.codigo} (${x.beneficiario ?? 'sem beneficiário'}, ${x.valor !== null ? dinheiro(x.valor) : 'sem valor'}, vence ${x.vencimento ? data(x.vencimento) : '—'}${x.pago ? ', já pago' : ''})`,
                    )
                    .join('; ')}
                  .
                </div>
                <label className="yn-check">
                  <input
                    type="checkbox"
                    checked={naoERepetido}
                    onChange={(e) => setNaoERepetido(e.target.checked)}
                  />
                  Conferi: não é o mesmo boleto
                </label>
              </div>
            </div>
          ) : null}

          <div className={arquivo && leitura !== 'tipo' ? 'mkt-conferir' : undefined}>
            {arquivo && leitura !== 'tipo' ? <VerArquivo arquivo={arquivo} /> : null}
            <div className="mkt-stack">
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
                    {empresasPermitidas().map((e) => (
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
                <summary>Ver e mudar os dados</summary>
                <CamposDoBoleto id={id} campos={campos} setCampos={setCampos} tentou={tentou} />
              </details>
            </div>
          </div>

          {erro ? (
            <div className="yn-alert" data-tone="danger" role="alert">
              <div>{erro}</div>
            </div>
          ) : null}

          {travado || vaiComPendencia ? (
            <p className="yn-hint">
              {travado
                ? 'Não conseguiu acertar agora? Mande mesmo assim: o boleto vai para a aba "Com pendência" e alguém completa depois.'
                : 'Falta dado: o boleto vai para a aba "Com pendência" para completar depois.'}
            </p>
          ) : null}
          <div className="mkt-actions mkt-actions--fim">
            {travado ? (
              <button
                className="yn-btn yn-btn--secondary"
                type="button"
                disabled={salvando || Boolean(repetido?.igual)}
                onClick={() => void salvar(null, true)}
              >
                Salvar mesmo com pendência
              </button>
            ) : null}
            <button
              className="yn-btn yn-btn--primary"
              type="submit"
              disabled={salvando || lendo || Boolean(repetido?.igual) || precisaConferir}
              aria-busy={salvando}
            >
              {salvando ? 'Salvando' : vaiComPendencia ? 'Salvar com pendência' : 'Salvar boleto'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
