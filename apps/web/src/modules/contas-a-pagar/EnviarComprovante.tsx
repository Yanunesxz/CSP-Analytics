/**
 * "Enviar comprovante": o PDF do Pix ou do pagamento do boleto. O sistema lê valor, data, recebedor e o id do Pix, e o
 * banco liga ao boleto certo sozinho só quando não há dúvida; senão fica "A conferir" (decisão 0056).
 */

import { FileText, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { lerComprovanteDoTexto, rotulo, type SituacaoDoVinculo } from '@csp-mkt/shared';
import { centavosDigitados, valorNoCampo } from '../../data/queries/contas';
import { textoDoPdf } from '../../lib/pdf';
import { Janela } from '../trafego-ia/Janela';
import { chamar, subirPdf } from './acoes';
import { avisoDaLeitura, type Leitura } from './EnviarBoleto';

interface Campos {
  valor: string;
  pagoEm: string;
  recebedor: string;
  idPix: string;
  linha: string;
  agendado: boolean;
}

const VAZIOS: Campos = { valor: '', pagoEm: '', recebedor: '', idPix: '', linha: '', agendado: false };

export interface Resultado {
  codigo: string;
  vinculo: SituacaoDoVinculo;
  boleto: string | null;
}

/** O que dizer depois de salvar: ligado a qual boleto, ou o que falta. */
export function textoDoResultado(r: Resultado): string {
  if (r.boleto) return `${r.codigo} salvo e ligado ao ${r.boleto}. O boleto ficou pago.`;
  if (r.vinculo === 'to_review') return `${r.codigo} salvo. Ficou em "A conferir": o dono escolhe o boleto.`;
  return `${r.codigo} salvo, ${rotulo('apLinkStatus', r.vinculo).toLowerCase()}: nenhum boleto em aberto bate com ele.`;
}

export function EnviarComprovante({
  aoFechar,
  aoSalvar,
}: {
  aoFechar: () => void;
  aoSalvar: (resultado: Resultado) => void;
}) {
  const id = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIOS);
  const [leitura, setLeitura] = useState<Leitura>('nada');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);

  const mudar = (campo: Exclude<keyof Campos, 'agendado'>) => (e: ChangeEvent<HTMLInputElement>) =>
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
      const lido = lerComprovanteDoTexto(texto);
      setCampos((c) => ({
        valor: c.valor || valorNoCampo(lido.valorCentavos),
        pagoEm: c.pagoEm || lido.pagoEm || '',
        recebedor: c.recebedor || lido.recebedor || '',
        idPix: c.idPix || lido.idPix || '',
        linha: lido.linha ?? '',
        agendado: c.agendado || lido.agendado,
      }));
      setLeitura('lido');
    } catch {
      setLeitura('falhou');
    }
  };

  const faltaArquivo = tentou && !arquivo;
  const valorInvalido = tentou && centavosDigitados(campos.valor) === null;
  const faltaData = tentou && !campos.agendado && !campos.pagoEm;

  const salvar = async () => {
    setTentou(true);
    if (!arquivo || centavosDigitados(campos.valor) === null || (!campos.agendado && !campos.pagoEm)) return;
    setSalvando(true);
    setErro(null);
    const subida = await subirPdf('comprovantes', arquivo);
    if (!subida.ok) {
      setErro(subida.mensagem);
      setSalvando(false);
      return;
    }
    const r = await chamar<{ code: string; link_status: SituacaoDoVinculo; bill_code: string | null }>(
      'ap_add_receipt',
      {
        p: {
          amount_cents: centavosDigitados(campos.valor),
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
    aoSalvar({ codigo: r.dados.code, vinculo: r.dados.link_status, boleto: r.dados.bill_code });
  };

  const aviso = avisoDaLeitura(leitura);

  return (
    <Janela
      titulo="Enviar comprovante"
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={() => void salvar()}
      sujo={arquivo !== null}
      confirmar={
        <button className="yn-btn yn-btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
          {salvando ? 'Salvando' : 'Salvar comprovante'}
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
          <strong>{arquivo ? arquivo.name : 'Escolher o PDF do comprovante'}</strong>
          <span>Pix ou pagamento de boleto. Só PDF.</span>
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
            Escolha o PDF do comprovante.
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
        <div className="yn-field yn-field--full">
          <label className="yn-label" htmlFor={`${id}-pix`}>
            ID do Pix
          </label>
          <input
            id={`${id}-pix`}
            className="yn-input"
            value={campos.idPix}
            onChange={mudar('idPix')}
            maxLength={32}
          />
          <span className="yn-hint">
            Começa com E e tem 32 caracteres. Evita lançar o mesmo Pix duas vezes.
          </span>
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
