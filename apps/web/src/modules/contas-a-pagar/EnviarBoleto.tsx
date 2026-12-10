/**
 * Aba "Enviar boleto" (a tela da Paola, do escritório, decisões 0056 e 0057): uma área grande para escolher o PDF, a
 * foto ou o print. No celular, tocar nela abre a câmera, a galeria ou os arquivos. O sistema lê tudo sozinho:
 * do PDF, o texto; da foto, o OCR grátis no navegador; e, se ainda faltar valor, vencimento ou linha, a IA no
 * servidor, como reserva. Categoria vem do que o dono já deu a esse beneficiário, do segmento, da IA ou do nome;
 * empresa vem do CNPJ do pagador. À vista ficam só Empresa e Observações; o resto se corrige em "Corrigir dados".
 * O que não achou fica em branco ("A cadastrar"), nunca inventado.
 */

import { Camera, CircleAlert, FileText, SkipForward, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  somaDasNotas,
  EMPRESAS_DE_CONTAS,
  juntarBoletoDaIa,
  lerBoletoDoTexto,
  nomeValido,
  pareceComprovante,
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
  descontoDigitado,
  nomeConhecido,
  preencherBoleto,
  tipoDoArquivo,
  valorNoCampo,
} from '../../data/queries/contas';
import { data, dinheiro, plural } from '../../lib/format';
import { lerComIa } from '../../lib/ia';
import { pixDoQr, textoDoArquivo } from '../../lib/leitura';
import { imagemDaPrimeiraPagina, paginasDoPdf } from '../../lib/pdf';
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
import {
  definirRodando,
  mudarItemDoLote,
  mudarLote,
  rodarLote,
  terminados,
  useLote,
  type ItemDoLote,
} from './lote';
import { CamposDoBoleto, VAZIOS, camposComErro, semErros, type Campos } from './CamposDoBoleto';
import { VerArquivo } from './VerArquivo';
import { useColarArquivos } from '../../lib/colar';
import { BotaoColar } from './BotaoColar';
import { gravarComprovante } from './EnviarComprovante';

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
  /** O arquivo é um comprovante de pagamento, não uma conta (decisão 0065): vai para os comprovantes. */
  comprovante: boolean;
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
  // Foto: a IA lê a imagem direto, sem o OCR do celular, que é o passo lento (pedido do dono em 09/12: "demora
  // muito quando seleciona as fotos"). Sem IA (fora do ar ou no teto do dia), cai no OCR de sempre.
  let iaDaFoto: BoletoDaIa | null = null;
  if (tipo.foto) {
    aoChamarIa();
    iaDaFoto = await lerComIa('boleto', { imagem: f });
  }
  const { texto, porImagem } = iaDaFoto ? { texto: '', porImagem: true } : await textoDoArquivo(f);
  // Comprovante enviado como boleto (decisão 0065): não lê como conta, vai para os comprovantes.
  if (iaDaFoto?.tipo_documento === 'comprovante' || pareceComprovante(texto))
    return { campos: { ...VAZIOS }, comIa: iaDaFoto !== null, incompleto: true, comprovante: true };
  const conhecidos = await nomesConhecidos();
  // O nome que já existe vence o lido: o mesmo CNPJ, ou o nome cortado ou quase igual.
  const comNomeConhecido = (b: BoletoDoPdf): BoletoDoPdf => {
    const c = nomeConhecido(b.beneficiario, b.cnpjDoBeneficiario, conhecidos);
    return c ? { ...b, beneficiario: c.nome, cnpjDoBeneficiario: b.cnpjDoBeneficiario ?? c.documento } : b;
  };
  const doTexto = lerBoletoDoTexto(texto);
  // Área de Pix: o QR da foto (quando o navegador lê QR sozinho) dá o copia e cola.
  if (!doTexto.linha && !doTexto.codigoPix && tipo.foto) doTexto.codigoPix = await pixDoQr(f);
  const nomeBateu = nomeConhecido(doTexto.beneficiario, doTexto.cnpjDoBeneficiario, conhecidos) !== null;
  let lido = comNomeConhecido(doTexto);
  let ia: BoletoDaIa | null = iaDaFoto;
  if (iaDaFoto) lido = comNomeConhecido(juntarBoletoDaIa(doTexto, iaDaFoto));
  // A IA entra quando a leitura grátis não achou o essencial, ou quando o nome lido não bate com nenhum já usado
  // (pedido do dono em 09/12: "tem MUITO nome lendo errado"); depois, para a categoria que nada mais sabe.
  // Várias notas num PDF só (decisão 0084, nota de facção com uma nota por página): sem linha digitável e com mais de
  // uma página, a IA lê o PDF inteiro e soma as notas.
  const variasPaginas = !tipo.foto && !lido.linha && (await paginasDoPdf(f).catch(() => 1)) > 1;
  const faltaEssencial =
    variasPaginas ||
    !lido.linha ||
    lido.valorCentavos === null ||
    lido.vencimento === null ||
    !lido.beneficiario ||
    !nomeBateu;
  if (faltaEssencial && !iaDaFoto) {
    aoChamarIa();
    const pdfInteiro = variasPaginas && f.size <= 2_500_000;
    const imagem = pdfInteiro ? null : porImagem ? (tipo.foto ? f : await imagemDaPrimeiraPagina(f)) : null;
    ia = await lerComIa('boleto', {
      imagem,
      pdf: pdfInteiro ? f : null,
      texto: porImagem || pdfInteiro ? null : texto,
    });
    if (ia?.tipo_documento === 'comprovante')
      return { campos: { ...VAZIOS }, comIa: true, incompleto: true, comprovante: true };
    if (ia) {
      const junto = juntarBoletoDaIa(lido, ia);
      // Nome que não bateu com nenhum já usado: vale o da IA, que lê o documento inteiro.
      const nomeDaIa = nomeValido(ia.beneficiario);
      lido = comNomeConhecido(!nomeBateu && nomeDaIa ? { ...junto, beneficiario: nomeDaIa } : junto);
    }
  }
  const notas = somaDasNotas(ia?.valores_das_notas);
  if (notas) lido = { ...lido, valorCentavos: notas.total };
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
    codigoPix: preenchido.linha ? '' : (lido.codigoPix ?? ''),
    desconto: lido.descontoCentavos ? valorNoCampo(lido.descontoCentavos) : '',
    observacoes: notas?.nota ?? '',
  };
  // Soma de várias notas sempre passa pela conferência de quem envia.
  return {
    campos,
    comIa: ia !== null,
    incompleto: falta(campos) || lido.linhaInvalida || notas !== null,
    comprovante: false,
  };
}

/** Sobe o arquivo e grava o boleto. */
export async function gravarBoleto(
  arquivo: File,
  campos: Campos,
  mesmoRepetido = false,
): Promise<Gravacao<{ code: string }>> {
  const subida = await subirArquivo('boletos', arquivo);
  if (!subida.ok) return subida;
  const gravado = await chamar<{ id: string; code: string }>('ap_create_bill', {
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
      // "Lançar mesmo assim" (decisão 0070): o banco aceita o mesmo código de barras e anota na observação.
      ...(mesmoRepetido ? { allow_duplicate: true } : {}),
    },
  });
  if (gravado.ok) {
    void nomesConhecidos(true);
    // Área de Pix: a forma escolhida à mão e o código Pix vão depois de criar (a regra da linha já vale sozinha).
    const forma: Record<string, string> = {};
    if (campos.forma && campos.forma !== (campos.linha.replace(/\D/g, '') ? 'boleto' : 'pix'))
      forma.method = campos.forma;
    if (campos.codigoPix.trim()) forma.pix_code = campos.codigoPix.trim();
    if (Object.keys(forma).length) await chamar('ap_set_payment', { p_id: gravado.dados.id, p: forma });
    // Desconto impresso no boleto (decisão 0073).
    const desconto = campos.desconto.trim()
      ? descontoDigitado(campos.desconto, centavosDigitados(campos.valor))
      : null;
    if (desconto)
      await chamar('ap_set_discount', {
        p_id: gravado.dados.id,
        p: { discount_cents: desconto, discount_note: 'Desconto impresso no boleto' },
      });
  }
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

/** Um arquivo do lote: lê e, se ficou completo, com empresa e sem cara de repetido, salva; senão, "Conferir". */
async function lerESalvarDoLote(i: number, arquivo: File): Promise<void> {
  mudarItemDoLote(i, { arquivo, estado: 'lendo' });
  let r: BoletoLido | null;
  try {
    r = await lerUmBoleto(arquivo);
  } catch {
    r = null;
  }
  if (!r) {
    mudarItemDoLote(i, {
      arquivo,
      estado: tipoDoArquivo(arquivo) ? 'conferir' : 'erro',
      texto: 'Não deu para ler',
      campos: { ...VAZIOS, empresa: empresaGuardada() },
    });
    return;
  }
  if (r.comprovante) {
    mudarItemDoLote(i, { arquivo, estado: 'salvando' });
    const c = await gravarComprovante(arquivo);
    mudarItemDoLote(
      i,
      c.ok
        ? { arquivo, estado: 'salvo', texto: `Era comprovante: ${c.dados.texto}` }
        : { arquivo, estado: 'erro', texto: `Era comprovante e não entrou: ${c.mensagem}` },
    );
    return;
  }
  const rep = await procurarRepetido(paraConferir(r.campos));
  if (rep?.igual) {
    // Vai para conferir (decisão 0070): lá dá para "Lançar mesmo assim" ou "Descartar".
    mudarItemDoLote(i, { arquivo, estado: 'conferir', texto: `Já enviado: ${rep.igual}`, campos: r.campos });
    return;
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
    mudarItemDoLote(i, { arquivo, estado: 'conferir', texto: motivo, campos: r.campos });
    return;
  }
  mudarItemDoLote(i, { arquivo, estado: 'salvando' });
  const g = await gravarBoleto(arquivo, r.campos);
  mudarItemDoLote(
    i,
    g.ok
      ? { arquivo, estado: 'salvo', texto: `${g.dados.code} · ${r.campos.beneficiario}` }
      : { arquivo, estado: 'conferir', texto: g.mensagem, campos: r.campos },
  );
}

export function EnviarBoleto({
  aoSalvar,
  aoTerminarLote = () => undefined,
  aoSalvarComprovante = () => undefined,
}: {
  aoSalvar: (codigo: string) => void;
  aoTerminarLote?: () => void;
  /** O arquivo era comprovante e foi para os comprovantes (decisão 0065): o que dizer. */
  aoSalvarComprovante?: (texto: string) => void;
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
  // "Lançar mesmo assim" o boleto que já existe (decisão 0070).
  const [mesmoRepetido, setMesmoRepetido] = useState(false);
  const [naoERepetido, setNaoERepetido] = useState(false);
  // Em massa: cada arquivo e o que aconteceu com ele, numa fila fora da tela (segue lendo ao trocar de aba).
  const { lote, rodando: emMassa } = useLote();
  const setLote = (l: ItemDoLote[] | null) => mudarLote(() => l);
  // Várias fotos seguidas (pedido do dono): cada foto entra aqui sem esperar a leitura; "Ler e enviar" manda todas.
  const [fotos, setFotos] = useState<File[]>([]);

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
  // Ctrl+V de print, foto ou PDF copiado (pedido do dono em 10/12/2026): igual a escolher o arquivo.
  useColarArquivos((arquivos) => void receber(arquivos), !salvando);

  const receber = async (escolhidos: File[]) => {
    // Com o lote rodando, o que ela escolher entra no fim da fila (não espera, não apaga o andamento).
    if (emMassa) {
      void enviarEmMassa(await abrirTodos(escolhidos));
      return;
    }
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

  /**
   * "Descartar" (pedido do dono: "quando eu leio o boleto ele não entende, não tenho opção de excluir, só lançar
   * mesmo com erro"): nada é gravado; o arquivo sai da tela e, se houver fila, vem o próximo.
   */
  const descartar = async () => {
    if (fila.length > 0) await proximo();
    else {
      setDaFila({ atual: 0, total: 0 });
      await escolher(null);
    }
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
    setMesmoRepetido(false);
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
      if (r.comprovante) {
        // Comprovante enviado como boleto (decisão 0065): vai direto para os comprovantes.
        const c = await gravarComprovante(f);
        if (vez !== leituraAtual.current) return;
        if (!c.ok) {
          setErro(`Este arquivo é um comprovante e não entrou: ${c.mensagem}`);
          setLeitura('falhou');
          return;
        }
        setArquivo(null);
        setLeitura('nada');
        if (campoDoArquivo.current) campoDoArquivo.current.value = '';
        aoSalvarComprovante(`Era comprovante, foi para os comprovantes: ${c.dados.texto}`);
        if (fila.length > 0) void proximo();
        return;
      }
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
  const enviarEmMassa = (arquivos: File[]) =>
    rodarLote(arquivos, (i, arquivo) => lerESalvarDoLote(i, arquivo), aoTerminarLote);

  /** Os que ficaram para conferir entram na fila do formulário, um por vez. */
  /** "Mandar mesmo com pendência" (pedido do dono): salva os que ficaram, como estão; vão para "Com pendência". */
  const salvarTodosComPendencia = async () => {
    const itens = lote ?? [];
    definirRodando(true);
    const mudarItem = mudarItemDoLote;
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
    definirRodando(false);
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
  const precisaConferir = (repetido?.parecidos.length ?? 0) > 0 && !naoERepetido && !mesmoRepetido;
  const bloqueadoPorRepetido = Boolean(repetido?.igual) && !mesmoRepetido;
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
    if (agora?.igual && !mesmoRepetido) {
      setSalvando(false);
      return;
    }
    if ((agora?.parecidos.length ?? 0) > 0 && !naoERepetido && !mesmoRepetido && !comPendencia) {
      setSalvando(false);
      return;
    }
    const r = await gravarBoleto(arquivo, aGravar, mesmoRepetido && Boolean(agora?.igual));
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
    setMesmoRepetido(false);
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
        <h2 id={`${id}-titulo`}>Enviar documentos a pagar</h2>
        <p className="yn-muted text-sm">
          Boleto, nota ou fatura: um, vários de uma vez ou um .zip. O sistema lê sozinho e cada um entra como pendente para o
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
              : 'PDF, foto da galeria, print ou .zip. Pode escolher vários. No computador, pode arrastar para cá ou colar com Ctrl+V.'}
          </span>
        </label>
        <input
          ref={campoDoArquivo}
          id={`${id}-arquivo`}
          className="yn-sr-only"
          type="file"
          multiple
          accept={ARQUIVOS_ACEITOS}
          aria-invalid={faltaArquivo || undefined}
          aria-describedby={faltaArquivo ? `${id}-arquivo-erro` : undefined}
          onChange={(e) => void receber(Array.from(e.target.files ?? []))}
        />
        <label className="yn-btn yn-btn--secondary mkt-tirar-foto" htmlFor={`${id}-camera`}>
          <Camera strokeWidth={1.75} aria-hidden="true" />
          {fotos.length > 0 ? 'Tirar outra foto' : 'Tirar foto do boleto'}
        </label>
        <BotaoColar aoColar={(arquivos) => void receber(arquivos)} desligado={salvando} />
        <input
          id={`${id}-camera`}
          className="yn-sr-only"
          type="file"
          accept="image/*"
          capture="environment"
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
              ? `Lendo e salvando ${Math.min(terminados(lote) + 1, lote.length)} de ${lote.length}. Pode trocar de aba ou escolher mais arquivos: continua sozinho.`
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
              <div className="mkt-stack">
                <div>
                  <strong className="yn-alert__title">Este boleto já foi enviado: {repetido.igual}.</strong>
                  Tem a mesma linha digitável. Descarte este ou, se for mesmo outra conta, lance mesmo assim:
                  ele entra com o aviso e fica em "Com pendência".
                </div>
                <label className="yn-check">
                  <input
                    type="checkbox"
                    checked={mesmoRepetido}
                    onChange={(e) => setMesmoRepetido(e.target.checked)}
                  />
                  Lançar mesmo assim
                </label>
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
                <CamposDoBoleto id={id} campos={campos} setCampos={setCampos} tentou={tentou} comDesconto />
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
            <button
              className="yn-btn yn-btn--ghost"
              type="button"
              disabled={salvando}
              onClick={() => void descartar()}
            >
              <Trash2 strokeWidth={1.75} aria-hidden="true" />
              Descartar
            </button>
            {travado ? (
              <button
                className="yn-btn yn-btn--secondary"
                type="button"
                disabled={salvando || bloqueadoPorRepetido}
                onClick={() => void salvar(null, true)}
              >
                Salvar mesmo com pendência
              </button>
            ) : null}
            <button
              className="yn-btn yn-btn--primary"
              type="submit"
              disabled={salvando || lendo || bloqueadoPorRepetido || precisaConferir}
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
