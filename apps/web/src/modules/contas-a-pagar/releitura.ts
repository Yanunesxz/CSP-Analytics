/**
 * "Reler todos" (pedido do dono em 09/12/2026: "preciso analisar TODOS dnv", "todos print fotos e tudo que vc
 * separe"): passa cada conta já lançada pela leitura nova (nome conhecido, IA no nome, Pix ou boleto) e corrige o que
 * mudou. Troca o nome e o CNPJ lidos; o resto só preenche o que está em branco, para não desfazer o que alguém
 * digitou. Roda numa fila fora da tela, como o lote de envio.
 */

import { useSyncExternalStore } from 'react';
import { chaveDoNome, centavosDigitados, descontoDigitado, type Boleto } from '../../data/queries/contas';
import { dinheiro } from '../../lib/format';
import { avisoDaLinha, type Campos } from './CamposDoBoleto';

export interface AjusteDaReleitura {
  /** Para api.ap_update_bill. */
  p: Record<string, string | number | null>;
  /** Código Pix novo, para api.ap_set_payment. */
  pix: string | null;
  /** Desconto impresso que a conta em aberto ainda não tem (decisão 0073), para api.ap_set_discount. */
  desconto: number | null;
  /** O que mudou, em português, para a lista. */
  mudancas: string[];
}

export function ajusteDaReleitura(b: Boleto, lido: Campos): AjusteDaReleitura {
  const p: Record<string, string | number | null> = {};
  const mudancas: string[] = [];
  const nome = lido.beneficiario.trim();
  if (nome && chaveDoNome(nome) !== chaveDoNome(b.beneficiario)) {
    p.beneficiary = nome;
    mudancas.push(`Nome: ${b.beneficiario ?? 'em branco'} → ${nome}`);
  }
  const doc = lido.documento.replace(/\D/g, '');
  if ((doc.length === 11 || doc.length === 14) && doc !== (b.documento ?? '')) {
    p.beneficiary_doc = doc;
    mudancas.push('CNPJ do beneficiário');
  }
  const valor = centavosDigitados(lido.valor);
  if (b.valor === null && valor !== null) {
    p.amount_cents = valor;
    mudancas.push('Valor');
  }
  if (!b.vencimento && lido.vencimento) {
    p.due_on = lido.vencimento;
    mudancas.push('Vencimento');
  }
  if (!b.categoria && lido.categoria) {
    p.category = lido.categoria;
    mudancas.push('Categoria');
  }
  const linha = lido.linha.replace(/\D/g, '');
  if (!b.linha && linha && avisoDaLinha(linha)?.tom === 'success') {
    p.digitable_line = linha;
    p.barcode = lido.codigoDeBarras;
    mudancas.push('Linha digitável (vira boleto)');
  }
  const pix =
    !p.digitable_line && b.forma === 'pix' && !b.codigoPix && lido.codigoPix.trim()
      ? lido.codigoPix.trim()
      : null;
  if (pix) mudancas.push('Código Pix');
  const valorDaConta = (p.amount_cents as number | undefined) ?? b.valor;
  const lidoDesconto = lido.desconto.trim() ? descontoDigitado(lido.desconto, valorDaConta) : null;
  const desconto =
    b.pagamento !== 'paid' &&
    !b.desconto &&
    lidoDesconto &&
    valorDaConta !== null &&
    lidoDesconto < valorDaConta
      ? lidoDesconto
      : null;
  if (desconto) mudancas.push(`Desconto: ${dinheiro(desconto)}`);
  return { p, pix, desconto, mudancas };
}

export type ItemDaReleitura = {
  boleto: Boleto;
  estado: 'espera' | 'lendo' | 'corrigido' | 'igual' | 'erro';
  texto?: string;
};

export interface EstadoDaReleitura {
  itens: ItemDaReleitura[] | null;
  rodando: boolean;
}

let estado: EstadoDaReleitura = { itens: null, rodando: false };
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((o) => o());

export function estadoDaReleitura(): EstadoDaReleitura {
  return estado;
}

export function useReleitura(): EstadoDaReleitura {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    estadoDaReleitura,
    estadoDaReleitura,
  );
}

export function limparReleitura() {
  if (estado.rodando) return;
  estado = { itens: null, rodando: false };
  avisar();
}

function mudarItem(i: number, item: ItemDaReleitura) {
  estado = { ...estado, itens: (estado.itens ?? []).map((x, j) => (j === i ? item : x)) };
  avisar();
}

/** Relê um por vez; `reler` devolve o que fez com cada conta. */
export async function rodarReleitura(
  boletos: Boleto[],
  reler: (b: Boleto) => Promise<Omit<ItemDaReleitura, 'boleto'>>,
  aoTerminar: () => void,
): Promise<void> {
  if (estado.rodando) return;
  estado = { itens: boletos.map((boleto) => ({ boleto, estado: 'espera' })), rodando: true };
  avisar();
  try {
    for (const [i, boleto] of boletos.entries()) {
      mudarItem(i, { boleto, estado: 'lendo' });
      try {
        mudarItem(i, { boleto, ...(await reler(boleto)) });
      } catch {
        mudarItem(i, { boleto, estado: 'erro', texto: 'Não deu para ler o arquivo' });
      }
    }
  } finally {
    estado = { ...estado, rodando: false };
    avisar();
    aoTerminar();
  }
}
