/**
 * Mostra o boleto escolhido ao lado dos campos, para conferir o que o sistema leu. Foto e print aparecem como
 * estão; PDF aparece pela imagem da primeira página. "Ampliar" abre o arquivo inteiro numa aba nova, onde o
 * celular deixa dar zoom com os dedos.
 */

import { Maximize2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tipoDoArquivo } from '../../data/queries/contas';
import { imagemDaPrimeiraPagina } from '../../lib/pdf';

type Previa = { estado: 'carregando' } | { estado: 'pronta'; imagem: string } | { estado: 'sem-previa' };

export function VerArquivo({ arquivo, rotulo = 'boleto' }: { arquivo: File; rotulo?: string }) {
  const [previa, setPrevia] = useState<Previa>({ estado: 'carregando' });
  const [original, setOriginal] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    const urls: string[] = [];
    const url = (b: Blob) => {
      const u = URL.createObjectURL(b);
      urls.push(u);
      return u;
    };
    const tipo = tipoDoArquivo(arquivo);
    setOriginal(url(arquivo));
    setPrevia({ estado: 'carregando' });
    (async () => {
      try {
        const imagem = tipo?.foto ? arquivo : await imagemDaPrimeiraPagina(arquivo, 1.5);
        if (ativo) setPrevia({ estado: 'pronta', imagem: url(imagem) });
      } catch {
        if (ativo) setPrevia({ estado: 'sem-previa' });
      }
    })();
    return () => {
      ativo = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [arquivo]);

  return (
    <figure className="mkt-ver-arquivo" aria-label={`O ${rotulo} enviado`}>
      {previa.estado === 'carregando' ? (
        <div className="mkt-ver-arquivo__vazio">
          <span className="yn-spinner" aria-hidden="true" />
          <span className="yn-muted text-sm">Abrindo o {rotulo}</span>
        </div>
      ) : previa.estado === 'pronta' ? (
        <a href={original ?? undefined} target="_blank" rel="noopener" title={`Ampliar o ${rotulo}`}>
          <img
            src={previa.imagem}
            alt={`${rotulo} ${arquivo.name}`}
            onError={() => setPrevia({ estado: 'sem-previa' })}
          />
        </a>
      ) : (
        <div className="mkt-ver-arquivo__vazio">
          <span className="yn-muted text-sm">Este arquivo não abre aqui. Use Ampliar para ver.</span>
        </div>
      )}
      <figcaption className="mkt-actions">
        <span className="yn-muted text-sm mkt-ver-arquivo__nome">{arquivo.name}</span>
        {original ? (
          <a className="yn-btn yn-btn--secondary yn-btn--sm" href={original} target="_blank" rel="noopener">
            <Maximize2 strokeWidth={1.75} aria-hidden="true" />
            Ampliar
          </a>
        ) : null}
      </figcaption>
    </figure>
  );
}
