/**
 * "Vendas do mês" no modo demonstração: a mesma tela, montada dos pedidos de exemplo do `store`. No modo Supabase quem
 * faz a lista e os totais é o banco (`api.kpi_month_sales`, `vendas-do-mes-api.ts`). O pedido de exemplo não tem vendedor
 * nem peças: ficam "—".
 */

import type { Dados } from '../dados';
import { diaSp, inicioDoMes, somarMeses } from '../../lib/datas';
import type { Filtros } from '../../lib/url-state';
import { enviados } from '../queries';
import type { TipoDaVenda, VendaDoMes, VendasDoMes } from './vendas-do-mes-api';

/** Quantos meses a demonstração oferece no seletor. */
const MESES_NA_DEMONSTRACAO = 6;

export function vendasDaDemonstracao(
  dados: Dados,
  filtros: Filtros,
  agora: Date,
  mesPedido: string | null,
  tipo: TipoDaVenda,
): VendasDoMes {
  const hoje = diaSp(agora);
  const esteMes = inicioDoMes(hoje);
  const meses = Array.from({ length: MESES_NA_DEMONSTRACAO }, (_, i) => somarMeses(esteMes, -i).slice(0, 7));
  const mes = mesPedido && meses.includes(mesPedido) ? mesPedido : meses[0]!;

  const pedidos = enviados(dados.orders);
  const codigo = new Map(dados.customers.map((c) => [c.id, c.code]));
  // O 1º pedido enviado de cada cliente em cada marca (ou no grupo, em "As duas").
  const primeiro = new Map<string, { em: number; id: string }>();
  for (const p of pedidos) {
    const chave = filtros.marca === 'todas' ? p.customerId : `${p.customerId}|${p.brandId}`;
    const em = Date.parse(p.createdAt);
    const atual = primeiro.get(chave);
    if (!atual || em < atual.em) primeiro.set(chave, { em, id: p.id });
  }

  const vendas: VendaDoMes[] = pedidos
    .filter((p) => filtros.marca === 'todas' || p.brandId === filtros.marca)
    .filter((p) => tipo === 'enviado' || p.isInvoiced)
    .map((p) => ({ p, dia: diaSp(p.createdAt) }))
    .filter(({ dia }) => dia.startsWith(mes) && dia <= hoje)
    .sort((a, b) => Date.parse(b.p.createdAt) - Date.parse(a.p.createdAt))
    .map(({ p, dia }) => ({
      chave: p.id,
      dia,
      fonte: 'app',
      numeroDoPedido: null,
      marca: p.brandId,
      cliente: codigo.get(p.customerId) ?? null,
      clienteNovo:
        primeiro.get(filtros.marca === 'todas' ? p.customerId : `${p.customerId}|${p.brandId}`)?.id === p.id,
      origem: null,
      vendedor: null,
      valor: p.totalCents,
      pecas: null,
      faturado: p.isInvoiced,
    }));

  const novos = vendas.filter((v) => v.clienteNovo);
  const faturados = vendas.filter((v) => v.faturado);
  const soma = (lista: VendaDoMes[]) => lista.reduce((t, v) => t + v.valor, 0);
  return {
    mes,
    meses,
    parcial: mes === meses[0],
    tipo,
    marcasDoControl: [],
    totais: {
      pedidos: vendas.length,
      valor: soma(vendas),
      deClientesNovos: novos.length,
      valorDeClientesNovos: soma(novos),
      faturados: faturados.length,
      valorFaturado: soma(faturados),
    },
    vendas,
  };
}
