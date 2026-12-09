/**
 * "Fotos" na lista (decisão 0066): o arquivo da conta e as fotos a mais (a nota, o pedido), com "Adicionar foto"
 * para quem envia. A primeira foto de um Pix lançado sem foto vira o arquivo dele.
 */

import { FileText, ImagePlus } from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { useToast } from '../../components/ui';
import { ARQUIVO_ACEITO, tipoDoArquivo, type Boleto } from '../../data/queries/contas';
import { data } from '../../lib/format';
import { Janela } from '../trafego-ia/Janela';
import { abrirArquivo, chamar, subirArquivo } from './acoes';

interface Foto {
  file_path: string;
  file_name: string | null;
  created_at: string;
}

export function FotosDaConta({
  boleto,
  podeEditar,
  aoFechar,
  aoMudar,
}: {
  boleto: Boleto;
  podeEditar: boolean;
  aoFechar: () => void;
  aoMudar: () => void;
}) {
  const { avisar } = useToast();
  const [fotos, setFotos] = useState<Foto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [subindo, setSubindo] = useState(false);

  const carregar = useCallback(async () => {
    const r = await chamar<Foto[]>('ap_bill_files', { p_bill: boleto.id });
    if (r.ok) setFotos(r.dados);
    else setErro(r.mensagem);
  }, [boleto.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const adicionar = async (e: ChangeEvent<HTMLInputElement>) => {
    const escolhidos = Array.from(e.target.files ?? []).filter((f) => tipoDoArquivo(f));
    e.target.value = '';
    if (!escolhidos.length) return;
    setSubindo(true);
    setErro(null);
    for (const f of escolhidos) {
      const s = await subirArquivo('boletos', f);
      const r = s.ok
        ? await chamar('ap_add_bill_file', {
            p_bill: boleto.id,
            p: { file_path: s.dados, file_name: f.name },
          })
        : s;
      if (!r.ok) {
        setErro(r.mensagem);
        break;
      }
    }
    setSubindo(false);
    await carregar();
    aoMudar();
  };

  return (
    <Janela
      titulo={`Fotos do ${boleto.codigo}`}
      variante="drawer"
      aoFechar={aoFechar}
      aoEnviar={aoFechar}
      confirmar={
        <button className="yn-btn yn-btn--secondary" type="submit" disabled={subindo}>
          Fechar
        </button>
      }
    >
      {fotos === null && !erro ? <div className="yn-skeleton" style={{ width: '60%' }} /> : null}
      {fotos && fotos.length === 0 ? (
        <p className="yn-muted text-sm">Nenhuma foto ainda. Adicione o print do Pix, a nota ou o pedido.</p>
      ) : null}
      {fotos?.length ? (
        <ul className="mkt-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {fotos.map((f) => (
            <li key={f.file_path} className="yn-file">
              <FileText strokeWidth={1.75} aria-hidden="true" />
              <div>
                <p className="yn-file__name">{f.file_name ?? 'Arquivo'}</p>
                <p className="yn-file__meta">Enviada em {data(f.created_at.slice(0, 10))}</p>
              </div>
              <button
                className="yn-btn yn-btn--ghost yn-btn--sm"
                type="button"
                onClick={() => void abrirArquivo(f.file_path).then((e) => (e ? avisar(e) : undefined))}
              >
                Abrir
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {erro ? (
        <div className="yn-alert" data-tone="danger" role="alert">
          <div>{erro}</div>
        </div>
      ) : null}
      {podeEditar ? (
        <label className="yn-btn yn-btn--secondary" aria-busy={subindo}>
          <ImagePlus strokeWidth={1.75} aria-hidden="true" />
          {subindo ? 'Enviando' : 'Adicionar foto'}
          <input
            type="file"
            accept={ARQUIVO_ACEITO}
            multiple
            hidden
            disabled={subindo}
            onChange={(e) => void adicionar(e)}
          />
        </label>
      ) : null}
    </Janela>
  );
}
