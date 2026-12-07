import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPrimaryApexOrigin, normalizeApexOrigin } from '../src/lib/apex-origin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function parseFlags(argv) {
  const flags = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      flags[arg.slice(2)] = 'true';
    }
  }
  return flags;
}

function readIndexNowKey() {
  if (!fs.existsSync(PUBLIC_DIR)) return '';
  const txtName = fs
    .readdirSync(PUBLIC_DIR)
    .find((item) => /^[0-9a-f]{32}\.txt$/i.test(item));
  return txtName ? fs.readFileSync(path.join(PUBLIC_DIR, txtName), 'utf8').trim() : '';
}

function extractFlatSitemapUrls(targetOrigin) {
  const buildOrigin = getPrimaryApexOrigin().replace(/\/$/, '');
  const cleanTarget = targetOrigin.replace(/\/$/, '');
  const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');

  if (!fs.existsSync(sitemapPath)) {
    throw new Error(`未找到 ${sitemapPath}，请先运行 npm run build。`);
  }

  const xml = fs.readFileSync(sitemapPath, 'utf8');
  if (/<sitemapindex\b/i.test(xml)) {
    throw new Error('检测到禁止的 <sitemapindex>，全站仅允许唯一扁平 /sitemap.xml。');
  }

  const urls = new Set();
  for (const match of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const locHit = /<loc>(.*?)<\/loc>/i.exec(match[1]);
    if (!locHit) continue;
    const rawLoc = locHit[1].trim();
    if (!rawLoc || rawLoc.endsWith('.xml')) continue;
    urls.add(
      rawLoc.startsWith(buildOrigin)
        ? `${cleanTarget}${rawLoc.slice(buildOrigin.length)}`
        : rawLoc,
    );
  }

  if (urls.size === 0) {
    throw new Error('sitemap.xml 未解析出任何可推送页面 URL。');
  }

  return [...urls];
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const dryRun = flags['dry-run'] === 'true';

  const key = flags.key ?? process.env.INDEXNOW_KEY ?? readIndexNowKey();
  const cliOrigin =
    normalizeApexOrigin(flags['base-url']) ??
    normalizeApexOrigin(flags.host) ??
    normalizeApexOrigin(flags.domain);
  const envOrigin =
    normalizeApexOrigin(process.env.SITE_URL) ??
    normalizeApexOrigin(process.env.SITE_DOMAIN);
  const targetOrigin = cliOrigin ?? envOrigin ?? getPrimaryApexOrigin();
  const host = new URL(targetOrigin).host;
  const endpoint = flags.endpoint ?? 'https://api.indexnow.org/IndexNow';

  if (!/^[a-z0-9-]{8,128}$/i.test(key)) {
    console.error('[IndexNow] Key 格式无效（需 8~128 位字母/数字/连字符）。');
    process.exit(1);
  }

  const urlList = extractFlatSitemapUrls(targetOrigin);
  const keyLocation = `${targetOrigin.replace(/\/$/, '')}/${key}.txt`;
  console.log(`[IndexNow] 主域名: ${host} | 待推送 URL: ${urlList.length} 条`);

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'DRY_RUN',
          endpoint,
          host,
          keyLocation,
          totalUrls: urlList.length,
          sampleUrls: urlList.slice(0, 5),
        },
        null,
        2,
      ),
    );
    return;
  }

  const CHUNK_LIMIT = 10_000;
  for (let i = 0; i < urlList.length; i += CHUNK_LIMIT) {
    const chunk = urlList.slice(i, i + CHUNK_LIMIT);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation, urlList: chunk }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(`[IndexNow] HTTP ${res.status}: ${msg}`);
    }
    console.log(`[IndexNow] 批次推送成功 (${chunk.length} 条) -> HTTP ${res.status}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
