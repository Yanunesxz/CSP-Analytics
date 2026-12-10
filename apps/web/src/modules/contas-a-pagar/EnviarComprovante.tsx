/**
 * Comprovantes (decisões 0056 e 0057). Dois caminhos:
 *  - "Enviar comprovantes" (lote): o Wesley escolhe vários de uma vez (PDF, foto ou print do papel). O sistema lê
 *    cada um (texto do PDF, OCR grátis e, se faltar valor ou data, a IA no servidor) e o banco liga ao boleto certo
 *    sozinho só quando não há dúvida; senão fica "A conferir", onde o dono completa ou escolhe o boleto.
 *  - "Anexar comprovante" (no boleto pendente): a pessoa já escolheu o boleto; o sistema lê o arquivo, ela confere e
 *    o vínculo nasce "Conferido".
 * Pago só com comprovante: não existe mais "pago sem comprovante".
 */

import { Camera, CircleAlert, CircleCheck, FileText, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import {
  juntarComprovanteDaIa,
  lerComprovanteDoTexto,
  rotulo,
  type ComprovanteDoPdf,
  type SituacaoDoVinculo,
} from '@csp-mkt/shared';
import {
  ARQUIVO_ACEITO,
  ARQUIVOS_ACEITOS,
  centavosDigitados,
  tipoDoArquivo,
  valorNoCampo,
  type Boleto,
  type Comprovante,
} from '../../data/queries/contas';
import { data, dinheiro } from '../../lib/format';
import { lerComIa } from '../../lib/ia';
import { textoDoArquivo } from '../../lib/leitura';
import { abrirZip, eZip } from '../../lib/zip';
import { imagemDaPrimeiraPagina } from '../../lib/pdf';
import { Janela } from '../trafego-ia/Janela';
import { useColarArquivos } from '../../lib/colar';
import { BotaoColar } from './BotaoColar';
import { chamar, subirArquivo, type Gravacao } from './acoes';

export interface Resultado {
  codigo: string;
  vinculo: SituacaoDoVinculo;
  boleto: string | null;
  /** Comprovante de agendamento: liga ao boleto sem dar baixa. */
  agendado?: boolean;
}

/** O que dizer depois de salvar: ligado a qual boleto, ou o que falta. */
/** SHA-256 do arquivo, em hexa: o banco recusa o mesmo comprovante enviado de novo. Sem crypto, segue sem hash. */
export async function hashDoArquivo(arquivo: Blob): Promise<string | null> {
  try {
    const bytes = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

export function textoDoResultado(r: Resultado): string {
  if (r.boleto && r.agendado)
    return `${r.codigo} ligado ao ${r.boleto}. O boleto ficou com pagamento agendado.`;
  if (r.boleto) return `${r.codigo} ligado ao ${r.boleto}. O boleto ficou pago.`;
  if (r.vinculo === 'to_review') return `${r.codigo} ficou em "A conferir": o dono escolhe o boleto.`;
  return `${r.codigo} ${rotulo('apLinkStatus', r.vinculo).toLowerCase()}: nenhum documento em aberto bate com ele.`;
}

/**
 * Lê o comprovante de qualquer jeito que vier (PDF, print, foto, de qualquer banco); a IA lê todos, inteiros (0081). Se a leitura no navegador falhar (PDF que não abre, OCR que não roda), a IA recebe o próprio arquivo: o PDF
 * inteiro ou a foto (pedido do dono em 09/12: "mandou um monte de PDF e não leu nenhum").
 */
export async function lerComprovante(arquivo: File): Promise<{ lido: ComprovanteDoPdf; comIa: boolean }> {
  const tipo = tipoDoArquivo(arquivo);
  let texto = '';
  let porImagem = Boolean(tipo?.foto);
  try {
    ({ texto, porImagem } = await textoDoArquivo(arquivo));
  } catch {
    // Segue sem o texto: a IA lê o arquivo.
  }
  let lido = lerComprovanteDoTexto(texto);
  // Todo comprovante passa pela IA, inteiro (decisão 0081, pedido do dono: "analisar inteiro e com Opus todos").
  // Sem IA (demonstração, teto do dia, fora do ar), fica o que o texto achou.
  // PDF pequeno vai inteiro; grande demais para o pedido, vai a imagem da primeira página.
  const pdfInteiro = Boolean(tipo && !tipo.foto) && arquivo.size <= 2_500_000;
  const imagem = tipo?.foto
    ? arquivo
    : pdfInteiro
      ? null
      : await imagemDaPrimeiraPagina(arquivo).catch(() => null);
  const ia = await lerComIa('comprovante', {
    imagem,
    pdf: pdfInteiro ? arquivo : null,
    texto: porImagem ? null : texto,
  });
  if (ia) lido = juntarComprovanteDaIa(lido, ia, new Date(), true);
  return { lido, comIa: ia !== null };
}

/**
 * "Reler os comprovantes" (decisão 0071, pedido do dono: "e depois vou clicar pra sincronizar"): o que a leitura nova
 * achou e o comprovante ainda não tem, para api.ap_update_receipt. Só preenche o que está em branco; `null` quando não
 * achou nada novo.
 */
export function ajusteDoComprovante(
  c: Pick<Comprovante, 'valor' | 'pagoEm' | 'recebedor' | 'agendado'>,
  lido: ComprovanteDoPdf,
  /**
   * "Reler todos com a IA" (decisão 0082, pedido do dono: "fazer todos de novo e arrumar direito"): o que a IA leu do
   * comprovante inteiro corrige o que estava gravado, não só o que faltava. Só para comprovante ainda sem boleto.
   */
  corrigir = false,
): Record<string, string | number | boolean> | null {
  const p: Record<string, string | number | boolean> = {};
  const troca = <T,>(atual: T | null, novo: T | null) =>
    novo !== null && novo !== '' && (atual === null || atual === '' || (corrigir && atual !== novo));
  if (troca(c.valor, lido.valorCentavos)) p.amount_cents = lido.valorCentavos as number;
  if (troca(c.pagoEm, lido.pagoEm)) p.paid_on = lido.pagoEm as string;
  if (troca(c.recebedor, lido.recebedor)) p.payee = lido.recebedor as string;
  if (lido.linha) p.digitable_line = lido.linha;
  if (!c.agendado && lido.agendado) p.is_scheduled = true;
  return Object.keys(p).length ? p : null;
}

export function dadosDoComprovante(lido: ComprovanteDoPdf) {
  return {
    amount_cents: lido.valorCentavos,
    paid_on: lido.pagoEm ?? '',
    payee: lido.recebedor ?? '',
    pix_id: lido.idPix ?? '',
    digitable_line: lido.linha ?? '',
    is_scheduled: lido.agendado,
  };
}

/**
 * Lê, sobe e grava um comprovante (o lote de comprovantes e o comprovante que chegou como boleto, decisão 0065). O
 * banco liga sozinho ao boleto quando não há dúvida. `texto` diz o que aconteceu, para a lista.
 */
export async function gravarComprovante(
  arquivo: File,
  aoSalvar: () => void = () => undefined,
  /** "Enviar mesmo assim" (decisão 0077): entra mesmo parecendo repetido, com a nota no comprovante. */
  mesmoAssim = false,
): Promise<Gravacao<{ codigo: string; ligado: boolean; texto: string }>> {
  let lido: ComprovanteDoPdf;
  try {
    lido = (await lerComprovante(arquivo)).lido;
  } catch {
    lido = lerComprovanteDoTexto('');
  }
  aoSalvar();
  const hash = await hashDoArquivo(arquivo);
  const subida = await subirArquivo('comprovantes', arquivo);
  if (!subida.ok) return subida;
  const r = await chamar<{
    code: string;
    link_status: SituacaoDoVinculo;
    bill_code: string | null;
    scheduled?: boolean;
  }>('ap_add_receipt', {
    p: {
      ...dadosDoComprovante(lido),
      file_path: subida.dados,
      file_name: arquivo.name,
      file_hash: hash,
      ...(mesmoAssim ? { allow_duplicate: true } : {}),
    },
  });
  if (!r.ok) return r;
  const resultado = {
    codigo: r.dados.code,
    vinculo: r.dados.link_status,
    boleto: r.dados.bill_code,
    agendado: r.dados.scheduled ?? lido.agendado,
  };
  const lidos = [
    lido.valorCentavos !== null ? dinheiro(lido.valorCentavos) : null,
    lido.pagoEm ? data(lido.pagoEm) : null,
  ].filter(Boolean);
  return {
    ok: true,
    dados: {
      codigo: r.dados.code,
      ligado: resultado.boleto !== null,
      texto: `${textoDoResultado(resultado)}${lidos.length ? ` (${lidos.join(', ')})` : ''}`,
    },
  };
}

type Item =
  | { estado: 'espera' | 'lendo' | 'salvando'; arquivo: File }
  | { estado: 'feito'; arquivo: File; texto: string; ligado: boolean }
  | { estado: 'erro'; arquivo: File; texto: string; repetido?: boolean };

function situacaoDoItem(item: Item): string {
  if (item.estado === 'feito' || item.estado === 'erro') return item.texto;
  if (item.estado === 'lendo') return 'Lendo...';
  if (item.estado === 'salvando') return 'Salvando...';
  return 'Pronto para enviar';
}

/** O lote: escolhe vários, envia todos e mostra o que aconteceu com cada um. */
export function EnviarComprovantes({
  aoFechar,
  aoTerminar,
  naPagina = false,
}: {
  aoFechar: () => void;
  aoTerminar: (salvos: number) => void;
  /** Aba própria "Enviar comprovantes" (pedido do dono): o mesmo envio num card, sem janela. */
  naPagina?: boolean;
}) {
  const id = useId();
  const [itens, setItens] = useState<Item[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [tentou, setTentou] = useState(false);

  const escolher = async (e: ChangeEvent<HTMLInputElement>) => {
    const escolhidos = Array.from(e.target.files ?? []);
    e.target.value = '';
    await receber(escolhidos);
  };
  // Ctrl+V de print, foto ou PDF copiado (pedido do dono em 10/12/2026).
  useColarArquivos((arquivos) => void receber(arquivos), !enviando);

  const receber = async (escolhidos: File[]) => {
    // O .zip vira os arquivos de dentro, um envio cada.
    const abertos: File[] = [];
    for (const f of escolhidos) {
      if (!eZip(f)) {
        abertos.push(f);
        continue;
      }
      try {
        abertos.push(...(await abrirZip(f)));
      } catch {
        abertos.push(f);
      }
    }
    const novos = abertos.map((arquivo): Item => {
      if (!tipoDoArquivo(arquivo))
        return { estado: 'erro', arquivo, texto: 'Tipo de arquivo que não entra. Envie PDF, foto ou print.' };
      return { estado: 'espera', arquivo };
    });
    setItens((atuais) => [...atuais.filter((i) => i.estado !== 'espera'), ...novos]);
  };

  const mudar = (indice: number, item: Item) =>
    setItens((atuais) => atuais.map((x, i) => (i === indice ? item : x)));

  const salvos = itens.filter((i) => i.estado === 'feito').length;
  const esperando = itens.filter((i) => i.estado === 'espera').length;

  const enviar = async () => {
    setTentou(true);
    if (esperando === 0) {
      if (salvos > 0) aoTerminar(salvos);
      return;
    }
    setEnviando(true);
    // Um por vez: o OCR é pesado no celular e o banco liga um de cada vez, sem dois disputarem o mesmo boleto.
    for (const [indice, item] of itens.entries()) {
      if (item.estado !== 'espera') continue;
      await enviarUm(indice, item.arquivo, false);
    }
    setEnviando(false);
  };

  const enviarUm = async (indice: number, arquivo: File, mesmoAssim: boolean) => {
    mudar(indice, { estado: 'lendo', arquivo });
    const g = await gravarComprovante(
      arquivo,
      () => mudar(indice, { estado: 'salvando', arquivo }),
      mesmoAssim,
    );
    mudar(
      indice,
      g.ok
        ? { estado: 'feito', arquivo, ligado: g.dados.ligado, texto: g.dados.texto }
        : { estado: 'erro', arquivo, texto: g.mensagem, repetido: Boolean(g.repetido) },
    );
  };

  /** "Enviar mesmo assim" no repetido ou na dúvida (pedido do dono em 10/12/2026). */
  const mandarMesmoAssim = async (indice: number, arquivo: File) => {
    setEnviando(true);
    await enviarUm(indice, arquivo, true);
    setEnviando(false);
  };

  const fechar = () => {
    if (salvos > 0) aoTerminar(salvos);
    else aoFechar();
  };

  const terminou = itens.length > 0 && esperando === 0 && !enviando;
  const ligados = itens.filter((i) => i.estado === 'feito' && i.ligado).length;

  const conteudo = (
    <>
      <div className="yn-field">
        <label className="yn-dropzone mkt-dropzone-grande" htmlFor={`${id}-arquivos`}>
          <Upload className="yn-icon-24" strokeWidth={1.75} aria-hidden="true" />
          <strong>Toque para escolher os comprovantes</strong>
          <span>
            Pode escolher vários de uma vez: PDF, foto do papel, print ou um .zip com todos. No computador,
            também dá para colar com Ctrl+V. O sistema acha o boleto de cada um.
          </span>
        </label>
        <input
          id={`${id}-arquivos`}
          className="yn-sr-only"
          type="file"
          multiple
          accept={ARQUIVOS_ACEITOS}
          data-foco-inicial
          disabled={enviando}
          onChange={(e) => void escolher(e)}
          aria-describedby={tentou && itens.length === 0 ? `${id}-erro` : undefined}
        />
        <label className="yn-btn yn-btn--secondary mkt-tirar-foto" htmlFor={`${id}-camera`}>
          <Camera strokeWidth={1.75} aria-hidden="true" />
          Tirar foto do comprovante
        </label>
        <BotaoColar aoColar={(arquivos) => void receber(arquivos)} desligado={enviando} />
        <input
          id={`${id}-camera`}
          className="yn-sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          disabled={enviando}
          onChange={(e) => void escolher(e)}
        />
        {tentou && itens.length === 0 ? (
          <span className="yn-error" id={`${id}-erro`}>
            Escolha pelo menos um comprovante.
          </span>
        ) : null}
      </div>

      {terminou && salvos > 0 ? (
        <div className="yn-alert" data-tone={ligados === salvos ? 'success' : 'info'} role="status">
          <CircleCheck strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong className="yn-alert__title">
              {salvos === 1 ? '1 comprovante enviado' : `${salvos} comprovantes enviados`}
            </strong>
            {ligados === salvos
              ? 'Todos ligados ao documento certo.'
              : `${ligados} ligados sozinhos; o resto ficou em "Comprovantes a conferir".`}
          </div>
        </div>
      ) : null}

      {itens.length > 0 ? (
        <div aria-live="polite">
          {itens.map((item, i) => (
            <div
              className="yn-file"
              key={`${item.arquivo.name}-${i}`}
              data-state={item.estado === 'erro' ? 'error' : undefined}
            >
              {item.estado === 'erro' ? (
                <CircleAlert strokeWidth={1.75} aria-hidden="true" />
              ) : item.estado === 'feito' ? (
                <CircleCheck strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <FileText strokeWidth={1.75} aria-hidden="true" />
              )}
              <div>
                <p className="yn-file__name">{item.arquivo.name}</p>
                <p className="yn-file__meta">{situacaoDoItem(item)}</p>
              </div>
              {item.estado === 'lendo' || item.estado === 'salvando' ? (
                <span className="yn-spinner" aria-hidden="true" />
              ) : item.estado === 'erro' && item.repetido && !enviando ? (
                <button
                  className="yn-btn yn-btn--secondary yn-btn--sm"
                  type="button"
                  onClick={() => void mandarMesmoAssim(i, item.arquivo)}
                >
                  Enviar mesmo assim
                </button>
              ) : item.estado === 'espera' && !enviando ? (
                <button
                  className="yn-btn yn-btn--ghost yn-btn--sm"
                  type="button"
                  onClick={() => setItens((atuais) => atuais.filter((_, j) => j !== i))}
                >
                  Tirar
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
  const botao = (
    <button className="yn-btn yn-btn--primary" type="submit" disabled={enviando} aria-busy={enviando}>
      {enviando
        ? 'Enviando'
        : esperando > 0
          ? `Enviar ${esperando === 1 ? '1 comprovante' : `${esperando} comprovantes`}`
          : naPagina
            ? 'Enviar'
            : 'Concluir'}
    </button>
  );

  if (naPagina)
    return (
      <form
        className="yn-card mkt-stack mkt-enviar-boleto"
        noValidate
        aria-labelledby={`${id}-titulo`}
        onSubmit={(e) => {
          e.preventDefault();
          if (esperando === 0 && salvos > 0) {
            aoTerminar(salvos);
            setItens([]);
            setTentou(false);
            return;
          }
          void enviar();
        }}
      >
        <div>
          <h2 id={`${id}-titulo`}>Enviar comprovantes</h2>
          <p className="yn-muted text-sm">
            Um, vários de uma vez ou um .zip. O sistema acha o boleto de cada um e dá baixa sozinho; só o que
            não achar vai para "Comprovantes a conferir", para ligar à mão.
          </p>
        </div>
        {conteudo}
        <div className="mkt-actions mkt-actions--fim">{botao}</div>
      </form>
    );

  return (
    <Janela
      titulo="Enviar comprovantes"
      variante="drawer"
      aoFechar={fechar}
      aoEnviar={() => void enviar()}
      sujo={esperando > 0}
      confirmar={botao}
    >
      {conteudo}
    </Janela>
  );
}

interface Campos {
  valor: string;
  pagoEm: string;
  recebedor: string;
  idPix: string;
  linha: string;
  agendado: boolean;
}

const VAZIOS: Campos = { valor: '', pagoEm: '', recebedor: '', idPix: '', linha: '', agendado: false };

/** No boleto pendente: anexa o comprovante dele. Só quem confere (o dono). */
export function AnexarComprovante({
  boleto,
  aoFechar,
  aoSalvar,
}: {
  boleto: Boleto;
  aoFechar: () => void;
  aoSalvar: (resultado: Resultado) => void;
}) {
  const id = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIOS);
  const [lendo, setLendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);

  const mudar = (campo: Exclude<keyof Campos, 'agendado'>) => (e: ChangeEvent<HTMLInputElement>) =>
    setCampos((c) => ({ ...c, [campo]: e.target.value }));

  const escolher = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setArquivo(f);
    setErro(null);
    setAviso(null);
    if (!f) return;
    if (!tipoDoArquivo(f)) {
      setArquivo(null);
      setAviso('Esse tipo de arquivo não entra. Envie o PDF, a foto ou o print.');
      return;
    }
    setLendo(true);
    try {
      const { lido, comIa } = await lerComprovante(f);
      setCampos({
        valor: valorNoCampo(lido.valorCentavos),
        pagoEm: lido.pagoEm ?? '',
        recebedor: lido.recebedor ?? '',
        idPix: lido.idPix ?? '',
        linha: lido.linha ?? '',
        agendado: lido.agendado,
      });
      setAviso(
        lido.valorCentavos === null || lido.pagoEm === null
          ? 'Não deu para ler tudo. Complete valor e data.'
          : comIa
            ? 'Li com ajuda da IA. Confira valor e data.'
            : null,
      );
    } catch {
      setAviso('Não deu para ler este arquivo. Digite valor e data.');
    }
    setLendo(false);
  };

  const centavos = centavosDigitados(campos.valor);
  const faltaArquivo = tentou && !arquivo;
  const valorInvalido = tentou && centavos === null;
  const faltaData = tentou && !campos.pagoEm;

  const salvar = async () => {
    setTentou(true);
    if (!arquivo || centavos === null || !campos.pagoEm || lendo) return;
    setSalvando(true);
    setErro(null);
    const subida = await subirArquivo('comprovantes', arquivo);
    if (!subida.ok) {
      setErro(subida.mensagem);
      setSalvando(false);
      return;
    }
    const r = await chamar<{ code: string; link_status: SituacaoDoVinculo; bill_code: string | null }>(
      'ap_attach_receipt',
      {
        p_bill: boleto.id,
        p: {
          amount_cents: centavos,
          paid_on: campos.pagoEm,
          payee: campos.recebedor,
          pix_id: campos.idPix,
          digitable_line: campos.linha,
          is_scheduled: campos.agendado,
          file_path: subida.dados,
          file_name: arquivo.name,
        },
      },
    );
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    aoSalvar({
      codigo: r.dados.code,
      vinculo: r.dados.link_status,
      boleto: r.dados.bill_code,
      agendado: campos.agendado,
    });
  };

  return (
    <Janela
      titulo={`Anexar comprovante ao ${boleto.codigo}`}
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={arquivo !== null}
      confirmar={
        <button
          className="yn-btn yn-btn--primary"
          type="submit"
          disabled={salvando || lendo}
          aria-busy={salvando}
        >
          {salvando ? 'Salvando' : 'Anexar e dar baixa'}
        </button>
      }
    >
      <dl className="yn-dl">
        <div>
          <dt>Beneficiário</dt>
          <dd>{boleto.beneficiario ?? 'A cadastrar'}</dd>
        </div>
        <div>
          <dt>Valor</dt>
          <dd>{boleto.valor === null ? 'A cadastrar' : dinheiro(boleto.valor)}</dd>
        </div>
        <div>
          <dt>Vencimento</dt>
          <dd>{data(boleto.vencimento)}</dd>
        </div>
      </dl>

      <div className="yn-field">
        <label className="yn-dropzone" htmlFor={`${id}-arquivo`}>
          {arquivo ? (
            <FileText strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Upload strokeWidth={1.75} aria-hidden="true" />
          )}
          <strong>{arquivo ? arquivo.name : 'Escolher o comprovante'}</strong>
          <span>PDF, foto do papel ou print.</span>
        </label>
        <input
          id={`${id}-arquivo`}
          className="yn-sr-only"
          type="file"
          accept={ARQUIVO_ACEITO}
          data-foco-inicial
          aria-invalid={faltaArquivo || undefined}
          aria-describedby={faltaArquivo ? `${id}-arquivo-erro` : undefined}
          onChange={(e) => void escolher(e)}
        />
        {faltaArquivo ? (
          <span className="yn-error" id={`${id}-arquivo-erro`}>
            Escolha o comprovante. Pagamento só entra com ele.
          </span>
        ) : null}
      </div>

      {lendo ? (
        <div className="yn-alert" data-tone="info" role="status">
          <span className="yn-spinner" aria-hidden="true" />
          <div>Lendo o comprovante...</div>
        </div>
      ) : aviso ? (
        <div className="yn-alert" data-tone="warning" role="status">
          <div>{aviso}</div>
        </div>
      ) : null}

      <div className="yn-form-grid">
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-valor`}>
            Valor pago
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
              Informe o valor, no formato 1.234,56.
            </span>
          ) : null}
        </div>
        <div className="yn-field">
          <label className="yn-label" htmlFor={`${id}-data`}>
            Data do pagamento
          </label>
          <input
            id={`${id}-data`}
            className="yn-input"
            type="date"
            value={campos.pagoEm}
            onChange={mudar('pagoEm')}
            aria-invalid={faltaData || undefined}
            aria-describedby={faltaData ? `${id}-data-erro` : undefined}
          />
          {faltaData ? (
            <span className="yn-error" id={`${id}-data-erro`}>
              Informe a data em que o dinheiro saiu.
            </span>
          ) : null}
        </div>
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-recebedor`}>
            Quem recebeu
          </label>
          <input
            id={`${id}-recebedor`}
            className="yn-input"
            value={campos.recebedor}
            onChange={mudar('recebedor')}
            maxLength={120}
          />
        </div>
        <label className="yn-check yn-field--full">
          <input
            type="checkbox"
            checked={campos.agendado}
            onChange={(e) => setCampos((c) => ({ ...c, agendado: e.target.checked }))}
          />
          É só agendamento (ainda não pagou)
        </label>
      </div>

      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}
    </Janela>
  );
}
