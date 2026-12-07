import {
  buildCompareMatchups,
  clientApps,
  editorialGuides,
  gazetteSite,
  issueCases,
  providerProfiles,
  scenarioTopics,
  tutorialWalkthroughs,
} from './gazette-catalog.ts';
import { getPrimaryApexOrigin } from './apex-origin.ts';

export interface SitemapRouteEntry {
  path: string;
  lastmod: string;
  priority: string;
  changefreq: string;
}

export function escapeXml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function toAbsoluteOriginUrl(pathname: string): string {
  const origin = getPrimaryApexOrigin().replace(/\/$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${origin}${cleanPath}`;
}

export function toRfc822String(isoDate: string): string {
  const parsed = new Date(`${isoDate}T08:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? 'Fri, 01 Jan 2027 08:00:00 GMT'
    : parsed.toUTCString();
}

export function collectSingleSitemapEntries(): SitemapRouteEntry[] {
  const updated = gazetteSite.data_updated_at || '2027-01-01';
  const staticPaths: { path: string; priority: string; freq: string }[] = [
    { path: '/', priority: '1.0', freq: 'daily' },
    { path: '/providers/', priority: '0.9', freq: 'weekly' },
    { path: '/ranking/', priority: '0.9', freq: 'weekly' },
    { path: '/compare/', priority: '0.8', freq: 'weekly' },
    { path: '/recommend/', priority: '0.8', freq: 'weekly' },
    { path: '/tier-list/', priority: '0.8', freq: 'weekly' },
    { path: '/database/', priority: '0.8', freq: 'weekly' },
    { path: '/guides/', priority: '0.8', freq: 'weekly' },
    { path: '/clients/', priority: '0.8', freq: 'monthly' },
    { path: '/issues/', priority: '0.8', freq: 'monthly' },
    { path: '/methodology/', priority: '0.7', freq: 'monthly' },
    { path: '/about/', priority: '0.6', freq: 'monthly' },
    { path: '/changelog/', priority: '0.6', freq: 'monthly' },
    { path: '/disclaimer/', priority: '0.5', freq: 'yearly' },
    { path: '/search/', priority: '0.6', freq: 'weekly' },
  ];

  const entries: SitemapRouteEntry[] = staticPaths.map((s) => ({
    path: s.path,
    lastmod: updated,
    priority: s.priority,
    changefreq: s.freq,
  }));

  for (const b of providerProfiles) {
    entries.push({
      path: `/reviews/${b.slug}/`,
      lastmod: b.data_updated_at || updated,
      priority: '0.8',
      changefreq: 'weekly',
    });
  }
  for (const m of buildCompareMatchups()) {
    entries.push({
      path: `/compare/${m.pair}/`,
      lastmod: updated,
      priority: '0.7',
      changefreq: 'monthly',
    });
  }
  for (const t of scenarioTopics) {
    entries.push({
      path: `/recommend/${t.slug}/`,
      lastmod: t.updated_at || updated,
      priority: '0.8',
      changefreq: 'weekly',
    });
  }
  for (const g of editorialGuides) {
    entries.push({
      path: `/guides/${g.slug}/`,
      lastmod: g.updated_at || updated,
      priority: '0.8',
      changefreq: 'monthly',
    });
  }
  for (const tut of tutorialWalkthroughs) {
    entries.push({
      path: `/guides/${tut.slug}/`,
      lastmod: tut.updated_at || updated,
      priority: '0.8',
      changefreq: 'monthly',
    });
  }
  for (const c of clientApps) {
    entries.push({
      path: `/clients/${c.slug}/`,
      lastmod: c.updated_at || updated,
      priority: '0.7',
      changefreq: 'monthly',
    });
  }
  for (const iss of issueCases) {
    entries.push({
      path: `/issues/${iss.slug}/`,
      lastmod: iss.updated_at || updated,
      priority: '0.7',
      changefreq: 'monthly',
    });
  }

  return entries;
}

export function buildSingleSitemapResponse(entries: SitemapRouteEntry[]): Response {
  const urlNodes = entries
    .map((item) => {
      const loc = escapeXml(toAbsoluteOriginUrl(item.path));
      return [
        '  <url>',
        `    <loc>${loc}</loc>`,
        `    <lastmod>${escapeXml(item.lastmod)}</lastmod>`,
        `    <changefreq>${escapeXml(item.changefreq)}</changefreq>`,
        `    <priority>${escapeXml(item.priority)}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
