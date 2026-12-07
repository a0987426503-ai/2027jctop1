import siteConfig from '../data/site.json' with { type: 'json' };

/**
 * 全站唯一主域名配置锚点（零子域名强制约束）：
 * 1. 优先读取环境配置变量 SITE_URL / SITE_DOMAIN；
 * 2. 回退读取 src/data/site.json 中的 base_url / domain；
 * 3. 无正式域名时安全使用默认主域名，确保静态编译与 XML 生成零报错。
 */
export const DEFAULT_APEX_ORIGIN = 'https://2027jiedianceping.example';

const BANNED_SUBDOMAIN_RE = /^(?:www|blog|go|m|cdn)\./i;

export function normalizeApexOrigin(rawValue: string | undefined | null): string | null {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (BANNED_SUBDOMAIN_RE.test(parsed.hostname)) {
      throw new Error(`违规子域名，已拦截: ${parsed.hostname}`);
    }
    return parsed.origin;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('违规子域名')) {
      throw err;
    }
    return null;
  }
}

export function getPrimaryApexOrigin(): string {
  const fromEnv =
    normalizeApexOrigin(process.env.SITE_URL) ??
    normalizeApexOrigin(process.env.SITE_DOMAIN);
  if (fromEnv) return fromEnv;

  const cfg = siteConfig as { base_url?: string; domain?: string };
  return (
    normalizeApexOrigin(cfg.base_url) ??
    normalizeApexOrigin(cfg.domain) ??
    DEFAULT_APEX_ORIGIN
  );
}

export function getPrimaryApexHost(): string {
  return new URL(getPrimaryApexOrigin()).host;
}
