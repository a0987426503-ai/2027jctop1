import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_FILE = path.join(ROOT_DIR, 'local-preview.html');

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

function decodeHtmlTitle(raw) {
  return raw
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .trim();
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function routeFromHtmlPath(filePath) {
  const rel = path.relative(DIST_DIR, filePath).replaceAll('\\', '/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) {
    return '/' + rel.slice(0, -'index.html'.length);
  }
  return '/' + rel;
}

function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error('[local-preview] 未找到 dist/index.html，请先运行 npm run build');
    process.exit(1);
  }

  const distFiles = walkFiles(DIST_DIR);

  // 1. 内联全部构建 CSS
  const cssChunks = [];
  for (const file of distFiles) {
    if (file.endsWith('.css')) {
      cssChunks.push(fs.readFileSync(file, 'utf8').replace(/<\/style/gi, '<\\/style'));
    }
  }
  const inlineCss = cssChunks.join('\n');

  // 2. 收集全部静态 HTML 页面
  const pages = {};
  for (const file of distFiles) {
    if (!file.endsWith('.html')) continue;
    const html = fs.readFileSync(file, 'utf8');
    const route = routeFromHtmlPath(file);
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
    const bodyMatch = /<body\b([^>]*)>([\s\S]*)<\/body>/i.exec(html);

    const title = titleMatch ? decodeHtmlTitle(titleMatch[1]) : '2027机场top1';
    const body = bodyMatch ? bodyMatch[2] : html;
    const classMatch = /class="([^"]*)"/i.exec(bodyMatch?.[1] || '');
    const bodyClass = classMatch
      ? classMatch[1]
      : 'flex min-h-screen flex-col bg-[#F2F3EE] text-[#191D16]';

    pages[route] = { title, body, bodyClass };
  }

  // 3. 收集搜索索引与辅助文本文件（sitemap.xml / feed.xml / robots.txt）
  const searchIndexPath = path.join(DIST_DIR, 'search-index.json');
  const searchIndex = fs.existsSync(searchIndexPath)
    ? JSON.parse(fs.readFileSync(searchIndexPath, 'utf8'))
    : [];

  const rawFiles = {};
  for (const name of ['sitemap.xml', 'feed.xml', 'robots.txt']) {
    const p = path.join(DIST_DIR, name);
    if (fs.existsSync(p)) {
      rawFiles['/' + name] = fs.readFileSync(p, 'utf8');
    }
  }

  const pageCount = Object.keys(pages).length;
  const homePage = pages['/'] || {
    title: '2027机场top1',
    body: '',
    bodyClass: 'flex min-h-screen flex-col bg-[#F2F3EE] text-[#191D16]',
  };

  const outHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${homePage.title}</title>
  <style>${inlineCss}</style>
  <style>
    #local-preview-badge {
      position: fixed;
      right: 14px;
      bottom: 14px;
      z-index: 9999;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #1E2419;
      color: #F2F3EE;
      border: 1px solid #4A5D23;
      padding: 6px 10px;
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
    }
    #local-preview-badge button,
    #local-preview-badge a {
      color: #FEF9C3;
      background: transparent;
      border: 0;
      padding: 0;
      cursor: pointer;
      font-weight: 700;
      text-decoration: none;
    }
    #local-preview-badge button:hover,
    #local-preview-badge a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body class="${homePage.bodyClass}">
  <div id="local-preview-app" class="flex min-h-screen flex-col"></div>

  <div id="local-preview-badge" role="status" aria-label="本地离线预览提示">
    <span>本地离线预览 · 已打包 ${pageCount} 页</span>
    <a href="/" id="local-preview-home">首页</a>
    <button type="button" id="local-preview-close" aria-label="关闭提示">×</button>
  </div>

  <script>
    (function () {
      const PAGES = ${safeJsonForScript(pages)};
      const SEARCH_INDEX = ${safeJsonForScript(searchIndex)};
      const RAW_FILES = ${safeJsonForScript(rawFiles)};

      const appEl = document.getElementById('local-preview-app');
      const badgeEl = document.getElementById('local-preview-badge');
      const closeBtn = document.getElementById('local-preview-close');

      if (closeBtn && badgeEl) {
        closeBtn.addEventListener('click', function () {
          badgeEl.style.display = 'none';
        });
      }

      // 拦截 /search-index.json 请求，使站内搜索在 file:// 下离线可用
      const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url === '/search-index.json' || url.endsWith('/search-index.json')) {
          return Promise.resolve(
            new Response(JSON.stringify(SEARCH_INDEX), {
              status: 200,
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            })
          );
        }
        if (nativeFetch) return nativeFetch(input, init);
        return Promise.reject(new Error('Offline local preview'));
      };

      function normalizePath(rawPath) {
        let p = (rawPath || '/').split('?')[0].split('#')[0];
        if (!p.startsWith('/')) p = '/' + p;
        const lastSeg = p.split('/').pop() || '';
        if (p !== '/' && !p.endsWith('/') && !lastSeg.includes('.')) {
          p += '/';
        }
        return p;
      }

      function parseTarget(target) {
        let str = target || '/';
        let hash = '';
        const hashIdx = str.indexOf('#');
        if (hashIdx >= 0) {
          hash = str.slice(hashIdx);
          str = str.slice(0, hashIdx);
        }
        let search = '';
        const qIdx = str.indexOf('?');
        if (qIdx >= 0) {
          search = str.slice(qIdx);
          str = str.slice(0, qIdx);
        }
        return {
          path: normalizePath(str),
          search,
          hash,
        };
      }

      function escapeHtml(text) {
        return text
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;');
      }

      function executeInlineScripts(container) {
        const scripts = Array.from(container.querySelectorAll('script'));
        for (const oldScript of scripts) {
          const type = (oldScript.getAttribute('type') || '').toLowerCase();
          if (type === 'application/ld+json') continue;
          const code = (oldScript.textContent || '').replaceAll(
            'window.location.search',
            '(window.__LOCAL_PREVIEW_SEARCH__ || "")'
          );
          const fresh = document.createElement('script');
          fresh.textContent = '(function(){\\n' + code + '\\n})();';
          oldScript.replaceWith(fresh);
        }
      }

      let suppressHashEvent = false;

      function renderRawFile(filePath) {
        const home = PAGES['/'];
        document.title = filePath + ' — 本地离线预览';
        appEl.innerHTML = home.body;
        const mainEl = appEl.querySelector('main');
        if (mainEl) {
          mainEl.innerHTML =
            '<div class="border border-[#CFD3C4] bg-white p-6 space-y-4">' +
              '<div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E8DF] pb-3">' +
                '<h1 class="text-lg font-extrabold text-[#191D16]">静态文件预览：' + escapeHtml(filePath) + '</h1>' +
                '<a href="/" class="bg-[#4A5D23] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#374619]">返回首页总览</a>' +
              '</div>' +
              '<pre class="overflow-x-auto border border-[#CFD3C4] bg-[#F2F3EE] p-4 font-mono text-xs leading-relaxed text-[#191D16]">' +
                escapeHtml(RAW_FILES[filePath]) +
              '</pre>' +
            '</div>';
        }
        window.scrollTo(0, 0);
      }

      function navigate(target, updateHash) {
        const parsed = parseTarget(target);
        const routeWithQuery = parsed.path + parsed.search;

        if (updateHash) {
          const nextHash = '#' + routeWithQuery;
          if (window.location.hash !== nextHash) {
            suppressHashEvent = true;
            window.location.hash = nextHash;
            setTimeout(function () {
              suppressHashEvent = false;
            }, 0);
          }
        }

        if (Object.prototype.hasOwnProperty.call(RAW_FILES, parsed.path)) {
          renderRawFile(parsed.path);
          return;
        }

        const page = PAGES[parsed.path] || PAGES['/'];
        document.title = page.title;
        document.body.className = page.bodyClass;
        window.__LOCAL_PREVIEW_SEARCH__ = parsed.search;

        appEl.innerHTML = page.body;
        executeInlineScripts(appEl);

        if (parsed.hash && parsed.hash.length > 1) {
          const anchorId = decodeURIComponent(parsed.hash.slice(1));
          const anchorEl = document.getElementById(anchorId);
          if (anchorEl) {
            anchorEl.scrollIntoView({ behavior: 'smooth' });
            return;
          }
        }
        window.scrollTo(0, 0);
      }

      document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
          return;
        }
        const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!anchor) return;
        if (anchor.hasAttribute('download')) return;
        const targetAttr = anchor.getAttribute('target');
        if (targetAttr && targetAttr !== '_self') return;

        const href = anchor.getAttribute('href') || '';
        if (!href) return;

        // 页内锚点跳转（如 #gz-ledger-table）
        if (href.startsWith('#')) {
          if (href.startsWith('#/')) {
            e.preventDefault();
            navigate(href.slice(1), true);
            return;
          }
          e.preventDefault();
          const id = decodeURIComponent(href.slice(1));
          const el = id ? document.getElementById(id) : null;
          if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
          }
          return;
        }

        // 外链放行
        if (/^(?:https?:|mailto:|tel:|javascript:)/i.test(href)) {
          return;
        }

        if (href.startsWith('/')) {
          e.preventDefault();
          navigate(href, true);
        }
      });

      document.addEventListener('submit', function (e) {
        const form = e.target;
        if (!form || form.tagName !== 'FORM') return;
        const action = form.getAttribute('action') || '';
        if (!action.startsWith('/')) return;
        e.preventDefault();
        const fd = new FormData(form);
        const params = new URLSearchParams();
        for (const [k, v] of fd.entries()) {
          params.append(k, String(v));
        }
        const qs = params.toString();
        navigate(action + (qs ? '?' + qs : ''), true);
      });

      window.addEventListener('hashchange', function () {
        if (suppressHashEvent) return;
        const h = window.location.hash || '';
        if (h.startsWith('#/')) {
          navigate(h.slice(1), false);
        } else if (!h || h === '#') {
          navigate('/', false);
        }
      });

      const initialHash = window.location.hash || '';
      if (initialHash.startsWith('#/')) {
        navigate(initialHash.slice(1), false);
      } else {
        navigate('/', false);
      }
    })();
  </script>
</body>
</html>
`;

  fs.writeFileSync(OUTPUT_FILE, outHtml, 'utf8');
  const sizeKb = (Buffer.byteLength(outHtml, 'utf8') / 1024).toFixed(1);
  console.log(`[local-preview] 已生成本地单文件预览: ${OUTPUT_FILE} (${pageCount} 页, ${sizeKb} KB)`);
}

main();
