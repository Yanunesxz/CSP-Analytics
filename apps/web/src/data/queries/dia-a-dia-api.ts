/**
 * O card "Dia a dia" do Resumo, a partir de `api.kpi_days` (modo Supabase, decisão 0053). Pura, com teste em
 * `dia-a-dia-api.test.ts`: só muda o formato e escreve o nome do dia; nunca soma, conta ou divide (decisão 0034).
 */

import type { ApiKpiDays, ApiSellerKind, LeadSource } from '@csp-mkt/shared';

export interface VendedorDoDia {
  codigo: string;
  /** O nome que o dono deu em Configurações; vale antes do nome do CRM. */
  apelido: string | null;
  nomeNoCrm: string | null;
  tipo: Exclude<ApiSellerKind, 'none'>;
  /** Os leads do dia que estão com ele no CRM (o "atendeu" da decisão 0053). */
  interessados: number;
  /** Pedidos enviados por ele no dia (o vendedor do app no pedido). */
  pedidos: number;
  valorDosPedidos: number;
}

export interface DiaDoResumo {
  /** `AAAA-MM-DD` */
  chave: string;
  /** "Hoje", "Ontem" ou "seg, 24/11". */
  nome: string;
  hoje: boolean;
  /** Nulo = "Sem dados" (o CSP 360 ainda não foi lido). */
  interessados: number | null;
  comInterna: number | null;
  comRepresentante: number | null;
  semVendedor: number | null;
  clientesNovos: number | null;
  pedidos: number | null;
  valorDosPedidos: number | null;
  investimento: number | null;
  porOrigem: Array<{ origem: LeadSource; interessados: number }> | null;
  vendedores: VendedorDoDia[] | null;
}

export interface DiaADia {
  dias: DiaDoResumo[];
  /** A última leitura do CSP 360 tem mais de uma hora: o que chegou depois dela ainda não aparece. */
  leituraAntiga: boolean;
  /** Quando o CSP 360 foi lido pela última vez (ISO). */
  lidoEm: string | null;
}

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** `2026-11-24` → "seg, 24/11", sem fuso: a data é do calendário de São Paulo. */
export function nomeDoDia(dia: string, hoje: string): string {
  if (dia === hoje) return 'Hoje';
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  const [ha, hm, hd] = hoje.split('-').map(Number) as [number, number, number];
  const diferenca = (Date.UTC(ha, hm - 1, hd) - Date.UTC(a, m - 1, d)) / 86_400_000;
  if (diferenca === 1) return 'Ontem';
  const semana = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${semana}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** Mais de uma hora sem ler o CRM: a leitura de 5 em 5 minutos parou ou não existe. */
const UMA_HORA = 60 * 60 * 1000;

export function diaADiaDaApi(r: ApiKpiDays, _filtros?: unknown, agora: Date = new Date()): DiaADia {
  return {
    lidoEm: r.crm_read_at,
    leituraAntiga:
      r.coverage.csp360 &&
      r.crm_read_at !== null &&
      agora.getTime() - new Date(r.crm_read_at).getTime() > UMA_HORA,
    dias: r.days.map((d) => ({
      chave: d.day,
      nome: nomeDoDia(d.day, r.today),
      hoje: d.is_today,
      interessados: d.leads,
      comInterna: d.leads_internal_seller,
      comRepresentante: d.leads_field_rep,
      semVendedor: d.leads_unassigned,
      clientesNovos: d.new_customers,
      pedidos: d.orders,
      valorDosPedidos: d.orders_total_cents,
      investimento: d.investment_cents,
      porOrigem: d.by_origin?.map((o) => ({ origem: o.origin, interessados: o.leads })) ?? null,
      vendedores:
        d.by_seller?.map((v) => ({
          codigo: v.code,
          apelido: v.nickname,
          nomeNoCrm: v.name,
          tipo: v.kind,
          interessados: v.leads,
          pedidos: v.orders,
          valorDosPedidos: v.orders_total_cents,
        })) ?? null,
    })),
  };
}
