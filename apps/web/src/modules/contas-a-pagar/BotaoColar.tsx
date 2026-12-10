/** Botão "Colar print" (pedido do dono em 10/12/2026): o mesmo que Ctrl+V na tela, para quem prefere clicar. */

import { ClipboardPaste } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../components/ui';
import { lerAreaDeTransferencia } from '../../lib/colar';

export function BotaoColar({
  aoColar,
  desligado = false,
}: {
  aoColar: (arquivos: File[]) => void;
  desligado?: boolean;
}) {
  const { avisar } = useToast();
  const [lendo, setLendo] = useState(false);
  return (
    <button
      className="yn-btn yn-btn--secondary mkt-tirar-foto"
      type="button"
      disabled={desligado || lendo}
      aria-busy={lendo}
      onClick={() => {
        setLendo(true);
        void lerAreaDeTransferencia().then((r) => {
          setLendo(false);
          if (typeof r === 'string') avisar(r);
          else aoColar(r);
        });
      }}
    >
      <ClipboardPaste strokeWidth={1.75} aria-hidden="true" />
      Colar print ou arquivo (Ctrl+V)
    </button>
  );
}
