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

export const FIXED_TOP_8_IDS = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
  'shenxingjiasu',
  'liulianyuan',
  'shandianshu',
  'guangnianti',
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

export function sortCatalogWithSeed(
  items: readonly ProviderProfile[],
  seed: number,
): ProviderProfile[] {
  const fixedIndex = new Map<string, number>(
    FIXED_TOP_8_IDS.map((id, idx) => [id, idx]),
  );
  const fixedGroup: ProviderProfile[] = [];
  const tailGroup: ProviderProfile[] = [];

  for (const item of items) {
    if (fixedIndex.has(item.id)) {
      fixedGroup.push(item);
    } else {
      tailGroup.push(item);
    }
  }

  fixedGroup.sort(
    (a, b) => (fixedIndex.get(a.id) ?? 999) - (fixedIndex.get(b.id) ?? 999),
  );

  const rng = createSeededRng(seed);
  const decoratedTail = tailGroup
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map((entry, idx) => ({
      entry,
      idx,
      weight: rng(),
    }));
  decoratedTail.sort((a, b) => a.weight - b.weight || a.idx - b.idx);

  return [...fixedGroup, ...decoratedTail.map((d) => d.entry)];
}

export const providerProfiles: ProviderProfile[] = sortCatalogWithSeed(
  brandsRaw as ProviderProfile[],
  gazetteSite.shuffle_seed,
);

export const subscriptionPlans: SubscriptionPlan[] = plansRaw as SubscriptionPlan[];
export const scenarioTopics: ScenarioTopic[] = topicsRaw as ScenarioTopic[];
export const editorialGuides: EditorialGuide[] = postsRaw as EditorialGuide[];
export const clientApps: ClientApplication[] = clientsRaw as ClientApplication[];
export const issueCases: TroubleshootingCase[] = issuesRaw as TroubleshootingCase[];
export const tutorialWalkthroughs: TutorialWalkthrough[] =
  tutorialsRaw as TutorialWalkthrough[];

export const topProviders: ProviderProfile[] = providerProfiles
  .filter((p) => p.featured)
  .sort((a, b) => (a.featured_order ?? a.rank) - (b.featured_order ?? b.rank));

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
