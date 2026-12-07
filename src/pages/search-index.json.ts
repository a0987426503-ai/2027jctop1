import {
  clientApps,
  editorialGuides,
  issueCases,
  providerProfiles,
  scenarioTopics,
  tutorialWalkthroughs,
} from '../lib/gazette-catalog.ts';

export function GET() {
  const records = [
    ...providerProfiles.map((b) => ({
      type: 'provider',
      title: `${b.name} 2027 深度评测与套餐推荐`,
      url: `/reviews/${b.slug}/`,
      keywords: [b.name, b.line_type_raw, b.protocols_raw, b.promo_code ?? '']
        .filter(Boolean)
        .join(' '),
      summary: b.plans_summary,
    })),
    ...scenarioTopics.map((t) => ({
      type: 'topic',
      title: t.title,
      url: `/recommend/${t.slug}/`,
      keywords: t.target_keywords.join(' '),
      summary: t.summary,
    })),
    ...editorialGuides.map((g) => ({
      type: 'guide',
      title: g.title,
      url: `/guides/${g.slug}/`,
      keywords: g.target_keywords.join(' '),
      summary: g.summary,
    })),
    ...tutorialWalkthroughs.map((tut) => ({
      type: 'tutorial',
      title: tut.title,
      url: `/guides/${tut.slug}/`,
      keywords: tut.target_keywords.join(' '),
      summary: tut.summary,
    })),
    ...clientApps.map((c) => ({
      type: 'client',
      title: c.title,
      url: `/clients/${c.slug}/`,
      keywords: `${c.name} ${c.aliases.join(' ')} ${c.supported_protocols.join(' ')}`,
      summary: c.summary,
    })),
    ...issueCases.map((i) => ({
      type: 'issue',
      title: i.title,
      url: `/issues/${i.slug}/`,
      keywords: i.target_keywords.join(' '),
      summary: i.summary,
    })),
  ];

  return new Response(JSON.stringify(records), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
