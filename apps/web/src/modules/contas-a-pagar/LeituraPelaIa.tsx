/**
 * "Leitura pela IA" no Resumo, só para quem confere (o dono), decisão 0058: escolhe o modelo da Anthropic que lê
 * foto e papel difíceis e o teto de leituras por dia, sem deploy. O limite em dólar fica no Console da Anthropic.
 */

import { Sparkles } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useToast } from '../../components/ui';
import { chamar } from './acoes';

export const MODELOS_DA_LEITURA = [
  { codigo: 'claude-haiku-5-5', nome: 'Haiku 5.5', nota: 'o mais barato; bom para PDF e foto nítida' },
  { codigo: 'claude-sonnet-5-5', nome: 'Sonnet 5.5', nota: 'lê bem foto e papel, mais barato que o Opus' },
  {
    codigo: 'claude-opus-5-5',
    nome: 'Opus 5.5',
    nota: 'padrão (decisão 0081); o que lê melhor, o mais caro',
  },
] as const;

interface Configuracao {
  model: string;
  daily_cap: number;
  today: number;
}

/** O teto digitado: inteiro de 0 a 2000, senão nulo. */
export function tetoDigitado(texto: string): number | null {
  if (!/^\d{1,4}$/.test(texto.trim())) return null;
  const n = Number(texto.trim());
  return n <= 2000 ? n : null;
}

export function LeituraPelaIa() {
  const id = useId();
  const { avisar } = useToast();
  const [config, setConfig] = useState<Configuracao | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [modelo, setModelo] = useState('');
  const [teto, setTeto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    let vivo = true;
    void chamar<Configuracao>('ap_ai_settings', {}).then((r) => {
      if (!vivo) return;
      if (!r.ok) {
        setFalhou(true);
        return;
      }
      setConfig(r.dados);
      setModelo(r.dados.model);
      setTeto(String(r.dados.daily_cap));
    });
    return () => {
      vivo = false;
    };
  }, []);

  const tetoNumero = tetoDigitado(teto);
  const tetoRuim = tentou && tetoNumero === null;

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setTentou(true);
    if (tetoNumero === null) return;
    setSalvando(true);
    const r = await chamar<Configuracao>('ap_set_ai_settings', {
      p: { model: modelo, daily_cap: tetoNumero },
    });
    setSalvando(false);
    if (!r.ok) {
      avisar(r.mensagem);
      return;
    }
    setConfig(r.dados);
    avisar('Leitura pela IA atualizada.');
  };

  return (
    <section className="yn-card mkt-stack" aria-labelledby={`${id}-titulo`}>
      <div>
        <h2 id={`${id}-titulo`} className="mkt-titulo-com-icone">
          <Sparkles strokeWidth={1.75} aria-hidden="true" />
          Leitura pela IA
        </h2>
        <p className="yn-muted text-sm">
          A IA só entra quando a leitura grátis não acha valor, vencimento, linha ou beneficiário. O limite em
          dólar fica no Console da Anthropic, em Settings, Limits.
        </p>
      </div>
      {falhou ? (
        <p className="yn-muted text-sm">Não deu para carregar a configuração. Recarregue a página.</p>
      ) : !config ? (
        <div className="yn-skeleton" style={{ width: '60%' }} />
      ) : (
        <form className="yn-form-grid" onSubmit={(e) => void salvar(e)} noValidate>
          <div className="yn-field">
            <label className="yn-label" htmlFor={`${id}-modelo`}>
              Modelo
            </label>
            <select
              id={`${id}-modelo`}
              className="yn-input"
              value={modelo}
              onChange={(e) => setModelo(e.target.value)}
              aria-describedby={`${id}-modelo-dica`}
            >
              {MODELOS_DA_LEITURA.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.nome}
                </option>
              ))}
            </select>
            <span className="yn-hint" id={`${id}-modelo-dica`}>
              {MODELOS_DA_LEITURA.find((m) => m.codigo === modelo)?.nota}
            </span>
          </div>
          <div className="yn-field">
            <label className="yn-label" htmlFor={`${id}-teto`}>
              Leituras por dia, no máximo
            </label>
            <input
              id={`${id}-teto`}
              className="yn-input"
              inputMode="numeric"
              value={teto}
              onChange={(e) => setTeto(e.target.value)}
              aria-invalid={tetoRuim || undefined}
              aria-describedby={`${id}-teto-dica`}
            />
            <span className={tetoRuim ? 'yn-error' : 'yn-hint'} id={`${id}-teto-dica`}>
              {tetoRuim
                ? 'Use um número de 0 a 2000. Zero desliga a IA.'
                : `Hoje: ${config.today} ${config.today === 1 ? 'leitura' : 'leituras'}. Zero desliga a IA.`}
            </span>
          </div>
          <div className="mkt-actions mkt-actions--fim yn-field--full">
            <button
              className="yn-btn yn-btn--secondary"
              type="submit"
              disabled={salvando}
              aria-busy={salvando}
            >
              Salvar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
