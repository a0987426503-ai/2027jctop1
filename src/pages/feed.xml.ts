import { gazetteSite } from '../lib/gazette-catalog.ts';
import {
  collectSingleSitemapEntries,
  escapeXml,
  toAbsoluteOriginUrl,
  toRfc822String,
} from '../lib/syndication-xml.ts';

export function GET() {
  const routes = collectSingleSitemapEntries();
  const baseOrigin = gazetteSite.base_url.replace(/\/$/, '');

  const itemsXml = routes
    .map((entry) => {
      const link = toAbsoluteOriginUrl(entry.path);
      const itemTitle =
        entry.path === '/'
          ? `${gazetteSite.site_name} — 2027 机场推荐首页总览`
          : `${gazetteSite.site_name} · 2027 机场推荐（${entry.path}）`;
      const pubDate = toRfc822String(entry.lastmod || gazetteSite.data_updated_at);
      return [
        '    <item>',
        `      <title>${escapeXml(itemTitle)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <description>${escapeXml(gazetteSite.site_tagline)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(gazetteSite.site_name)}</title>
    <link>${escapeXml(`${baseOrigin}/`)}</link>
    <atom:link href="${escapeXml(`${baseOrigin}/feed.xml`)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(gazetteSite.site_tagline)}</description>
    <language>zh-cn</language>
    <lastBuildDate>${toRfc822String(gazetteSite.data_updated_at)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
