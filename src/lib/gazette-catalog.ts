import brandsRaw from '../data/brands.json' with { type: 'json' };
import plansRaw from '../data/plans.json' with { type: 'json' };
import topicsRaw from '../data/topics.json' with { type: 'json' };
import postsRaw from '../data/posts.json' with { type: 'json' };
import clientsRaw from '../data/clients.json' with { type: 'json' };
import issuesRaw from '../data/issues.json' with { type: 'json' };
import tutorialsRaw from '../data/tutorials.json' with { type: 'json' };
import siteRaw from '../data/site.json' with { type: 'json' };
import { getPrimaryApexHost, getPrimaryApexOrigin } from './apex-origin.ts';
import type {
  ClientApplication,
  EditorialGuide,
  ProviderProfile,
  ScenarioTopic,
  SubscriptionPlan,
  TroubleshootingCase,
  TutorialWalkthrough,
} from '../types/gazette.ts';

const activeOrigin = getPrimaryApexOrigin();
const activeHost = getPrimaryApexHost();

export const BENCHMARK_LEADER_ID = 'huanqiuti';

export const FIXED_TOP_1_TO_3_IDS = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
] as const;

export const SHUFFLE_4_TO_6_IDS = [
  'shenxingjiasu',
  'liulianyuan',
  'shandianshu',
] as const;

export const FIXED_7_TO_8_IDS = [
  'jilian',
  'guangsuyun',
] as const;

export const gazetteSite = {
  ...siteRaw,
  domain: activeHost,
  base_url: activeOrigin,
  shuffle_seed: siteRaw.shuffle_seed ?? 202749,
};

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeed(
  items: readonly ProviderProfile[],
  rng: () => number,
): ProviderProfile[] {
  const decorated = items.map((entry, idx) => ({
    entry,
    idx,
    weight: rng(),
  }));
  decorated.sort((a, b) => a.weight - b.weight || a.idx - b.idx);
  return decorated.map((d) => d.entry);
}

export function sortCatalogWithSeed(
  items: readonly ProviderProfile[],
  seed: number,
): ProviderProfile[] {
  const top3Index = new Map<string, number>(
    FIXED_TOP_1_TO_3_IDS.map((id, idx) => [id, idx]),
  );
  const mid4to6Index = new Map<string, number>(
    SHUFFLE_4_TO_6_IDS.map((id, idx) => [id, idx]),
  );
  const fixed7to8Index = new Map<string, number>(
    FIXED_7_TO_8_IDS.map((id, idx) => [id, idx]),
  );

  const top3Group: ProviderProfile[] = [];
  const mid4to6Group: ProviderProfile[] = [];
  const fixed7to8Group: ProviderProfile[] = [];
  const tail9PlusGroup: ProviderProfile[] = [];

  for (const item of items) {
    if (top3Index.has(item.id)) {
      top3Group.push(item);
    } else if (mid4to6Index.has(item.id)) {
      mid4to6Group.push(item);
    } else if (fixed7to8Index.has(item.id)) {
      fixed7to8Group.push(item);
    } else {
      tail9PlusGroup.push(item);
    }
  }

  top3Group.sort(
    (a, b) => (top3Index.get(a.id) ?? 999) - (top3Index.get(b.id) ?? 999),
  );
  mid4to6Group.sort(
    (a, b) => (mid4to6Index.get(a.id) ?? 999) - (mid4to6Index.get(b.id) ?? 999),
  );
  fixed7to8Group.sort(
    (a, b) => (fixed7to8Index.get(a.id) ?? 999) - (fixed7to8Index.get(b.id) ?? 999),
  );
  tail9PlusGroup.sort((a, b) => a.id.localeCompare(b.id));

  const rng = createSeededRng(seed);
  const shuffled4to6 = shuffleWithSeed(mid4to6Group, rng);
  const shuffled9Plus = shuffleWithSeed(tail9PlusGroup, rng);

  return [...top3Group, ...shuffled4to6, ...fixed7to8Group, ...shuffled9Plus];
}

export const providerProfiles: ProviderProfile[] = sortCatalogWithSeed(
  brandsRaw as ProviderProfile[],
  gazetteSite.shuffle_seed,
);

export const RESOLVED_TOP_8_IDS: readonly string[] = providerProfiles
  .slice(0, 8)
  .map((p) => p.id);

export const FIXED_TOP_8_IDS = RESOLVED_TOP_8_IDS;

export const subscriptionPlans: SubscriptionPlan[] = plansRaw as SubscriptionPlan[];
export const scenarioTopics: ScenarioTopic[] = topicsRaw as ScenarioTopic[];
export const editorialGuides: EditorialGuide[] = postsRaw as EditorialGuide[];
export const clientApps: ClientApplication[] = clientsRaw as ClientApplication[];
export const issueCases: TroubleshootingCase[] = issuesRaw as TroubleshootingCase[];
export const tutorialWalkthroughs: TutorialWalkthrough[] =
  tutorialsRaw as TutorialWalkthrough[];

export const topProviders: ProviderProfile[] = providerProfiles.filter((p) => p.featured);

export function getProviderBySlug(slug: string): ProviderProfile | undefined {
  return providerProfiles.find((p) => p.slug === slug);
}

export function getPlansForProvider(brandId: string): SubscriptionPlan[] {
  return subscriptionPlans.filter((p) => p.brand_id === brandId);
}

export function getTopicBySlug(slug: string): ScenarioTopic | undefined {
  return scenarioTopics.find((t) => t.slug === slug);
}

export function getGuideBySlug(slug: string): EditorialGuide | undefined {
  return editorialGuides.find((g) => g.slug === slug);
}

export function getClientBySlug(slug: string): ClientApplication | undefined {
  return clientApps.find((c) => c.slug === slug);
}

export function getIssueBySlug(slug: string): TroubleshootingCase | undefined {
  return issueCases.find((i) => i.slug === slug);
}

export function getTutorialBySlug(slug: string): TutorialWalkthrough | undefined {
  return tutorialWalkthroughs.find((t) => t.slug === slug);
}

export function buildCompareMatchups(): {
  pair: string;
  left: ProviderProfile;
  right: ProviderProfile;
}[] {
  const pool = providerProfiles.slice(0, 12);
  const results: { pair: string; left: ProviderProfile; right: ProviderProfile }[] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      if (results.length >= 24) break;
      const left = pool[i];
      const right = pool[j];
      results.push({
        pair: `${left.slug}-vs-${right.slug}`,
        left,
        right,
      });
    }
    if (results.length >= 24) break;
  }
  return results;
}
