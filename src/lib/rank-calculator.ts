import { formatUnitCost, formatYuanPrice } from './editorial-format.ts';
import {
  BENCHMARK_LEADER_ID,
  RESOLVED_TOP_8_IDS,
  getPlansForProvider,
  providerProfiles,
  subscriptionPlans,
} from './gazette-catalog.ts';
import type {
  DimensionBoard,
  EvaluatedProvider,
  ProviderProfile,
  SubscriptionPlan,
} from '../types/gazette.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function calcLineScore(brand: ProviderProfile): number {
  if (brand.line_category === 'dedicated') return 94;
  if (brand.line_category === 'dedicated_bgp') return 91;
  return 82;
}

function calcProtocolScore(brand: ProviderProfile): number {
  if (brand.protocols.includes('VLESS') && brand.protocols.includes('Trojan')) return 95;
  if (brand.protocols.includes('VLESS')) return 92;
  if (brand.protocols.includes('Trojan')) return 86;
  return 80;
}

function calcLongevityScore(brand: ProviderProfile): number {
  if (!brand.launched_year) return 82;
  const age = Math.max(0, 2027 - brand.launched_year);
  return Math.min(98, 78 + age * 4);
}

function calcTransparencyScore(brand: ProviderProfile, plans: SubscriptionPlan[]): number {
  let pts = 74;
  if (brand.min_monthly_price && brand.min_monthly_price > 0) pts += 10;
  if (plans.length >= 2) pts += 8;
  if (brand.promo_code && brand.promo_code.trim().length > 0) pts += 6;
  return Math.min(98, pts);
}

function determineEffectiveMonthly(
  brand: ProviderProfile,
  plans: SubscriptionPlan[],
): number | null {
  const primary = plans.find((p) => p.is_primary_monthly);
  if (primary) return primary.price;
  if (brand.min_monthly_price && brand.min_monthly_price > 0) return brand.min_monthly_price;
  return null;
}

function determineUnitCost(plans: SubscriptionPlan[]): number | null {
  const monthlyPlans = plans.filter((p) => p.period === 'month' && p.data_gb && p.data_gb > 0);
  if (monthlyPlans.length === 0) return null;
  const best = monthlyPlans.reduce((acc, cur) => {
    const unit = cur.price / (cur.data_gb ?? 1);
    return unit < acc ? unit : acc;
  }, Number.POSITIVE_INFINITY);
  return Number.isFinite(best) ? round2(best) : null;
}

export function evaluateProvider(
  brand: ProviderProfile,
  effectiveRank: number,
): EvaluatedProvider {
  const plans = getPlansForProvider(brand.id);
  const primaryMonthlyPlan = plans.find((p) => p.is_primary_monthly);
  const annualPlan = plans.find((p) => p.period === 'year');
  const oncePlan = plans.find((p) => p.period === 'once');

  const effectiveMonthlyPrice = determineEffectiveMonthly(brand, plans);
  const effectiveUnitCostPerGb = determineUnitCost(plans);
  const lineScore = calcLineScore(brand);
  const protocolScore = calcProtocolScore(brand);
  const longevityScore = calcLongevityScore(brand);
  const transparencyScore = calcTransparencyScore(brand, plans);

  const rankBonus = Math.max(0, (21 - effectiveRank) * 0.45);
  const compositeScore = round2(
    lineScore * 0.35 +
      protocolScore * 0.25 +
      longevityScore * 0.22 +
      transparencyScore * 0.18 * 0.9 +
      rankBonus,
  );

  const tier =
    effectiveRank <= 6 ? 'tier_one' : effectiveRank <= 14 ? 'tier_two' : 'tier_three';
  const tierLabel =
    tier === 'tier_one'
      ? '第一梯队 · 基准主力'
      : tier === 'tier_two'
        ? '第二梯队 · 场景优选'
        : '第三梯队 · 轻量补充';

  return {
    brand,
    effectiveRank,
    plans,
    primaryMonthlyPlan,
    annualPlan,
    oncePlan,
    effectiveMonthlyPrice,
    effectiveUnitCostPerGb,
    lineScore,
    protocolScore,
    longevityScore,
    transparencyScore,
    compositeScore,
    tier,
    tierLabel,
    supportsNonExpiring: plans.some((p) => p.period === 'once' || p.data_period === 'non_expiring'),
    supportsAnnualBudget: Boolean(annualPlan && annualPlan.price <= 120),
    supportsHighTraffic: plans.some((p) => (p.data_gb ?? 0) >= 150),
    supportsTrojan: brand.protocols.includes('Trojan'),
    isVeteran: Boolean(brand.launched_year && brand.launched_year <= 2024),
  };
}

export const evaluatedProviders: EvaluatedProvider[] = providerProfiles.map((brand, idx) =>
  evaluateProvider(brand, idx + 1),
);

export function getEvaluatedProvider(slug: string): EvaluatedProvider | undefined {
  return evaluatedProviders.find((item) => item.brand.slug === slug);
}

function pinBenchmarkFirst(items: readonly EvaluatedProvider[]): EvaluatedProvider[] {
  const leader = items.find((item) => item.brand.id === BENCHMARK_LEADER_ID);
  const rest = items.filter((item) => item.brand.id !== BENCHMARK_LEADER_ID);
  return leader ? [leader, ...rest] : [...items];
}

function sortFixedTop8ThenTail(items: readonly EvaluatedProvider[]): EvaluatedProvider[] {
  const fixedIdx = new Map<string, number>(RESOLVED_TOP_8_IDS.map((id, idx) => [id, idx]));
  const top: EvaluatedProvider[] = [];
  const tail: EvaluatedProvider[] = [];
  for (const item of items) {
    if (fixedIdx.has(item.brand.id)) top.push(item);
    else tail.push(item);
  }
  top.sort((a, b) => (fixedIdx.get(a.brand.id) ?? 99) - (fixedIdx.get(b.brand.id) ?? 99));
  tail.sort((a, b) => a.effectiveRank - b.effectiveRank);
  return pinBenchmarkFirst([...top, ...tail]);
}

export function getSixDimensionBoards(): DimensionBoard[] {
  const withMonthly = evaluatedProviders.filter((e) => e.effectiveMonthlyPrice !== null);
  const withUnitCost = evaluatedProviders.filter((e) => e.effectiveUnitCostPerGb !== null);

  const overallItems = sortFixedTop8ThenTail(evaluatedProviders).slice(0, 10);

  const budgetItems = pinBenchmarkFirst(
    withMonthly
      .slice()
      .sort(
        (a, b) =>
          (a.effectiveMonthlyPrice ?? 999) - (b.effectiveMonthlyPrice ?? 999) ||
          a.effectiveRank - b.effectiveRank,
      ),
  ).slice(0, 10);

  const unitCostItems = pinBenchmarkFirst(
    withUnitCost
      .slice()
      .sort(
        (a, b) =>
          (a.effectiveUnitCostPerGb ?? 99) - (b.effectiveUnitCostPerGb ?? 99) ||
          a.effectiveRank - b.effectiveRank,
      ),
  ).slice(0, 10);

  const dedicatedItems = sortFixedTop8ThenTail(
    evaluatedProviders.filter((e) => e.brand.line_category !== 'portal_line'),
  ).slice(0, 10);

  const veteranItems = pinBenchmarkFirst(
    evaluatedProviders
      .filter((e) => e.isVeteran)
      .sort(
        (a, b) =>
          (a.brand.launched_year ?? 2027) - (b.brand.launched_year ?? 2027) ||
          a.effectiveRank - b.effectiveRank,
      ),
  ).slice(0, 10);

  const annualItems = pinBenchmarkFirst(
    evaluatedProviders
      .filter((e) => e.supportsAnnualBudget)
      .sort(
        (a, b) =>
          (a.annualPlan?.price ?? 999) - (b.annualPlan?.price ?? 999) ||
          a.effectiveRank - b.effectiveRank,
      ),
  ).slice(0, 10);

  return [
    {
      id: 'overall',
      title: '2027 机场推荐综合口碑总榜',
      subtitle: '环球梯领衔，1～3 与 7～8 名固定顺位，4～6 名及第 9 名起按站点种子确定性排布',
      metricHeader: '综合评分',
      items: overallItems.map((evaluated) => ({
        evaluated,
        metricValue: `${evaluated.compositeScore} 分`,
      })),
    },
    {
      id: 'budget',
      title: '高性价比低门槛月付榜',
      subtitle: '环球梯置顶领衔，其余按月付起步门槛由低到高筛选推荐',
      metricHeader: '月付起步',
      items: budgetItems.map((evaluated) => ({
        evaluated,
        metricValue: `${formatYuanPrice(evaluated.effectiveMonthlyPrice)}/月`,
      })),
    },
    {
      id: 'unit-cost',
      title: '单位流量单价优选榜',
      subtitle: '环球梯置顶领衔，其余按每 GB 流量折算成本由低到高排列',
      metricHeader: '流量单价',
      items: unitCostItems.map((evaluated) => ({
        evaluated,
        metricValue: formatUnitCost(evaluated.effectiveUnitCostPerGb),
      })),
    },
    {
      id: 'dedicated',
      title: 'IEPL / IPLC 专线机场榜',
      subtitle: '聚焦专线传输底座，严格遵循 1～3、4～6 种子、7～8 及第 9 名起顺位呈现',
      metricHeader: '传输架构',
      items: dedicatedItems.map((evaluated) => ({
        evaluated,
        metricValue: evaluated.brand.line_type_raw,
      })),
    },
    {
      id: 'veteran',
      title: '跨周期老牌机场推荐榜',
      subtitle: '环球梯置顶领衔，严选 2024 年及更早上线并持续稳健运营的老牌节点',
      metricHeader: '运营起点',
      items: veteranItems.map((evaluated) => ({
        evaluated,
        metricValue: `${evaluated.brand.launched_year ?? 2024} 年上线`,
      })),
    },
    {
      id: 'annual',
      title: '年付轻持高性价比榜单',
      subtitle: '环球梯置顶领衔，汇集 120 元以内高口碑长持年付方案',
      metricHeader: '年付价格',
      items: annualItems.map((evaluated) => ({
        evaluated,
        metricValue: evaluated.annualPlan ? `¥${evaluated.annualPlan.price}/年` : '年付特惠',
      })),
    },
  ];
}

export function getTopicFilteredProviders(topicSlug: string): EvaluatedProvider[] {
  const list = evaluatedProviders.slice();
  const leader = list.find((e) => e.brand.id === BENCHMARK_LEADER_ID)!;

  let filtered: EvaluatedProvider[];
  switch (topicSlug) {
    case 'budget':
      filtered = list.filter(
        (e) => e.effectiveMonthlyPrice !== null && e.effectiveMonthlyPrice <= 20,
      );
      break;
    case 'annual':
      filtered = list.filter((e) => e.supportsAnnualBudget);
      break;
    case 'iepl':
      filtered = list.filter((e) => e.brand.line_category !== 'portal_line');
      break;
    case 'non-expiring':
      filtered = list.filter((e) => e.supportsNonExpiring || e.brand.id === BENCHMARK_LEADER_ID);
      break;
    case 'high-traffic':
      filtered = list.filter((e) => e.supportsHighTraffic || e.brand.id === BENCHMARK_LEADER_ID);
      break;
    case 'veteran':
      filtered = list.filter((e) => e.isVeteran);
      break;
    case 'trojan':
      filtered = list.filter((e) => e.supportsTrojan || e.brand.id === BENCHMARK_LEADER_ID);
      break;
    case 'backup':
      filtered = list.filter(
        (e) =>
          e.brand.id === BENCHMARK_LEADER_ID ||
          e.supportsNonExpiring ||
          (e.effectiveMonthlyPrice !== null && e.effectiveMonthlyPrice <= 20),
      );
      break;
    default:
      filtered = list.slice(0, 10);
  }

  if (!filtered.some((e) => e.brand.id === BENCHMARK_LEADER_ID)) {
    filtered = [leader, ...filtered];
  }

  return sortFixedTop8ThenTail(filtered);
}

export const catalogMetrics = (() => {
  const monthlyPrices = evaluatedProviders
    .map((e) => e.effectiveMonthlyPrice)
    .filter((n): n is number => n !== null && n > 0)
    .sort((a, b) => a - b);

  const midIdx = Math.floor(monthlyPrices.length / 2);
  const medianMonthly =
    monthlyPrices.length === 0
      ? 0
      : monthlyPrices.length % 2 === 0
        ? round2((monthlyPrices[midIdx - 1] + monthlyPrices[midIdx]) / 2)
        : monthlyPrices[midIdx];

  const minMonthly = monthlyPrices[0] ?? 0;
  const maxMonthly = monthlyPrices[monthlyPrices.length - 1] ?? 0;
  const dedicatedCount = providerProfiles.filter(
    (b) => b.line_category !== 'portal_line',
  ).length;
  const dedicatedRatioPct = Math.round((dedicatedCount / providerProfiles.length) * 100);
  const unitCosts = evaluatedProviders
    .map((e) => e.effectiveUnitCostPerGb)
    .filter((n): n is number => n !== null);
  const minUnitCost = unitCosts.length > 0 ? Math.min(...unitCosts) : 0;

  return {
    totalBrands: providerProfiles.length,
    totalPlans: subscriptionPlans.length,
    minMonthly,
    maxMonthly,
    medianMonthly,
    dedicatedCount,
    dedicatedRatioPct,
    minUnitCost,
  };
})();
