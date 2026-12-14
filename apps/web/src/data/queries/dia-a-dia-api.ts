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
  /** Os leads do dia que estão com ele no CRM (o responsável atual, decisão 0053). */
  interessados: number;
  /** Desses, quantos a equipe procurou depois que chegaram (decisão 0087). Nulo = sem contato lido. */
  atendidos: number | null;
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
  /** Leads do dia que a equipe procurou depois que chegaram (decisão 0087). Nulo = "Sem dados". */
  atendidos: number | null;
  /** Mediana, em minutos, da chegada ao 1º contato. */
  minutosAte1oContato: number | null;
  clientesNovos: number | null;
  pedidos: number | null;
  valorDosPedidos: number | null;
  investimento: number | null;
  porOrigem: Array<{ origem: LeadSource; interessados: number }> | null;
  vendedores: VendedorDoDia[] | null;
}

export interface DiaADia {
  dias: DiaDoResumo[];
  /** Uma leitura agendada do CSP 360 não rodou: o que chegou depois da última ainda não aparece. */
  leituraAntiga: boolean;
  /** A próxima leitura agendada, "HH:MM" em São Paulo. */
  proximaLeitura: string;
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

/**
 * Quando o CRM é lido (horário de São Paulo, sem horário de verão desde 2019): a passada completa às 03:00 e a janela
 * de 3 dias às 07:00, 12:30 e 17:30, a pedido do dono (12:30 desde 03/12/2026). Muda junto com o agendamento dos serviços no Railway.
 */
export const LEITURAS_DO_CRM = ['03:00', '07:00', '12:30', '17:30'] as const;
const FUSO_SP = -3 * 60 * 60 * 1000;
/** Tempo para a leitura terminar antes de a tela cobrar por ela. */
const FOLGA = 30 * 60 * 1000;

function horarios(agora: Date): { ultima: Date; proxima: string } {
  const sp = new Date(agora.getTime() + FUSO_SP);
  const dia = Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate());
  const em = (d: number, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(d + (h! * 60 + m!) * 60_000 - FUSO_SP);
  };
  const hoje = LEITURAS_DO_CRM.map((h) => em(dia, h));
  const limite = agora.getTime() - FOLGA;
  const passadas = hoje.filter((t) => t.getTime() <= limite);
  const ultima = passadas.at(-1) ?? em(dia - 86_400_000, LEITURAS_DO_CRM.at(-1)!);
  const proxima = LEITURAS_DO_CRM.find((_, i) => hoje[i]!.getTime() > agora.getTime()) ?? LEITURAS_DO_CRM[0];
  return { ultima, proxima };
}

export function diaADiaDaApi(r: ApiKpiDays, _filtros?: unknown, agora: Date = new Date()): DiaADia {
  const { ultima, proxima } = horarios(agora);
  return {
    lidoEm: r.crm_read_at,
    proximaLeitura: proxima,
    // Só avisa quando uma leitura agendada não rodou: entre uma e outra, o "lido às" basta.
    leituraAntiga:
      r.coverage.csp360 && r.crm_read_at !== null && new Date(r.crm_read_at).getTime() < ultima.getTime(),
    dias: r.days.map((d) => ({
      chave: d.day,
      nome: nomeDoDia(d.day, r.today),
      hoje: d.is_today,
      interessados: d.leads,
      comInterna: d.leads_internal_seller,
      comRepresentante: d.leads_field_rep,
      semVendedor: d.leads_unassigned,
      atendidos: d.leads_contacted,
      minutosAte1oContato: d.first_contact_minutes_median,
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
          atendidos: v.leads_contacted,
          pedidos: v.orders,
          valorDosPedidos: v.orders_total_cents,
        })) ?? null,
    })),
  };
}
