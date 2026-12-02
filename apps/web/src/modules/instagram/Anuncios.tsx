/**
 * Anúncios da Meta no Instagram (decisão 0049): quanto do investimento da Meta no período apareceu no Instagram e o
 * resto por plataforma de veiculação (Facebook, Audience Network...), em barras com "Ver como tabela". O número vem
 * pronto do banco (api.kpi_instagram); aqui só se desenha.
 */

import { Megaphone } from 'lucide-react';
import { useId } from 'react';
import { GraficoBarras, Kpi, Vazio } from '../../components/ui';
import type { AnunciosDoInstagram } from '../../data/queries/instagram';
import { dinheiro, percentual } from '../../lib/format';
import { NOME_DA_PLATAFORMA, notaParteInstagram } from './textos';

export interface AnunciosProps {
  anuncios: AnunciosDoInstagram;
  /** "vs. 07/11 a 11/11"; undefined quando a comparação está desligada. */
  deltaTexto?: string;
}

export function Anuncios({ anuncios, deltaTexto }: AnunciosProps) {
  const idTitulo = useId();

  return (
    <section className="mkt-stack min-w-0" aria-labelledby={idTitulo}>
      <div className="mkt-chart__head">
        <div>
          <h2 id={idTitulo}>Anúncios no Instagram</h2>
          <p className="yn-muted text-sm">O investimento da Meta no período, por onde o anúncio apareceu.</p>
        </div>
      </div>
      {anuncios.coberto ? (
        <>
          <div className="mkt-grid-kpis">
            <Kpi
              rotulo="Investimento no Instagram"
              metrica={anuncios.investimentoInstagram}
              formato="dinheiro"
              deltaTexto={deltaTexto}
              nota={notaParteInstagram(anuncios.parteInstagram)}
            />
            <Kpi
              rotulo="Investimento total na Meta"
              metrica={anuncios.investimento}
              formato="dinheiro"
              deltaTexto={deltaTexto}
            />
          </div>
          <GraficoBarras
            titulo="Investimento por plataforma"
            descricao="Onde o dinheiro da Meta foi gasto no período."
            rotuloValor="Investimento"
            formato={(v) => dinheiro(v)}
            itens={anuncios.porPlataforma.map((p) => ({
              rotulo: NOME_DA_PLATAFORMA[p.plataforma],
              valor: p.investimento.atual,
              detalhe: p.parte !== null ? `${percentual(p.parte)} do total` : undefined,
            }))}
          />
        </>
      ) : (
        <div className="yn-card">
          <Vazio
            icone={Megaphone}
            titulo="Sem dados"
            texto="O investimento por plataforma aparece depois da próxima leitura da Meta Ads."
          />
        </div>
      )}
    </section>
  );
}
