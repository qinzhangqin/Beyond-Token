#!/usr/bin/env node
/**
 * 模拟的 MCP Apps 宿主，用来在普通浏览器里验证 ui://beyond-token/board.html。
 *
 *   BEYOND_TOKEN_DATA_DIR=/绝对路径/briefing/data node dev/mcp-app-host.mjs [--port 8765]
 *   然后浏览器打开 http://127.0.0.1:8765/ （?theme=dark 看暗色）
 *
 * 它按 MCP Apps 规范（ext-apps 2026-01-26）扮演宿主的一半：
 *   - 起一个真实的 MCP server 子进程（bin/beyond-token.mjs serve），initialize 时声明
 *     capabilities.extensions["io.modelcontextprotocol/ui"]；
 *   - 调 open_board，按工具的 _meta.ui.resourceUri 读 ui:// 资源，放进 sandbox="allow-scripts" 的 iframe；
 *   - 应答界面的 ui/initialize（hostContext 带 theme、styles.variables、locale、displayMode、containerDimensions），
 *     收到 ui/notifications/initialized 后推送 ui/notifications/tool-result；
 *   - 转发界面的 tools/call，并按规范拒绝 visibility 里没有 "app" 的工具；
 *   - 处理 ui/notifications/size-changed、ui/request-display-mode、ui/open-link。
 * 所有往来消息记在页面右侧和 window.__hostLog 里，供脚本检查。只用于开发，不进发布包。
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const portArg = process.argv.indexOf('--port');
const port = portArg > -1 ? Number(process.argv[portArg + 1]) : 8765;

/* ---------- 真实的 MCP server 子进程 ---------- */
const child = spawn(process.execPath, [`${root}bin/beyond-token.mjs`, 'serve'], { stdio: ['pipe', 'pipe', 'inherit'] });
let buffer = '';
let nextId = 1;
const waiting = new Map();
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  buffer += chunk;
  let at;
  while ((at = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, at);
    buffer = buffer.slice(at + 1);
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    const resolve = waiting.get(message.id);
    if (resolve) {
      waiting.delete(message.id);
      resolve(message);
    }
  }
});
function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}
const init = await rpc('initialize', {
  protocolVersion: '2025-06-18',
  capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
  clientInfo: { name: 'beyond-token-mock-host', version: '1' },
});
child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
process.stderr.write(`MCP server: ${init.result.serverInfo.name} ${init.result.serverInfo.version}, protocol ${init.result.protocolVersion}\n`);

/* ---------- 宿主页面 ---------- */
const HOST_PAGE = String.raw`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>MCP Apps 模拟宿主 · Token之上</title>
<style>
  :root{--bg:#f4f4f2;--fg:#1f2328;--card:#fff;--line:#d8d8d4}
  :root[data-theme=dark]{--bg:#1b1c1e;--fg:#e8e8e6;--card:#232427;--line:#3a3b3f}
  body{margin:0;font:13px/1.6 system-ui,"PingFang SC",sans-serif;background:var(--bg);color:var(--fg);display:grid;grid-template-columns:1fr 300px;gap:16px;padding:16px;box-sizing:border-box;min-height:100vh}
  .chat{display:flex;flex-direction:column;gap:10px;min-width:0}
  .bubble{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}
  iframe{width:100%;border:1px solid var(--line);border-radius:10px;background:var(--card);height:200px;display:block}
  .full iframe{position:fixed;inset:0;width:100vw;height:100vh!important;z-index:10;border-radius:0}
  pre{margin:0;white-space:pre-wrap;word-break:break-all;font:11px/1.45 ui-monospace,monospace;max-height:calc(100vh - 32px);overflow:auto}
</style></head>
<body>
<div class="chat">
  <div class="bubble"><b>用户</b>：打开 Token之上看板</div>
  <div class="bubble" id="call"><b>助手</b>：调用 open_board …</div>
  <div id="frameBox"></div>
</div>
<pre id="log"></pre>
<script>
const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
const VARS = {
  light: {'--color-background-primary':'#ffffff','--color-background-secondary':'#f7f7f5','--color-background-tertiary':'#efefec','--color-text-primary':'#1f2328','--color-text-secondary':'#5b6169','--color-border-primary':'#c9c9c4','--color-border-secondary':'#e3e3df','--color-ring-primary':'#c96442','--color-text-danger':'#b42318'},
  dark: {'--color-background-primary':'#232427','--color-background-secondary':'#2a2b2f','--color-background-tertiary':'#313237','--color-text-primary':'#ececea','--color-text-secondary':'#a3a6ab','--color-border-primary':'#4a4b50','--color-border-secondary':'#37383c','--color-ring-primary':'#d97757','--color-text-danger':'#f97066'},
};
window.__hostLog = [];
const logEl = document.getElementById('log');
function log(dir, msg) {
  window.__hostLog.push({ dir, method: msg.method || null, id: msg.id ?? null, ok: msg.error ? false : true, error: msg.error || null });
  const brief = JSON.stringify(msg, (k, v) => (typeof v === 'string' && v.length > 120 ? v.slice(0, 120) + '…' : v));
  logEl.textContent += dir + ' ' + brief.slice(0, 400) + '\n';
}
const rpc = (method, params) => fetch('/rpc', { method: 'POST', body: JSON.stringify({ method, params }) }).then((r) => r.json());
let hostContext = { theme, styles: { variables: VARS[theme] }, displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'],
  containerDimensions: { maxHeight: 820 }, locale: 'zh-CN', timeZone: 'Asia/Shanghai', platform: 'web' };

(async () => {
  const tools = (await rpc('tools/list', {})).result.tools;
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const openBoard = byName.open_board;
  const uri = openBoard._meta.ui.resourceUri;
  const toolResult = (await rpc('tools/call', { name: 'open_board', arguments: {} })).result;
  document.getElementById('call').innerHTML = '<b>助手</b>：' + toolResult.content[0].text;
  const resource = (await rpc('resources/read', { uri })).result.contents[0];
  window.__resource = { uri: resource.uri, mimeType: resource.mimeType, bytes: resource.text.length };
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.srcdoc = resource.text;
  document.getElementById('frameBox').appendChild(frame);
  const send = (msg) => { log('→', msg); frame.contentWindow.postMessage(msg, '*'); };

  window.addEventListener('message', async (event) => {
    if (event.source !== frame.contentWindow) return;
    const msg = event.data;
    if (!msg || msg.jsonrpc !== '2.0') return;
    log('←', msg);
    const reply = (result) => send({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code, message) => send({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
    switch (msg.method) {
      case 'ui/initialize':
        return reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'mock-host', version: '1' },
          hostCapabilities: { openLinks: {}, serverTools: {} }, hostContext });
      case 'ui/notifications/initialized':
        return send({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: toolResult });
      case 'tools/call': {
        const tool = byName[msg.params.name];
        const visibility = tool?._meta?.ui?.visibility ?? ['model', 'app'];
        if (!tool || !visibility.includes('app')) return fail(-32601, 'tool not callable by app: ' + msg.params.name);
        const answer = await rpc('tools/call', msg.params);
        return answer.error ? fail(answer.error.code, answer.error.message) : reply(answer.result);
      }
      case 'ui/notifications/size-changed':
        if (typeof msg.params.height === 'number') frame.style.height = msg.params.height + 'px';
        return;
      case 'ui/request-display-mode': {
        hostContext = { ...hostContext, displayMode: msg.params.mode };
        document.body.classList.toggle('full', msg.params.mode === 'fullscreen');
        reply({ mode: msg.params.mode });
        return send({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { displayMode: msg.params.mode } });
      }
      case 'ui/open-link':
        window.__openedLinks = (window.__openedLinks || []).concat(msg.params.url);
        return reply({});
      default:
        if (msg.id != null) return fail(-32601, 'not implemented in mock host: ' + msg.method);
    }
  });
})();
</script>
</body></html>`;

createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(HOST_PAGE);
    return;
  }
  if (req.method === 'POST' && req.url === '/rpc') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { method, params } = JSON.parse(body);
    const answer = await rpc(method, params);
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(answer));
    return;
  }
  res.writeHead(404).end();
}).listen(port, '127.0.0.1', () => {
  process.stderr.write(`模拟宿主：http://127.0.0.1:${port}/  （?theme=dark 看暗色）\n`);
});
