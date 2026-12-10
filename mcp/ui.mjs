/**
 * 拼出看板的单个 HTML 文件：React 包 + 适配层 app-adapter.js + client.js，全部内联，不访问网络。
 *
 * - mode 'mcp-app'：作为 ui:// 资源交给支持 MCP Apps 的客户端，在 iframe 里经 postMessage 向宿主取数据；
 * - mode 'snapshot'：静态快照，看板信封直接嵌进页面，浏览器打开即看。
 *
 * 每次调用都重新读这三个文件，改了 client.js 不用重启。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 内联脚本里不能出现 </script。`<!--` 在 JS 里有多种含义（字符串、正则、旧式注释），
 * 没有一种改写处处安全，所以遇到就报错，不静默改写。
 */
function scriptSafe(source, name) {
  if (source.includes('<!--')) throw new Error(`${name} 里出现了 <!--，不能内联进 HTML`);
  return source.replace(/<\/(script)/gi, '<\\/$1');
}

/** 把 JSON 安全地放进 <script>。 */
function jsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp('\\u2028', 'g'), '\\u2028')
    .replace(new RegExp('\\u2029', 'g'), '\\u2029');
}

/** HTML 转义。 */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

/**
 * 看板的九个设计 token 映射到 MCP Apps 宿主给的主题变量（hostContext.styles.variables），
 * 宿主没给时退回系统色，随 color-scheme 明暗切换。
 */
const TOKENS_CSS = `
:root{
  color-scheme: light dark;
  --dsw-alias-label-primary: var(--color-text-primary, CanvasText);
  --dsw-alias-label-secondary: var(--color-text-secondary, color-mix(in srgb, CanvasText 68%, Canvas));
  --dsw-alias-bg-base: var(--color-background-primary, Canvas);
  --dsw-alias-bg-layer-1: var(--color-background-secondary, color-mix(in srgb, CanvasText 4%, Canvas));
  --dsw-alias-bg-layer-2: var(--color-background-tertiary, color-mix(in srgb, CanvasText 9%, Canvas));
  --dsw-alias-border-l1: var(--color-border-secondary, var(--color-border-primary, color-mix(in srgb, CanvasText 14%, Canvas)));
  --dsw-alias-border-l2: var(--color-border-primary, color-mix(in srgb, CanvasText 30%, Canvas));
  --dsw-alias-brand-primary: var(--color-ring-primary, var(--color-text-info, Highlight));
  --dsw-alias-state-error-primary: var(--color-text-danger, #c0392b);
}
:root[data-theme="light"]{color-scheme: light}
:root[data-theme="dark"]{color-scheme: dark}
html,body{height:100%;margin:0;padding:0;background:var(--dsw-alias-bg-base);}
#root{height:100%;min-height:0;}
.tb-msg{max-width:36em;margin:0;padding:24px 20px;font:14px/1.75 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--dsw-alias-label-primary);white-space:pre-wrap;}
.bt-fullscreen{position:fixed;right:12px;bottom:12px;z-index:50;padding:4px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:12px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;cursor:pointer;}
.bt-fullscreen:hover{color:var(--dsw-alias-label-primary);}
`;

/**
 * @param {{ root: string, mode: 'mcp-app' | 'snapshot', envelope?: object, title?: string, days?: number, lang?: 'zh' | 'en' }} options
 * @returns {string} 完整 HTML
 */
export function buildBoardHtml({ root, mode, envelope, title = 'Token之上', days = 30, lang = 'zh' }) {
  const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
  const react = read('vendor', 'react.bundle.js');
  const adapter = read('mcp', 'app-adapter.js');
  const client = read('client.js');
  const config = mode === 'snapshot'
    ? { mode: 'snapshot', lang: lang === 'en' ? 'en' : 'zh', envelope: { ok: true, value: envelope } }
    : { mode: 'mcp-app', days };
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${TOKENS_CSS}</style>`,
    '</head>',
    '<body>',
    '<div id="root"></div>',
    `<script>window.__BEYOND_TOKEN__ = ${jsonForScript(config)};</script>`,
    `<script>${scriptSafe(react, 'vendor/react.bundle.js')}</script>`,
    `<script>${scriptSafe(adapter, 'mcp/app-adapter.js')}</script>`,
    `<script>${scriptSafe(client, 'client.js')}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
