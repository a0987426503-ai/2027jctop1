export type NetworkLineKind = 'dedicated' | 'dedicated_bgp' | 'portal_line';

export type PlanCycle = 'month' | 'year' | 'once';

export type QuotaResetMode = 'monthly_reset' | 'annual_pool' | 'non_expiring';

export type TierPlacement = 'tier_one' | 'tier_two' | 'tier_three';

export interface ProviderProfile {
  id: string;
  slug: string;
  rank: number;
  name: string;
  featured: boolean;
  featured_order?: number;
  affiliate_url: string;
  promo_code?: string;
  launched_year?: number;
  min_monthly_price?: number;
  plans_summary: string;
  line_type_raw: string;
  line_category: NetworkLineKind;
  protocols_raw: string;
  protocols: string[];
  device_limit_type: string;
  client_support: string;
  refund_policy: string;
  data_updated_at: string;
  highlight_summary: string;
}

export interface SubscriptionPlan {
  id: string;
  brand_id: string;
  name: string;
  period: PlanCycle;
  price: number;
  currency: 'CNY';
  data_gb: number | null;
  data_period: QuotaResetMode;
  is_primary_monthly: boolean;
  note: string;
}

export interface EvaluatedProvider {
  brand: ProviderProfile;
  effectiveRank: number;
  plans: SubscriptionPlan[];
  primaryMonthlyPlan?: SubscriptionPlan;
  annualPlan?: SubscriptionPlan;
  oncePlan?: SubscriptionPlan;
  effectiveMonthlyPrice: number | null;
  effectiveUnitCostPerGb: number | null;
  lineScore: number;
  protocolScore: number;
  longevityScore: number;
  transparencyScore: number;
  compositeScore: number;
  tier: TierPlacement;
  tierLabel: string;
  supportsNonExpiring: boolean;
  supportsAnnualBudget: boolean;
  supportsHighTraffic: boolean;
  supportsTrojan: boolean;
  isVeteran: boolean;
}

export interface DimensionBoard {
  id: string;
  title: string;
  subtitle: string;
  metricHeader: string;
  items: {
    evaluated: EvaluatedProvider;
    metricValue: string;
  }[];
}

export interface ScenarioTopic {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  target_keywords: string[];
  summary: string;
  updated_at: string;
}

export interface ContentTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface ContentFaqItem {
  q: string;
  a: string;
}

export interface ContentSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: ContentTable;
}

export interface EditorialGuide {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  category: string;
  target_keywords: string[];
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ContentSection[];
  faqs?: ContentFaqItem[];
  updated_at: string;
}

export interface ClientApplication {
  id: string;
  slug: string;
  name: string;
  title: string;
  aliases: string[];
  platforms: string[];
  supported_protocols: string[];
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ContentSection[];
  faqs?: ContentFaqItem[];
  updated_at: string;
}

export interface TroubleshootingCase {
  id: string;
  slug: string;
  title: string;
  category: string;
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ContentSection[];
  faqs?: ContentFaqItem[];
  updated_at: string;
}

export interface TutorialWalkthrough {
  id: string;
  slug: string;
  title: string;
  client_slug: string;
  keyword_level: number;
  target_keywords: string[];
  difficulty: string;
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ContentSection[];
  faqs?: ContentFaqItem[];
  updated_at: string;
}

export interface BreadcrumbNode {
  label: string;
  href?: string;
}

export interface QuickJumpAnchor {
  label: string;
  href: string;
}

export type LdJsonObject = Record<string, unknown>;
