/**
 * O formato das respostas das funções de tela (`api.kpi_*`, docs/dados/metricas.md, seções 1 e 6). Códigos em inglês,
 * como o banco devolve; a tela traduz pelo `labels.ts`. Número sem base vem `null` ("Sem dados"), nunca 0.
 */

import type {
  Brand,
  ConnectorStatus,
  GeoSource,
  IgMediaType,
  LeadSource,
  LeadStage,
  Platform,
} from './types';

/** Número com comparação: o valor de até agora e a variação só com os dias completos da fonte. */
export interface ApiMetric {
  current: number | null;
  previous: number | null;
  variation: number | null;
}

/** O período da resposta, em dias de São Paulo (`AAAA-MM-DD`), para o rótulo da comparação. */
export interface ApiPeriod {
  start_on: string;
  end_on: string;
  /** Até onde a comparação vai; nulo sem dia completo da fonte. */
  compared_through_on: string | null;
  previous_start_on: string | null;
  previous_end_on: string | null;
  days: number;
}

/** Canal do GA4 derivado da linha bruta (`mkt.ga4_channel`). */
export type ApiGa4Channel =
  | 'organic_search'
  | 'ai_assistant'
  | 'direct'
  | 'paid_search'
  | 'paid_social'
  | 'organic_social'
  | 'referral'
  | 'other';

export interface ApiSourceStatus {
  last_success_at: string | null;
  complete_through_on: string | null;
  covered: boolean;
  status: ConnectorStatus;
}

/** `api.kpi_seo_geo`: por enquanto, só a parte do GA4 (SG8 a SG12). */
export interface ApiKpiSeoGeo {
  period: ApiPeriod;
  coverage: { ga4: boolean };
  has_data: boolean;
  geo: {
    ai_sessions: ApiMetric;
    ai_share: ApiMetric;
    sessions: ApiMetric;
    by_ai_source: Array<{ ai_source: GeoSource; sessions: ApiMetric; share: number | null }>;
    by_channel: Array<{ channel: ApiGa4Channel; sessions: number; share: number | null }>;
    daily: Array<{ brand: Brand; metric_on: string; ai_sessions: number | null }>;
  };
  sources: { ga4: ApiSourceStatus };
}

/**
 * `api.kpi_overview`: por enquanto, só a mídia (VG4, VG12 e VG13 na coluna do investimento). Leads, clientes novos,
 * custo por cliente novo, pedidos e Instagram vêm nulos até o CSP 360 chegar (`coverage.csp360`).
 */
/** Uma linha da Visão geral por marca ou por canal (VG12 e VG13). */
export interface ApiKpiOverviewLine {
  investment: ApiMetric;
  leads: ApiMetric;
  cost_per_lead: ApiMetric;
  new_customers: ApiMetric;
  cost_per_new_customer: ApiMetric;
  attributed_new_customers: number | null;
}

export interface ApiKpiOverview {
  period: ApiPeriod;
  coverage: { ads: boolean; csp360: boolean; instagram?: boolean };
  has_data: boolean;
  updated_at: string | null;
  investment: ApiMetric;
  impressions: ApiMetric;
  clicks: ApiMetric;
  leads: ApiMetric;
  new_customers: ApiMetric;
  cost_per_new_customer: ApiMetric;
  attributed_new_customers: number | null;
  leads_without_brand: number | null;
  /** Alcance somado dos dias dos perfis do Instagram (VG9); nulo sem perfil lido. */
  instagram_reach_sum?: ApiMetric;
  /** Pedidos enviados do CSP 360; só a marca recorta (com canal, campanha, operador, origem ou representante: nulos). */
  orders: {
    count: ApiMetric;
    total_cents: ApiMetric;
    invoiced_count: ApiMetric;
    /** Sempre nulo até o Control abrir o canal (N5). */
    invoiced_total_cents: ApiMetric;
  };
  by_brand: Array<ApiKpiOverviewLine & { brand: Brand; cross_brand_new_customers: number | null }>;
  by_platform: Array<ApiKpiOverviewLine & { platform: Platform }>;
  daily: Array<{
    metric_on: string;
    investment_cents: number | null;
    leads: number | null;
    new_customers: number | null;
  }>;
}

/** Os números de um mês (api.kpi_months): nulo = "Sem dados" (o mês inteiro antes do primeiro dado da fonte). */
export interface ApiKpiMonthNumbers {
  investment_cents: number | null;
  leads: number | null;
  new_customers: number | null;
  attributed_new_customers: number | null;
  cost_per_new_customer_cents: number | null;
  orders: number | null;
  orders_total_cents: number | null;
  /** O 1º pedido de quem virou cliente novo no mês e o resto (quem já comprava). */
  new_customer_orders: number | null;
  new_customer_orders_cents: number | null;
  returning_orders: number | null;
  returning_orders_cents: number | null;
}

/** Uma origem no mês: o gasto e o custo só nas origens pagas (Meta, TikTok, Google), com base de mídia. */
export interface ApiKpiMonthOrigin {
  origin: LeadSource;
  leads: number;
  new_customers: number;
  attributed_new_customers: number;
  investment_cents: number | null;
  cost_per_new_customer_cents: number | null;
  /** Pedidos enviados no mês pelos clientes que chegaram por esta origem (estimada pela regra de origem). */
  orders: number;
  orders_total_cents: number;
  /** Valor desses pedidos ÷ gasto da plataforma; só nas origens pagas. */
  return_on_ad_spend: number | null;
  /** Clientes com lead desta origem que compraram direto no ERP, sem pedido no app (decisão 0048). */
  erp_buyers?: number;
  /** Desses, os que nunca tinham comprado antes do lead. */
  erp_new_customers?: number;
  /** Total do retrato do ERP dos novos (centavos); de quem já comprava fica de fora. */
  erp_total_cents?: number;
}

/** Tipo do vendedor (decisão 0046): login no CRM = vendedora interna; o resto = representante; `none` = sem vendedor. */
export type ApiSellerKind = 'internal_seller' | 'field_rep' | 'none';

export interface ApiKpiMonthSeller {
  /** `REP-0001`; nulo na linha dos pedidos sem vendedor. */
  code: string | null;
  /** O nome que o dono deu ao código (decisão 0046). */
  nickname: string | null;
  /** O nome da pessoa no CSP 360 (decisão 0047); nulo quando o CRM não tem. */
  name: string | null;
  kind: ApiSellerKind;
  orders: number;
  orders_total_cents: number;
  new_customer_orders: number;
  /** Os mesmos números só dos faturados (contados no dia do envio). */
  invoiced_orders: number;
  invoiced_total_cents: number;
  invoiced_new_customer_orders: number;
}

/** `api.list_sellers()`: os vendedores para o dono dar apelido, quem mais vendeu em 90 dias primeiro. */
export interface ApiSalesRep {
  code: string;
  kind: Exclude<ApiSellerKind, 'none'>;
  nickname: string | null;
  /** O nome da pessoa no CSP 360; nulo quando o CRM não tem. */
  name: string | null;
  orders_90d: number;
  orders_90d_cents: number;
}

/** Enviado × faturado de cada mês, com a diferença faturado − enviado já feita no banco (api.kpi_months_compare). */
export interface ApiKpiMonthsCompare {
  months: Array<{
    /** `AAAA-MM` */
    month: string;
    is_partial: boolean;
    to: string;
    sent_orders: number | null;
    sent_total_cents: number | null;
    invoiced_orders: number | null;
    invoiced_total_cents: number | null;
    invoiced_control_brands: Brand[];
    /** Faturado − enviado; nulo quando um dos dois é "Sem dados". */
    difference_orders: number | null;
    difference_cents: number | null;
  }>;
  has_data: boolean;
  updated_at: string | null;
}

/** Resumo simples no banco: um item por mês, do mais novo para o mais antigo (api.kpi_months). */
export interface ApiKpiMonths {
  months: Array<
    ApiKpiMonthNumbers & {
      /** `AAAA-MM` */
      month: string;
      from: string;
      to: string;
      /** O mês corrente, ainda aberto. */
      is_partial: boolean;
      /** Só em "As duas". */
      by_brand: Array<ApiKpiMonthNumbers & { brand: Brand }>;
      /** De onde vieram: só as origens com algum número; `null` antes do CSP 360. */
      by_origin: ApiKpiMonthOrigin[] | null;
      /** Os anúncios somados; `null` sem mídia ou sem CSP 360 no mês. */
      ads: {
        investment_cents: number | null;
        orders: number;
        orders_total_cents: number;
        new_customers: number;
        return_on_ad_spend: number | null;
      } | null;
      /** Visitas do site (GA4); `null` sem GA4 ou antes do primeiro dia lido. */
      site: { sessions: number; by_channel: Array<{ channel: ApiGa4Channel; sessions: number }> } | null;
      /** Quem mais vendeu: os 5 maiores de cada tipo e, por último, os pedidos sem vendedor; `null` antes do CSP 360. */
      by_seller: ApiKpiMonthSeller[] | null;
      /** Os 10 produtos que mais venderam (valor dos itens dos pedidos enviados); `null` antes do CSP 360. */
      by_product: Array<{
        code: string;
        name: string;
        quantity: number;
        orders: number;
        total_cents: number;
      }> | null;
      /** No faturado: as marcas cujo mês veio da lista do Control, pelo dia da nota (decisão 0054); nulo no enviado. */
      invoiced_control_brands?: Brand[] | null;
      /** Taxas aproximadas do mês (o que aconteceu no mês, não a mesma pessoa passo a passo). */
      funnel: { lead_rate: number | null; new_customer_rate: number | null };
    }
  >;
  coverage: {
    ads: boolean;
    csp360: boolean;
    ga4: boolean;
    ads_since: string | null;
    csp360_since: string | null;
    ga4_since: string | null;
  };
  has_data: boolean;
  updated_at: string | null;
}

/** Plataforma de veiculação da Meta (decisão 0049): onde o anúncio apareceu. */
export type ApiPublisherPlatform =
  'instagram' | 'facebook' | 'audience_network' | 'messenger' | 'threads' | 'whatsapp' | 'other';

/** Um perfil do Instagram (uma marca) em api.kpi_instagram; sem perfil lido, `covered` falso e números nulos. */
export interface ApiKpiInstagramProfile {
  brand: Brand;
  covered: boolean;
  username: string | null;
  followers: number | null;
  followers_change: ApiMetric;
  reach_sum: ApiMetric;
  views: ApiMetric;
  interactions: ApiMetric;
  interaction_rate: ApiMetric;
  saves: ApiMetric;
  posts_count: number | null;
}

/** Tela Instagram (api.kpi_instagram, metricas.md, seção 6.6), com o gasto da Meta por plataforma de veiculação. */
export interface ApiKpiInstagram {
  period: ApiPeriod;
  coverage: { instagram: boolean; ads: boolean };
  has_data: boolean;
  profiles: ApiKpiInstagramProfile[];
  daily: Array<{ brand: Brand; metric_on: string; followers: number | null; reach: number | null }>;
  posts: Array<{
    brand: Brand;
    external_id: string;
    media_type: IgMediaType;
    published_at: string;
    caption_excerpt: string | null;
    permalink: string | null;
    reach: number | null;
    views: number | null;
    likes: number | null;
    comments: number | null;
    saves: number | null;
    shares: number | null;
    interactions: number | null;
    interaction_rate: number | null;
  }>;
  posts_total: number;
  ads: {
    covered: boolean;
    investment: ApiMetric;
    instagram_investment: ApiMetric;
    instagram_share: number | null;
    by_placement: Array<{
      publisher_platform: ApiPublisherPlatform;
      investment: ApiMetric;
      impressions: number;
      clicks: number;
      share: number | null;
    }>;
    complete_through_on: string | null;
  };
  source: ApiSourceStatus;
}

/** Um dia do card "Dia a dia" (api.kpi_days, decisão 0053): nulo = "Sem dados" (fonte ainda não lida). */
export interface ApiKpiDay {
  /** `AAAA-MM-DD`, no fuso de São Paulo. */
  day: string;
  is_today: boolean;
  /** Leads que chegaram no dia. */
  leads: number | null;
  /** Desses, com quem estão hoje no CRM (responsável atual do negócio), pelo tipo da decisão 0046. */
  leads_internal_seller: number | null;
  leads_field_rep: number | null;
  leads_unassigned: number | null;
  /**
   * Desses, quantos a equipe procurou depois que chegaram: WhatsApp enviado ou ligação, e-mail, reunião ou cadência
   * registrada no negócio, por qualquer pessoa da equipe (decisão 0087). Nulo = nenhum contato lido ainda.
   */
  leads_contacted: number | null;
  /** Mediana dos minutos da chegada ao 1º contato, só dos leads com hora de chegada. Nulo = sem base. */
  first_contact_minutes_median: number | null;
  new_customers: number | null;
  orders: number | null;
  orders_total_cents: number | null;
  investment_cents: number | null;
  by_origin: Array<{ origin: LeadSource; leads: number }> | null;
  /**
   * Por vendedor no dia: os leads que estão com ele (atendeu) e os pedidos enviados por ele (vendeu). As internas
   * primeiro (todas as ativas, com zero), depois quem mais vendeu; representante só com lead ou pedido no dia.
   */
  by_seller: Array<{
    code: string;
    nickname: string | null;
    name: string | null;
    kind: Exclude<ApiSellerKind, 'none'>;
    leads: number;
    /** Dos leads com ele, quantos a equipe procurou (decisão 0087). Nulo = nenhum contato lido ainda. */
    leads_contacted: number | null;
    orders: number;
    orders_total_cents: number;
  }> | null;
}

/** Os últimos 14 dias, de hoje para trás (api.kpi_days). */
export interface ApiKpiDays {
  days: ApiKpiDay[];
  /** Hoje em São Paulo, `AAAA-MM-DD`. */
  today: string;
  coverage: { csp360: boolean; ads: boolean; contacts: boolean };
  has_data: boolean;
  /** A última leitura boa do CSP 360: antes de hoje, os leads de hoje ainda não chegaram. */
  crm_read_at: string | null;
  updated_at: string | null;
}

/** Um pedido da tela "Vendas do mês" (api.kpi_month_sales). Nada de nome, documento ou telefone do cliente (decisão 0006). */
export interface ApiMonthSale {
  /** `AAAA-MM-DD` em São Paulo: o dia do envio (app) ou o dia da nota (lista do Control). */
  day: string;
  /** `app` = pedido do CSP 360; `control` = nota da lista "Por Faturamento" do Control (decisão 0054). */
  source: 'app' | 'control';
  /** Número do pedido no ERP; só na nota do Control. */
  order_number: string | null;
  brand: Brand;
  /** Código do cliente no CSP 360; nulo na nota do Control. */
  customer_code: string | null;
  /** 1º pedido de quem virou cliente novo no mês; nulo na nota do Control (ela não diz o cliente). */
  is_new_customer: boolean | null;
  /** De onde veio o cliente (primeiro contato, decisão 0031); nulo sem lead. */
  origin: LeadSource | null;
  seller: {
    code: string;
    nickname: string | null;
    name: string | null;
    kind: Exclude<ApiSellerKind, 'none'>;
  } | null;
  total_cents: number;
  pieces: number | null;
  is_invoiced: boolean;
}

/** `api.kpi_month_sales`: todos os pedidos de um mês, do mais novo ao mais antigo, e os totais feitos no banco. */
export interface ApiMonthSales {
  /** `AAAA-MM` */
  month: string;
  /** Os meses que dá para escolher, do mais novo ao mais antigo. */
  months: string[];
  today: string;
  is_partial: boolean;
  order_kind: 'sent' | 'invoiced';
  has_data: boolean;
  coverage: { csp360: boolean };
  /** As marcas cujo faturado do mês veio da lista do Control. */
  control_brands: Brand[];
  totals: {
    orders: number;
    total_cents: number;
    /** Nulo quando o mês tem nota do Control ("Sem dados"). */
    new_customer_orders: number | null;
    new_customer_total_cents: number | null;
    invoiced_orders: number;
    invoiced_total_cents: number;
  } | null;
  orders: ApiMonthSale[] | null;
  crm_read_at: string | null;
  updated_at: string | null;
}

/** Uma célula da matriz marca × canal da Chegada de clientes (CH5); `platform` nulo = "Todos os canais". */
export interface ApiKpiAcquisitionCell {
  platform: Platform | null;
  investment: ApiMetric;
  leads: ApiMetric;
  cost_per_lead: ApiMetric;
  new_customers: ApiMetric;
  cost_per_new_customer: ApiMetric;
}

/** Leads de um grupo no período e quantos já viraram cliente (CH11 a CH14). */
export interface ApiKpiAcquisitionGroup {
  leads: number;
  converted: number;
  rate: number | null;
  days?: number | null;
}

/** `api.kpi_acquisition` (Chegada de clientes, metricas.md seção 6.2). Nulo = "Sem dados". */
export interface ApiKpiAcquisition {
  period: ApiPeriod;
  coverage: { ads: boolean; csp360: boolean; instagram?: boolean };
  has_data: boolean;
  updated_at: string | null;
  leads: ApiMetric;
  new_customers: ApiMetric;
  cost_per_new_customer: ApiMetric;
  /** Por que o custo não se aplica (decisão 0032); nulo quando se aplica. */
  cost_not_applicable: 'origin' | 'sales_rep' | null;
  lead_to_customer_rate: ApiMetric;
  converted_leads: number | null;
  /** Nula quando o custo não se aplica. Linhas: as marcas e, em "As duas", `brand` nulo por último. */
  matrix: {
    platforms: Array<Platform | null>;
    rows: Array<{ brand: Brand | null; cells: ApiKpiAcquisitionCell[] }>;
  } | null;
  funnel: Array<{
    stage: LeadStage;
    total: ApiMetric;
    from_previous: number | null;
    from_total: number | null;
  }>;
  days_to_first_order: number | null;
  leads_without_brand: number | null;
  by_origin: Array<ApiKpiAcquisitionGroup & { origin: LeadSource }>;
  /** Só em "As duas"; cada marca inclui os leads sem marca (decisão 0003). */
  by_brand: Array<ApiKpiAcquisitionGroup & { brand: Brand }>;
  cohort: Array<ApiKpiAcquisitionGroup & { month: string }>;
  /** `name` = apelido do dono, senão o nome do CRM, senão o código (decisões 0046 e 0047). */
  by_sales_rep: Array<ApiKpiAcquisitionGroup & { sales_rep: string; name: string }>;
  leads_without_sales_rep: number | null;
  options: {
    campaigns: Array<{ value: string; label: string }>;
    sales_reps: Array<{ value: string; label: string }>;
  };
}
