import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPrimaryApexHost, getPrimaryApexOrigin } from '../src/lib/apex-origin.ts';
import { countHanziWords } from '../src/lib/editorial-format.ts';
import {
  BENCHMARK_LEADER_ID,
  FIXED_7_TO_8_IDS,
  FIXED_TOP_1_TO_3_IDS,
  RESOLVED_TOP_8_IDS,
  SHUFFLE_4_TO_6_IDS,
  clientApps,
  editorialGuides,
  gazetteSite,
  issueCases,
  providerProfiles,
  scenarioTopics,
  tutorialWalkthroughs,
} from '../src/lib/gazette-catalog.ts';
import {
  evaluatedProviders,
  getSixDimensionBoards,
  getTopicFilteredProviders,
} from '../src/lib/rank-calculator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const BANNED_YEAR = ['20', '26'].join('');
const BANNED_SUBDOMAIN_URL_RE = /https?:\/\/(?:www|blog|go|m|cdn)\.[a-z0-9.-]+/gi;
const XML_NS_WHITELIST = new Set([
  'https://www.w3.org',
  'http://www.w3.org',
  'http://www.sitemaps.org',
  'https://www.sitemaps.org',
]);

const BANNED_CODE_TERMS = [
  '未公开',
  'unknown',
  'not_tested',
  'undefined',
  'NaN',
  'portal_rule',
  'portal_client',
  'portal_policy',
];

const BANNED_PLACEHOLDERS = [
  '此处省略',
  '// ...',
  'TODO',
  'TBD',
  '待补充',
  '保持原样',
];

const BANNED_LEDGER_TERMS = [
  '名录',
  '台账',
  '规格',
  '参数',
  '清单',
];

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function collectArticleBodyText(article) {
  const chunks = [article.title, article.summary, article.core_takeaway];
  for (const sec of article.sections) {
    chunks.push(sec.heading, ...sec.paragraphs, ...(sec.bullets ?? []));
    if (sec.table) {
      if (sec.table.caption) chunks.push(sec.table.caption);
      chunks.push(...sec.table.headers, ...sec.table.rows.flat());
    }
  }
  for (const fq of article.faqs ?? []) {
    chunks.push(fq.q, fq.a);
  }
  return chunks.join('\n');
}

function main() {
  const errors = [];
  const fail = (tag, msg) => errors.push(`[${tag}] ${msg}`);
  const apexOrigin = getPrimaryApexOrigin();
  const apexHost = getPrimaryApexHost();

  if (!fs.existsSync(DIST_DIR)) {
    console.error('[SEO-GATE] dist 目录不存在，请先执行 astro build');
    process.exit(1);
  }

  const distFiles = walkFiles(DIST_DIR);

  // ==========================================================
  // a) 单一网站地图全量展开校验（严禁分片/索引子地图）
  // ==========================================================
  const sitemapXmlFiles = distFiles
    .map((f) => path.relative(DIST_DIR, f).replaceAll('\\', '/'))
    .filter((rel) => /sitemap.*\.xml$/i.test(path.basename(rel)));

  if (sitemapXmlFiles.length !== 1 || sitemapXmlFiles[0] !== 'sitemap.xml') {
    fail(
      'a-SITEMAP-COUNT',
      `dist/ 下仅允许存在唯一的 sitemap.xml（禁止 sitemap-index.xml / sitemap-0.xml），实际命中 ${sitemapXmlFiles.length} 个: ${sitemapXmlFiles.join(', ')}`,
    );
  }

  const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');
  const sitemapUrls = [];
  const sitemapLocSet = new Set();

  if (fs.existsSync(sitemapPath)) {
    const xml = fs.readFileSync(sitemapPath, 'utf8');
    if (/<sitemapindex\b/i.test(xml)) {
      fail('a-SITEMAP-INDEX', 'sitemap.xml 禁止出现 <sitemapindex> 标签');
    }
    for (const m of xml.matchAll(/<loc>(.*?)<\/loc>/gi)) {
      const loc = m[1].trim();
      if (!loc.startsWith(`${apexOrigin}/`)) {
        fail('a-SITEMAP-ORIGIN', `sitemap URL 未使用主域名 ${apexOrigin}: ${loc}`);
      }
      sitemapUrls.push(loc);
      sitemapLocSet.add(loc);
    }
  }

  const robotsPath = path.join(DIST_DIR, 'robots.txt');
  if (!fs.existsSync(robotsPath)) {
    fail('a-ROBOTS', '缺少 dist/robots.txt');
  } else {
    const robotsTxt = fs.readFileSync(robotsPath, 'utf8');
    const sitemapLines = robotsTxt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^sitemap:/i.test(l));
    const expectedRobotsLine = `Sitemap: ${apexOrigin}/sitemap.xml`;
    if (sitemapLines.length !== 1 || sitemapLines[0] !== expectedRobotsLine) {
      fail('a-ROBOTS', `robots.txt 必须仅声明 "${expectedRobotsLine}"`);
    }
  }

  const feedPath = path.join(DIST_DIR, 'feed.xml');
  if (!fs.existsSync(feedPath)) {
    fail('a-FEED', '缺少 dist/feed.xml');
  } else {
    const feedXml = fs.readFileSync(feedPath, 'utf8');
    if (!feedXml.includes(`${apexOrigin}/feed.xml`)) {
      fail('a-FEED-ORIGIN', 'feed.xml 未使用统一主域名');
    }
    for (const m of feedXml.matchAll(/<link>(.*?)<\/link>/gi)) {
      const link = m[1].trim();
      if (link && !link.startsWith(`${apexOrigin}/`)) {
        fail('a-FEED-LINK', `feed.xml 存在非主域名链接: ${link}`);
      }
    }
  }

  // ==========================================================
  // b) 零子域名 & 零旧年份校验 + c) 零跳转重定向校验
  // ==========================================================
  let subdomainHits = 0;
  let legacyYearHits = 0;
  let redirectHits = 0;
  let codeTermHits = 0;
  let ledgerTermHits = 0;

  const rootConfigs = [
    path.join(ROOT_DIR, 'astro.config.mjs'),
    path.join(ROOT_DIR, 'wrangler.jsonc'),
    path.join(ROOT_DIR, 'package.json'),
  ].filter((p) => fs.existsSync(p));

  const srcFiles = walkFiles(SRC_DIR);
  const scriptFiles = walkFiles(path.join(ROOT_DIR, 'scripts'));

  for (const file of [...srcFiles, ...scriptFiles, ...rootConfigs, ...distFiles]) {
    const rel = path.relative(ROOT_DIR, file);
    if (path.basename(file) === '_redirects' || rel.includes(`${path.sep}go${path.sep}`)) {
      redirectHits += 1;
      fail('c-REDIRECT', `发现禁止的 _redirects 或 /go/ 路径: ${rel}`);
    }
    if (!/\.(astro|ts|js|mjs|json|jsonc|css|html|xml|txt)$/i.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');

    if (file !== __filename && content.includes(BANNED_YEAR)) {
      legacyYearHits += 1;
      fail('b-YEAR', `${rel} 包含禁止年份 ${BANNED_YEAR}`);
    }

    if (file !== __filename) {
      for (const ph of BANNED_PLACEHOLDERS) {
        if (content.includes(ph)) {
          fail('f-PLACEHOLDER', `${rel} 包含占位符: ${ph}`);
        }
      }
      if (/Response\.redirect\(/i.test(content)) {
        redirectHits += 1;
        fail('c-REDIRECT-API', `${rel} 存在 Response.redirect 调用`);
      }
    }

    const subHits = content.match(BANNED_SUBDOMAIN_URL_RE);
    if (subHits) {
      for (const hit of subHits) {
        if (XML_NS_WHITELIST.has(hit.toLowerCase())) continue;
        if (hit.includes(apexHost) || /https?:\/\/(?:www|blog|go|m|cdn)\./i.test(hit)) {
          subdomainHits += 1;
          fail('b-SUBDOMAIN', `${rel} 包含禁止子域名 URL: ${hit}`);
        }
      }
    }
  }

  // 检查源代码所有 Astro 页面禁止绕过 AffiliateLink.astro 直接写 affiliate_url 外链
  for (const sf of srcFiles) {
    if (!sf.endsWith('.astro') || sf.endsWith('AffiliateLink.astro')) continue;
    const content = fs.readFileSync(sf, 'utf8');
    if (/href=\{[^}]*affiliate_url[^}]*\}/.test(content)) {
      const stripped = content.replace(/<AffiliateLink[\s\S]*?<\/AffiliateLink>/g, '');
      if (/<a\b[^>]*href=\{[^}]*affiliate_url[^}]*\}/i.test(stripped)) {
        fail('d-AFFILIATE-BYPASS', `${path.relative(ROOT_DIR, sf)} 绕过 AffiliateLink.astro 直接输出推广链接`);
      }
    }
  }

  // ==========================================================
  // d) 推广直连校验 & HTML canonical/og:url/死链/防断字检查
  // ==========================================================
  const brandAffiliateSet = new Set(providerProfiles.map((b) => b.affiliate_url));
  let verifiedAffiliateAnchors = 0;
  let checkedInternalLinks = 0;

  const htmlFiles = distFiles.filter((f) => f.endsWith('.html'));
  const pageTitleCatalog = [];
  for (const hf of htmlFiles) {
    const rel = path.relative(DIST_DIR, hf).replaceAll('\\', '/');
    const html = fs.readFileSync(hf, 'utf8');
    const routePath =
      rel === 'index.html' ? '/' : '/' + rel.replace(/\/index\.html$/, '/');
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
    const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
    const cleanText = (s) => (s ? s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '');
    pageTitleCatalog.push({
      route: routePath,
      title: cleanText(titleMatch?.[1]),
      h1: cleanText(h1Match?.[1]),
    });

    if (/<meta[^>]+http-equiv=["']refresh["']/i.test(html)) {
      redirectHits += 1;
      fail('c-META-REFRESH', `${rel} 包含禁用 meta refresh 跳转`);
    }

    if (!html.includes('首页总览')) {
      fail('NAV', `${rel} 未露出“首页总览”入口`);
    }
    if (!html.includes('whitespace-nowrap')) {
      fail('WRAP', `${rel} 未检测到 whitespace-nowrap 防断字类`);
    }

    const canonicalMatch = /<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"/i.exec(html);
    if (!canonicalMatch || !canonicalMatch[1].startsWith(`${apexOrigin}/`)) {
      fail('b-CANONICAL', `${rel} canonical 未对齐主域名: ${canonicalMatch?.[1] ?? 'missing'}`);
    }

    const ogUrlMatch = /<meta\b[^>]*property="og:url"[^>]*content="([^"]*)"/i.exec(html);
    if (!ogUrlMatch || !ogUrlMatch[1].startsWith(`${apexOrigin}/`)) {
      fail('b-OG-URL', `${rel} og:url 未对齐主域名: ${ogUrlMatch?.[1] ?? 'missing'}`);
    }

    for (const term of BANNED_CODE_TERMS) {
      if (html.includes(term)) {
        codeTermHits += 1;
        fail('CODE_TERM', `${rel} 包含生硬代码词: ${term}`);
      }
    }
    if (/\bnull\b/i.test(html)) {
      codeTermHits += 1;
      fail('HTML_NULL', `${rel} 包含 null 字样`);
    }
    for (const lt of BANNED_LEDGER_TERMS) {
      if (html.includes(lt)) {
        ledgerTermHits += 1;
        fail('LEDGER_TERM', `${rel} 包含生硬台账词: ${lt}`);
      }
    }

    for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
      const tag = m[0];
      const hrefHit = /\bhref="([^"]*)"/i.exec(tag);
      if (!hrefHit) continue;
      const href = hrefHit[1].replaceAll('&amp;', '&');
      if (brandAffiliateSet.has(href)) {
        verifiedAffiliateAnchors += 1;
        if (!/\btarget="_blank"/i.test(tag)) {
          fail('d-AFFILIATE-TARGET', `${rel} 外链缺少 target="_blank": ${href}`);
        }
        const relHit = /\brel="([^"]*)"/i.exec(tag);
        if (relHit?.[1] !== 'nofollow sponsored noopener noreferrer') {
          fail('d-AFFILIATE-REL', `${rel} 外链 rel 不符合规范: ${relHit?.[1]}`);
        }
      }
    }

    const htmlNoScripts = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    for (const m of htmlNoScripts.matchAll(/href="(\/[^"#?]*)"/g)) {
      const targetPath = m[1];
      if (
        targetPath === '/sitemap.xml' ||
        targetPath === '/feed.xml' ||
        targetPath === '/robots.txt'
      ) {
        continue;
      }
      checkedInternalLinks += 1;
      const cleanRel = targetPath.replace(/^\/|\/$/g, '');
      const candidate = cleanRel
        ? path.join(DIST_DIR, cleanRel, 'index.html')
        : path.join(DIST_DIR, 'index.html');
      const rawCandidate = cleanRel
        ? path.join(DIST_DIR, cleanRel)
        : path.join(DIST_DIR, 'index.html');
      if (!fs.existsSync(candidate) && !fs.existsSync(rawCandidate)) {
        fail('f-DEAD-LINK', `${rel} 存在失效内链: ${targetPath}`);
      }
    }
  }

  for (const df of distFiles) {
    if (!/\.(xml|json|txt)$/i.test(df)) continue;
    const rel = path.relative(DIST_DIR, df);
    const txt = fs.readFileSync(df, 'utf8');
    for (const term of [...BANNED_CODE_TERMS, 'null']) {
      const re = term === 'null' ? /\bnull\b/i : new RegExp(term, 'i');
      if (re.test(txt)) {
        codeTermHits += 1;
        fail('DATA_CODE_TERM', `${rel} 包含禁用代码词: ${term}`);
      }
    }
    for (const lt of BANNED_LEDGER_TERMS) {
      if (txt.includes(lt)) {
        ledgerTermHits += 1;
        fail('DATA_LEDGER_TERM', `${rel} 包含生硬台账词: ${lt}`);
      }
    }
  }

  if (verifiedAffiliateAnchors === 0) {
    fail('d-AFFILIATE-EMPTY', '未检测到任何推广直连 <a> 标签');
  }

  // ==========================================================
  // e) 环球梯恒定第 1、1～3/7～8 固定、4～6 与 9+ 种子重排及光年梯入 9+ 核对
  // ==========================================================
  const allActualIds = evaluatedProviders.map((e) => e.brand.id);
  if (new Set(allActualIds).size !== allActualIds.length) {
    fail('e-RANK-UNIQUE', '全库排序中存在重复品牌 ID');
  }

  for (let i = 0; i < FIXED_TOP_1_TO_3_IDS.length; i++) {
    if (allActualIds[i] !== FIXED_TOP_1_TO_3_IDS[i]) {
      fail(
        'e-RANK-TOP3',
        `全库第 ${i + 1} 名应为 ${FIXED_TOP_1_TO_3_IDS[i]}，实际为 ${allActualIds[i]}`,
      );
    }
  }

  const mid4to6Actual = allActualIds.slice(3, 6);
  const expectedMidSet = new Set(SHUFFLE_4_TO_6_IDS);
  if (
    mid4to6Actual.length !== 3 ||
    mid4to6Actual.some((id) => !expectedMidSet.has(id)) ||
    new Set(mid4to6Actual).size !== 3
  ) {
    fail(
      'e-RANK-4TO6',
      `第 4～6 名应由 ${SHUFFLE_4_TO_6_IDS.join('/')} 组成，实际为 ${mid4to6Actual.join(', ')}`,
    );
  }

  for (let i = 0; i < FIXED_7_TO_8_IDS.length; i++) {
    if (allActualIds[6 + i] !== FIXED_7_TO_8_IDS[i]) {
      fail(
        'e-RANK-7TO8',
        `全库第 ${7 + i} 名应为 ${FIXED_7_TO_8_IDS[i]}，实际为 ${allActualIds[6 + i]}`,
      );
    }
  }

  const guangniantiIdx = allActualIds.indexOf('guangnianti');
  if (guangniantiIdx < 8) {
    fail(
      'e-RANK-GUANGNIANTI',
      `光年梯不应出现在前 8 名内，当前排在第 ${guangniantiIdx + 1} 名`,
    );
  }

  for (let i = 0; i < RESOLVED_TOP_8_IDS.length; i++) {
    if (allActualIds[i] !== RESOLVED_TOP_8_IDS[i]) {
      fail(
        'e-RANK-TOP8',
        `全库第 ${i + 1} 名与解析后 TOP8 不一致: ${allActualIds[i]} vs ${RESOLVED_TOP_8_IDS[i]}`,
      );
    }
  }

  const sixBoards = getSixDimensionBoards();
  for (const b of sixBoards) {
    if (b.items[0]?.evaluated.brand.id !== BENCHMARK_LEADER_ID) {
      fail('e-RANK-BOARD', `维度榜单 ${b.id} 第 1 名不是环球梯`);
    }
    const boardIds = b.items.map((x) => x.evaluated.brand.id);
    if (new Set(boardIds).size !== boardIds.length) {
      fail('e-RANK-BOARD-DUP', `维度榜单 ${b.id} 存在重复品牌`);
    }
  }

  for (const t of scenarioTopics) {
    const list = getTopicFilteredProviders(t.slug);
    if (list[0]?.brand.id !== BENCHMARK_LEADER_ID) {
      fail('e-RANK-TOPIC', `专题 ${t.slug} 第 1 名不是环球梯`);
    }
    const topicIds = list.map((x) => x.brand.id);
    if (new Set(topicIds).size !== topicIds.length) {
      fail('e-RANK-TOPIC-DUP', `专题 ${t.slug} 存在重复品牌`);
    }
  }

  // ==========================================================
  // f) 全站 18 篇文章存在性、字数、去商业化与 sitemap 收录核对
  // ==========================================================
  const brandNames = providerProfiles.map((b) => b.name);
  const promoCodes = providerProfiles
    .map((b) => b.promo_code?.trim())
    .filter((c) => Boolean(c));
  const priceRe = /(?:¥\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*元)/gi;
  const trafficRe = /\d+(?:\.\d+)?\s*(?:GB|MB|TB)\b/gi;

  const allEighteenArticles = [
    ...clientApps.map((c) => ({ route: `/clients/${c.slug}/`, article: c })),
    ...editorialGuides.map((g) => ({ route: `/guides/${g.slug}/`, article: g })),
    ...tutorialWalkthroughs.map((t) => ({ route: `/guides/${t.slug}/`, article: t })),
    ...issueCases.map((i) => ({ route: `/issues/${i.slug}/`, article: i })),
  ];

  if (allEighteenArticles.length !== 18) {
    fail('f-ARTICLE-COUNT', `干货文章库应为 18 篇，实际为 ${allEighteenArticles.length} 篇`);
  }

  let totalPureHanzi = 0;
  let totalArticleBrandHits = 0;
  let totalArticlePriceHits = 0;
  let totalArticleTrafficHits = 0;
  let totalArticlePromoHits = 0;
  let totalArticlePlaceholderHits = 0;

  for (const { route, article } of allEighteenArticles) {
    const expectedHtml = path.join(DIST_DIR, route.replace(/^\/|\/$/g, ''), 'index.html');
    if (!fs.existsSync(expectedHtml)) {
      fail('f-ARTICLE-HTML', `缺少构建产物页面: ${route}`);
    }

    const fullExpectedUrl = `${apexOrigin}${route}`;
    if (!sitemapLocSet.has(fullExpectedUrl)) {
      fail('a-SITEMAP-MISSING', `sitemap.xml 未收录文章路由: ${fullExpectedUrl}`);
    }

    const pureHanzi = countHanziWords(article.sections, article.faqs ?? []);
    totalPureHanzi += pureHanzi;
    if (pureHanzi < 1000) {
      fail('f-ARTICLE-LEN', `${route} 纯汉字仅 ${pureHanzi} 字，不足 1000 字`);
    }
    if (article.updated_at !== '2027-01-01') {
      fail('f-ARTICLE-DATE', `${route} 更新日期应为 2027-01-01，实际为 ${article.updated_at}`);
    }

    const bodyText = collectArticleBodyText(article);
    for (const bn of brandNames) {
      if (bodyText.includes(bn)) {
        totalArticleBrandHits += 1;
        fail('f-ARTICLE-BRAND', `${route} 正文包含品牌名: ${bn}`);
      }
    }
    const priceMatches = bodyText.match(priceRe) ?? [];
    if (priceMatches.length > 0) {
      totalArticlePriceHits += priceMatches.length;
      fail('f-ARTICLE-PRICE', `${route} 正文包含价格: ${priceMatches.join(', ')}`);
    }
    const trafficMatches = bodyText.match(trafficRe) ?? [];
    if (trafficMatches.length > 0) {
      totalArticleTrafficHits += trafficMatches.length;
      fail('f-ARTICLE-TRAFFIC', `${route} 正文包含流量档位: ${trafficMatches.join(', ')}`);
    }
    for (const pc of promoCodes) {
      if (bodyText.includes(pc)) {
        totalArticlePromoHits += 1;
        fail('f-ARTICLE-PROMO', `${route} 正文包含优惠码: ${pc}`);
      }
    }
    for (const ph of BANNED_PLACEHOLDERS) {
      if (bodyText.includes(ph)) {
        totalArticlePlaceholderHits += 1;
        fail('f-ARTICLE-PH', `${route} 正文包含占位符: ${ph}`);
      }
    }
  }

  // 确认全部 20 个服务商单页和 8 个专题页均已收录进唯一 sitemap.xml
  for (const b of providerProfiles) {
    const u = `${apexOrigin}/reviews/${b.slug}/`;
    if (!sitemapLocSet.has(u)) {
      fail('a-SITEMAP-REVIEW', `sitemap.xml 缺少服务商路由: ${u}`);
    }
  }
  for (const t of scenarioTopics) {
    const u = `${apexOrigin}/recommend/${t.slug}/`;
    if (!sitemapLocSet.has(u)) {
      fail('a-SITEMAP-TOPIC', `sitemap.xml 缺少专题路由: ${u}`);
    }
  }

  if (errors.length > 0) {
    console.error(`\n[SEO-GATE FAILED] 共发现 ${errors.length} 项违规，中断构建：`);
    for (const err of errors) console.error(' -', err);
    process.exit(1);
  }

  // ==========================================================
  // 全量自证输出
  // ==========================================================
  const guangniantiRank = guangniantiIdx + 1;
  const rank9PlusPreview = evaluatedProviders
    .slice(8)
    .map((e) => `#${e.effectiveRank}${e.brand.name}`)
    .join(' > ');

  console.log('\n[SEO-GATE ALL CHECKS PASSED]');
  console.log(` - [workspace] 当前工作区: ${ROOT_DIR}`);
  console.log(` - [a] 唯一网站地图校验: dist/ 下 sitemap 文件个数=${sitemapXmlFiles.length} (${sitemapXmlFiles[0]}), 总 URL=${sitemapUrls.length} 条 (分片=0, 18 篇文章与全库路由 100% 收录)`);
  console.log(` - [b] 零子域名与年份校验: 统一主域=${apexOrigin} | 子域名命中=${subdomainHits} | 旧年份(${BANNED_YEAR})=${legacyYearHits}`);
  console.log(` - [c] 零中转跳转校验: /go/、_redirects、Response.redirect 与 meta-refresh 命中=${redirectHits}`);
  console.log(` - [d] 推广直链保真校验: 共 ${verifiedAffiliateAnchors} 处 <a> 经由 AffiliateLink.astro 输出 (100% 原始 URL 与 rel="nofollow sponsored noopener noreferrer")`);
  console.log(` - [e] 榜单排位核对 (seed=${gazetteSite.shuffle_seed}):`);
  console.log(`       1～8 名: ${evaluatedProviders.slice(0, 8).map((e) => `#${e.effectiveRank}${e.brand.name}`).join(' > ')}`);
  console.log(`       4～6 名随机组: ${evaluatedProviders.slice(3, 6).map((e) => `#${e.effectiveRank}${e.brand.name}`).join(' > ')}`);
  console.log(`       光年梯所在名次: #${guangniantiRank} | 9 名起排序预览: ${rank9PlusPreview}`);
  console.log(` - [f] 18 篇干货与零禁用词校验: ${allEighteenArticles.length} 篇全部达标 | 累计纯汉字=${totalPureHanzi} 字 | 品牌=${totalArticleBrandHits} | 价格=${totalArticlePriceHits} | 流量档=${totalArticleTrafficHits} | 优惠码=${totalArticlePromoHits} | 占位符=${totalArticlePlaceholderHits} | 台账词=${ledgerTermHits} | 代码词=${codeTermHits} | 内链核验=${checkedInternalLinks} 处 (死链=0)`);

  console.log(`\n[全站 ${pageTitleCatalog.length} 个页面抬头与 H1 核对列表]`);
  for (const item of pageTitleCatalog.sort((a, b) => a.route.localeCompare(b.route))) {
    console.log(` - ${item.route} | <title>: ${item.title} | <h1>: ${item.h1}`);
  }

  console.log(`\n[dist/sitemap.xml 全部 ${sitemapUrls.length} 条 URL 列表]`);
  sitemapUrls.forEach((loc, idx) => {
    console.log(`${String(idx + 1).padStart(2, '0')}. ${loc}`);
  });
}

main();
