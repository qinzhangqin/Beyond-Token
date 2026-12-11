/**
 * 多平台接入的测试：board-host.js 的新路由、MCP server（工具、资源、握手、设置）、
 * 静态快照命令、网页适配层的拼装，以及 Claude Code / Codex 插件清单。
 * 数据用仓库自带的 examples/briefing（两期、三个议题），不读本机真实数据。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROOT, loadBoardHost, loadClientHelpers } from '../mcp/load.mjs';
import { configFile, resolveDataDir } from '../mcp/config.mjs';
import { clientSupportsUi, createServer } from '../mcp/server.mjs';
import { buildBoardHtml } from '../mcp/ui.mjs';

const EXAMPLE_DATA = join(ROOT, 'examples', 'briefing', 'data');
const EXAMPLE_BRIEFING = join(ROOT, 'examples', 'briefing');
const CLI = join(ROOT, 'bin', 'beyond-token.mjs');
const UI_CAPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } };
const env = { dataDir: EXAMPLE_DATA, briefingDir: EXAMPLE_BRIEFING };

/** 一个空的设置目录，保证测试不读到本机的 ~/.config/beyond-token。 */
function isolatedEnv(t, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bt-xdg-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { XDG_CONFIG_HOME: dir, ...extra };
}

/** 建一个 server 并完成 initialize。 */
async function started(t, { ui = false, extraEnv = {} } = {}) {
  const server = createServer({ env: isolatedEnv(t, { BEYOND_TOKEN_DATA_DIR: EXAMPLE_DATA, ...extraEnv }) });
  const init = await server.handle({
    jsonrpc: '2.0', id: 0, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: ui ? UI_CAPS : {}, clientInfo: { name: 't', version: '1' } },
  });
  let id = 1;
  const call = async (method, params) => server.handle({ jsonrpc: '2.0', id: id++, method, params });
  const tool = async (name, args = {}) => (await call('tools/call', { name, arguments: args })).result;
  return { server, init, call, tool };
}

const textOf = (result) => result.content.map((c) => c.text).join('\n');

/* ---------------- board-host.js 新路由 ---------------- */

test('route briefs: newest first, limit clamped to 1–90, digest carries lead, theme and topic counts', async () => {
  const host = loadBoardHost();
  const two = await host.api('briefs', { env, params: {} });
  assert.equal(two.ok, true);
  assert.equal(two.value.total, 2);
  assert.deepEqual(two.value.briefs.map((b) => b.date), ['2026-11-29', '2026-11-28']);
  const first = two.value.briefs[0];
  assert.equal(first.items, 4);
  assert.equal(first.lead.id, 'it-1');
  assert.ok(first.lead.headline.length > 0);
  assert.equal(first.topics.bizmodel, 2);
  const one = await host.api('briefs', { env, params: { limit: 0 } });
  assert.equal(one.value.briefs.length, 1);
  const many = await host.api('briefs', { env, params: { limit: '999' } });
  assert.equal(many.value.briefs.length, 2);
});

test('route brief: latest by default, by date, one item; bad dates and ids never reach the file system', async () => {
  const host = loadBoardHost();
  const latest = await host.api('brief', { env, params: {} });
  assert.equal(latest.value.date, '2026-11-29');
  assert.equal(latest.value.item, null);
  const day = await host.api('brief', { env, params: { date: '2026-11-28' } });
  assert.equal(day.value.brief.items.length, 5);
  const item = await host.api('brief', { env, params: { date: '2026-11-28', item: 'it-3' } });
  assert.equal(item.value.item.id, 'it-3');

  for (const date of ['../../etc/passwd', '2026-11-28/../x', '20261128', 'today']) {
    const bad = await host.api('brief', { env, params: { date } });
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, 'bad-param', date);
  }
  const missing = await host.api('brief', { env, params: { date: '2020-01-01' } });
  assert.equal(missing.error.code, 'brief-not-found');
  assert.ok(missing.error.message.includes('2026-11-29'));
  const noItem = await host.api('brief', { env, params: { date: '2026-11-28', item: '../it-1' } });
  assert.equal(noItem.error.code, 'item-not-found');
  assert.ok(noItem.error.message.includes('it-5'));
});

test('route debates: status filter, cooling split, missing file is available:false', async (t) => {
  const host = loadBoardHost();
  const all = await host.api('debates', { env, params: {} });
  assert.equal(all.value.available, true);
  assert.equal(all.value.total, 3);
  assert.equal(all.value.debates.length, 3);
  const active = await host.api('debates', { env, params: { status: 'active' } });
  assert.deepEqual(active.value.debates.map((d) => d.id), ['superintelligence-pause', 'embodied-data-route']);
  const cooling = await host.api('debates', { env, params: { status: 'cooling' } });
  assert.deepEqual(cooling.value.debates.map((d) => d.id), ['app-vs-model']);
  const bad = await host.api('debates', { env, params: { status: 'hot' } });
  assert.equal(bad.error.code, 'bad-param');

  const dir = mkdtempSync(join(tmpdir(), 'bt-nodeb-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(EXAMPLE_DATA, join(dir, 'data'), { recursive: true });
  const none = await host.api('debates', { env: { dataDir: join(dir, 'data') }, params: {} });
  assert.equal(none.ok, true);
  assert.equal(none.value.available, false);
  assert.deepEqual(none.value.debates, []);
});

test('route search: all terms must match, ranked, filtered by topic and dates, limit and bad params', async () => {
  const host = loadBoardHost();
  const hit = await host.api('search', { env, params: { query: '齐红威' } });
  assert.equal(hit.value.total, 1);
  assert.deepEqual([hit.value.hits[0].date, hit.value.hits[0].id], ['2026-11-28', 'it-1']);
  assert.ok(hit.value.hits[0].matched.includes('受访者'));
  assert.ok(hit.value.hits[0].snippet.includes('齐红威'));

  const both = await host.api('search', { env, params: { query: '齐红威 不存在的词' } });
  assert.equal(both.value.total, 0);
  const caseless = await host.api('search', { env, params: { query: 'LOVABLE' } });
  assert.ok(caseless.value.hits.some((h) => h.date === '2026-11-29' && h.id === 'it-1'));

  const embodied = await host.api('search', { env, params: { query: '数据', topic: 'embodied' } });
  assert.ok(embodied.value.hits.length > 0);
  assert.ok(embodied.value.hits.every((h) => h.topics.includes('embodied')));
  const since = await host.api('search', { env, params: { query: '数据', since: '2026-11-29' } });
  assert.ok(since.value.hits.every((h) => h.date >= '2026-11-29'));
  const limited = await host.api('search', { env, params: { query: '数据', limit: 1 } });
  assert.equal(limited.value.hits.length, 1);
  assert.ok(limited.value.total >= 1);

  for (const params of [{ query: '' }, { query: 'x'.repeat(101) }, { query: 'a', topic: 'nope' }, { query: 'a', since: 'yesterday' }]) {
    const bad = await host.api('search', { env, params });
    assert.equal(bad.error.code, 'bad-param', JSON.stringify(params));
  }
});

test('route board: params.days caps the issues read; DSH and Orca pass no days and still get all', async () => {
  const host = loadBoardHost();
  const capped = await host.api('board', { env, params: { days: 1 } });
  assert.equal(capped.value.days.length, 1);
  assert.equal(capped.value.fileCount, 2);
  const full = await host.api('board', { env, params: {} });
  assert.equal(full.value.days.length, 2);
});

/* ---------------- MCP server ---------------- */

test('initialize: negotiates the protocol version, names the server, gives instructions', async (t) => {
  const { init } = await started(t);
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'beyond-token');
  assert.ok(init.result.capabilities.tools);
  assert.match(init.result.instructions, /list_briefs/);
  const server = createServer({ env: isolatedEnv(t) });
  const odd = await server.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01', capabilities: {} } });
  assert.equal(odd.result.protocolVersion, '2025-11-25');
});

test('tools/list: seven read-only model tools; board_data and the ui resource only for MCP Apps clients', async (t) => {
  const plain = await started(t);
  const tools = (await plain.call('tools/list', {})).result.tools;
  assert.deepEqual(tools.map((x) => x.name), ['list_briefs', 'get_brief', 'get_debates', 'get_debate_summary', 'get_companies', 'search', 'open_board']);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.equal(tool.inputSchema.type, 'object', tool.name);
  }
  /* 有列表的工具都带 limit。 */
  for (const name of ['list_briefs', 'get_brief', 'get_debates', 'get_debate_summary', 'get_companies', 'search']) {
    assert.ok(tools.find((x) => x.name === name).inputSchema.properties.limit, name);
  }
  const open = tools.find((x) => x.name === 'open_board');
  assert.equal(open._meta.ui.resourceUri, 'ui://beyond-token/board.html');
  assert.equal(open._meta['ui/resourceUri'], 'ui://beyond-token/board.html');
  assert.deepEqual((await plain.call('resources/list', {})).result.resources, []);

  const ui = await started(t, { ui: true });
  const uiTools = (await ui.call('tools/list', {})).result.tools;
  const data = uiTools.find((x) => x.name === 'board_data');
  assert.deepEqual(data._meta.ui.visibility, ['app']);
  assert.equal(data.inputSchema.properties.days.maximum, 90);
  const resources = (await ui.call('resources/list', {})).result.resources;
  assert.deepEqual(resources.map((r) => [r.uri, r.mimeType]), [['ui://beyond-token/board.html', 'text/html;profile=mcp-app']]);
});

test('clientSupportsUi: extension capability, mimeTypes check, BEYOND_TOKEN_UI override', () => {
  assert.equal(clientSupportsUi(UI_CAPS, {}), true);
  assert.equal(clientSupportsUi({ extensions: { 'io.modelcontextprotocol/ui': {} } }, {}), true);
  assert.equal(clientSupportsUi({ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/plain'] } } }, {}), false);
  assert.equal(clientSupportsUi({}, {}), false);
  assert.equal(clientSupportsUi({}, { BEYOND_TOKEN_UI: 'on' }), true);
  assert.equal(clientSupportsUi(UI_CAPS, { BEYOND_TOKEN_UI: 'off' }), false);
});

test('model tools return Markdown only, never structuredContent', async (t) => {
  const { tool } = await started(t);
  const calls = [
    ['list_briefs', {}, /# Token之上 · 最近 2 期简报（共 2 期）[\s\S]*\| 2026-11-29 \| 4 \|/],
    ['get_brief', {}, /# 2026-11-29 简报（4 条）[\s\S]*## it-3 · 李银川/],
    ['get_brief', { date: '2026-11-28', item_id: 'it-1' }, /# 齐红威[\s\S]*## 论述逻辑[\s\S]*（最弱一环）[\s\S]*## 主要观点/],
    ['get_debates', {}, /# 议题交锋（活跃 2 个，共 3 个[\s\S]*\| superintelligence-pause \|/],
    ['get_debate_summary', { id: 'superintelligence-pause' }, /# 议题：[\s\S]*## AI 总结（最新/],
    ['get_companies', {}, /# 公司追踪（4 家公司；更新于 2026-11-29）[\s\S]*\| anthropic \| Anthropic \| 1 \| 1 \| 0 \|/],
    ['get_companies', { id: 'google-deepmind' }, /# 公司追踪：Google DeepMind[\s\S]*## 它自己说（1 条）[\s\S]*Ege Erdil/],
    ['search', { query: '齐红威' }, /# 搜索「齐红威」：1 条命中[\s\S]*\| 2026-11-28 \| it-1 \|/],
    ['open_board', {}, /当前客户端不显示看板界面[\s\S]*snapshot --out[\s\S]*# 2026-11-29 简报/],
  ];
  for (const [name, args, pattern] of calls) {
    const result = await tool(name, args);
    assert.equal(result.isError, undefined, `${name}: ${textOf(result)}`);
    assert.equal(result.structuredContent, undefined, name);
    assert.equal(result.content.length, 1, name);
    assert.equal(result.content[0].type, 'text', name);
    assert.match(result.content[0].text, pattern, name);
  }
});

test('get_brief issue view honours limit; get_debates limit; labels come from client.js', async (t) => {
  const { tool } = await started(t);
  const issue = textOf(await tool('get_brief', { date: '2026-11-28', limit: 2 }));
  assert.ok(issue.includes('## it-2'));
  assert.ok(!issue.includes('## it-3'));
  assert.ok(issue.includes('另有 3 条未列出'));
  assert.ok(issue.includes('材料：'));
  const { t: label } = loadClientHelpers();
  assert.equal(label('board.level.full'), '全文或逐字稿');
  const debates = textOf(await tool('get_debates', { status: 'all', limit: 1 }));
  assert.ok(debates.includes('另有 2 个未列出'));
});

test('get_debate_summary: stale summary carries the board prompt; unknown id lists the ids', async (t) => {
  const { tool } = await started(t);
  const stale = textOf(await tool('get_debate_summary', { id: 'embodied-data-route' }));
  assert.ok(stale.includes('已过期'));
  assert.ok(stale.includes('立场已更新，总结将在下次日更时重写'));
  assert.ok(stale.includes('# 议题交锋总结：'));
  assert.ok(stale.includes('引用：data/'));
  const fresh = textOf(await tool('get_debate_summary', { id: 'superintelligence-pause' }));
  assert.ok(!fresh.includes('```text'));
  const unknown = await tool('get_debate_summary', { id: 'nope' });
  assert.equal(unknown.isError, true);
  assert.ok(textOf(unknown).includes('app-vs-model'));
});

test('board_data: full envelope as structuredContent, days default 30, capped at 90', async (t) => {
  const { tool } = await started(t, { ui: true });
  const result = await tool('board_data', { days: 1 });
  assert.equal(result.structuredContent.days.length, 1);
  assert.equal(result.structuredContent.fileCount, 2);
  assert.ok(result.structuredContent.debates);
  assert.ok(result.structuredContent.paths.siteDir);
  const all = await tool('board_data', { days: 500 });
  assert.equal(all.structuredContent.days.length, 2);
  const open = await tool('open_board', {});
  assert.match(textOf(open), /^已在对话里打开 Token之上看板：共 2 期/);
});

test('bad arguments and unknown names: isError text or JSON-RPC errors, never a crash', async (t) => {
  const { tool, call, server } = await started(t);
  const bad = await tool('get_brief', { date: '../../etc/passwd' });
  assert.equal(bad.isError, true);
  assert.match(textOf(bad), /格式不对/);
  const noQuery = await tool('search', {});
  assert.equal(noQuery.isError, true);
  assert.equal((await call('tools/call', { name: 'rm_rf', arguments: {} })).error.code, -32602);
  assert.equal((await call('nope/method', {})).error.code, -32601);
  assert.deepEqual((await call('ping', {})).result, {});
  assert.equal(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal((await server.handle({ id: 1, method: 'ping' })).error.code, -32600);
  assert.equal((await call('resources/read', { uri: 'file:///etc/passwd' })).error.code, -32002);
});

test('settings: no default path; missing or relative gives the setup help; placeholders count as unset; config file works', async (t) => {
  const missing = createServer({ env: isolatedEnv(t) });
  await missing.handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { capabilities: {} } });
  for (const name of ['list_briefs', 'get_brief', 'search', 'open_board']) {
    const result = (await missing.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { query: 'x' } } })).result;
    assert.equal(result.isError, true, name);
    assert.match(textOf(result), /还没有设置简报数据目录[\s\S]*config --data[\s\S]*BEYOND_TOKEN_DATA_DIR[\s\S]*claude plugin configure/, name);
  }

  const relative = createServer({ env: isolatedEnv(t, { BEYOND_TOKEN_DATA_DIR: 'briefing/data' }) });
  const rel = (await relative.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_briefs', arguments: {} } })).result;
  assert.equal(rel.isError, true);
  assert.match(textOf(rel), /不是绝对路径/);

  /* 插件里没填的 ${user_config.dataDir} 当作没设置，转而读设置文件。 */
  const xdg = isolatedEnv(t, { BEYOND_TOKEN_DATA_DIR: '${user_config.dataDir}' });
  assert.equal(resolveDataDir({ env: xdg }).reason, 'missing');
  mkdirSync(join(xdg.XDG_CONFIG_HOME, 'beyond-token'), { recursive: true });
  writeFileSync(configFile(xdg), JSON.stringify({ dataDir: EXAMPLE_DATA }));
  assert.deepEqual(resolveDataDir({ env: xdg }), { ok: true, dataDir: EXAMPLE_DATA, source: configFile(xdg) });
  /* --data 优先于环境变量。 */
  assert.equal(resolveDataDir({ argv: ['--data', '/a/data'], env: { ...xdg, BEYOND_TOKEN_DATA_DIR: '/b/data' } }).dataDir, '/a/data');
});

test('ui resource: one self-contained HTML with React, adapter and client.js inlined, MCP Apps MIME type', async (t) => {
  const { call } = await started(t, { ui: true });
  const content = (await call('resources/read', { uri: 'ui://beyond-token/board.html' })).result.contents[0];
  assert.equal(content.mimeType, 'text/html;profile=mcp-app');
  const html = content.text;
  assert.match(html, /^<!doctype html>/);
  assert.ok(html.includes('"mode":"mcp-app"'));
  assert.ok(html.includes("window.__ModuleLoader__.load({"));
  assert.ok(html.includes('ui/initialize'));
  assert.ok(html.includes('--dsw-alias-bg-base: var(--color-background-primary'));
  assert.equal(html.match(/^<script>/gm).length, 4);
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org)[^"'\s]*\.(js|css)/);
});

test('buildBoardHtml: snapshot embeds the envelope safely; refuses sources with <!--', async (t) => {
  const envelope = { days: [{ date: '2026-01-01', items: [{ headline: '</script><script>alert(1)</script>' }] }] };
  const html = buildBoardHtml({ root: ROOT, mode: 'snapshot', envelope, lang: 'en' });
  assert.ok(html.includes('"lang":"en"'));
  assert.equal(html.match(/<\/script>/g).length, 4);
  assert.ok(html.includes('\\u003c/script\\u003e'));

  const fake = mkdtempSync(join(tmpdir(), 'bt-root-'));
  t.after(() => rmSync(fake, { recursive: true, force: true }));
  mkdirSync(join(fake, 'vendor'));
  mkdirSync(join(fake, 'mcp'));
  writeFileSync(join(fake, 'vendor', 'react.bundle.js'), '');
  writeFileSync(join(fake, 'mcp', 'app-adapter.js'), '');
  writeFileSync(join(fake, 'client.js'), 'var x = "<!--";');
  assert.throws(() => buildBoardHtml({ root: fake, mode: 'mcp-app' }), /<!--/);
});

test('stdio: a real server process answers initialize, tools/list and tools/call line by line', async (t) => {
  const child = spawn(process.execPath, [CLI, 'serve'], { env: { ...process.env, ...isolatedEnv(t, { BEYOND_TOKEN_DATA_DIR: EXAMPLE_DATA }) } });
  t.after(() => child.kill());
  const replies = [];
  let buffer = '';
  const waiters = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) !== -1) {
      replies.push(JSON.parse(buffer.slice(0, at)));
      buffer = buffer.slice(at + 1);
      waiters.splice(0).forEach((w) => w());
    }
  });
  const until = (n) => new Promise((resolve) => {
    const check = () => (replies.length >= n ? resolve() : waiters.push(check));
    check();
  });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  child.stdin.write('this is not json\n');
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_briefs', arguments: { limit: 1 } } });
  await until(4);
  const byId = Object.fromEntries(replies.filter((r) => r.id !== null).map((r) => [r.id, r]));
  assert.equal(byId[1].result.serverInfo.name, 'beyond-token');
  assert.equal(byId[2].result.tools.length, 7);
  assert.match(byId[3].result.content[0].text, /最近 1 期简报/);
  assert.equal(replies.find((r) => r.id === null).error.code, -32700);
});

test('snapshot command: writes a self-contained page from the example data; no data dir gives the setup help', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bt-snap-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'board.html');
  const ok = spawnSync(process.execPath, [CLI, 'snapshot', '--data', EXAMPLE_DATA, '--out', out], { encoding: 'utf8', env: { ...process.env, ...isolatedEnv(t) } });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /2 期，最新 2026-11-29/);
  const html = readFileSync(out, 'utf8');
  assert.ok(html.includes('"mode":"snapshot"'));
  assert.ok(html.includes('"date":"2026-11-29"'));
  assert.ok(html.includes('<title>Token之上 · 2026-11-29</title>'));

  const cleanEnv = { ...process.env, ...isolatedEnv(t) };
  delete cleanEnv.BEYOND_TOKEN_DATA_DIR;
  const missing = spawnSync(process.execPath, [CLI, 'snapshot', '--out', join(dir, 'x.html')], { encoding: 'utf8', env: cleanEnv });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /还没有设置简报数据目录/);
  assert.equal(existsSync(join(dir, 'x.html')), false);

  const badDays = spawnSync(process.execPath, [CLI, 'snapshot', '--data', EXAMPLE_DATA, '--days', '0', '--out', join(dir, 'y.html')], { encoding: 'utf8', env: cleanEnv });
  assert.equal(badDays.status, 1);
});

test('config command: writes the settings file only when asked, and reads it back', async (t) => {
  const xdg = isolatedEnv(t);
  const cleanEnv = { ...process.env, ...xdg };
  delete cleanEnv.BEYOND_TOKEN_DATA_DIR;
  const show = spawnSync(process.execPath, [CLI, 'config'], { encoding: 'utf8', env: cleanEnv });
  assert.match(show.stdout, /还没有设置简报数据目录/);
  assert.equal(existsSync(configFile(xdg)), false);
  const write = spawnSync(process.execPath, [CLI, 'config', '--data', EXAMPLE_DATA], { encoding: 'utf8', env: cleanEnv });
  assert.equal(write.status, 0, write.stderr);
  assert.match(write.stdout, /2 份简报/);
  assert.equal(JSON.parse(readFileSync(configFile(xdg), 'utf8')).dataDir, EXAMPLE_DATA);
  const missingDir = spawnSync(process.execPath, [CLI, 'config', '--data', '/no/such/dir'], { encoding: 'utf8', env: cleanEnv });
  assert.equal(missingDir.status, 1);
});

/* ---------------- 插件清单 ---------------- */

const readJson = (...parts) => JSON.parse(readFileSync(join(ROOT, ...parts), 'utf8'));

test('Claude Code plugin: manifest, marketplace, .mcp.json, command and skill line up', () => {
  const pkg = readJson('package.json');
  const plugin = readJson('.claude-plugin', 'plugin.json');
  assert.equal(plugin.name, 'beyond-token');
  assert.equal(plugin.version, pkg.version);
  assert.equal(plugin.userConfig.dataDir.type, 'directory');
  const market = readJson('.claude-plugin', 'marketplace.json');
  assert.deepEqual(market.plugins.map((p) => [p.name, p.source]), [['beyond-token', './']]);
  const mcp = readJson('.mcp.json').mcpServers['beyond-token'];
  assert.deepEqual(mcp.args, ['${CLAUDE_PLUGIN_ROOT}/bin/beyond-token.mjs', 'serve']);
  assert.equal(mcp.env.BEYOND_TOKEN_DATA_DIR, '${user_config.dataDir}');
  const command = readFileSync(join(ROOT, 'commands', 'token-board.md'), 'utf8');
  assert.match(command, /^---\ndescription: .+\nargument-hint: .+\n---\n/);
  assert.ok(command.includes('$ARGUMENTS'));
  const skill = readFileSync(join(ROOT, 'skills', 'beyond-token', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: beyond-token\ndescription: .+\n---\n/);
  for (const tool of ['list_briefs', 'get_brief', 'search', 'get_debates', 'get_debate_summary', 'open_board']) assert.ok(skill.includes(tool), tool);
});

test('Codex plugin: .codex-plugin manifest points at a cwd-relative server, shared skills and a local marketplace', () => {
  const pkg = readJson('package.json');
  const plugin = readJson('.codex-plugin', 'plugin.json');
  assert.equal(plugin.name, 'beyond-token');
  assert.equal(plugin.version, pkg.version);
  assert.equal(plugin.skills, './skills/');
  assert.equal(plugin.mcpServers, './.codex-mcp.json');
  assert.ok(existsSync(join(ROOT, plugin.interface.composerIcon)));
  const server = readJson('.codex-mcp.json').mcpServers['beyond-token'];
  assert.equal(server.cwd, '.');
  assert.ok(existsSync(join(ROOT, server.args[0])));
  assert.ok(server.env_vars.includes('BEYOND_TOKEN_DATA_DIR'));
  const market = readJson('.agents', 'plugins', 'marketplace.json');
  assert.deepEqual(market.plugins[0].source, { source: 'local', path: './' });
});

test('package files ship everything the MCP server, snapshot and plugins need', () => {
  const files = readJson('package.json').files;
  for (const entry of ['board-host.js', 'client.js', 'mcp', 'bin', 'vendor', 'skills', 'commands', '.claude-plugin', '.codex-plugin', '.mcp.json', '.codex-mcp.json', '.agents']) {
    assert.ok(files.includes(entry), entry);
  }
  assert.ok(!files.includes('dev'), 'dev tools stay out of the package');
  /* vendor 的 React 与 Orca 面板用的是同一份。 */
  assert.equal(readFileSync(join(ROOT, 'vendor', 'react.bundle.js'), 'utf8'), readFileSync(join(ROOT, 'orca-plugin', 'panel', 'vendor', 'react.bundle.js'), 'utf8'));
  void fileURLToPath;
});

test('route companies: example file, one company by id, unknown and malformed ids', async () => {
  const host = loadBoardHost();
  const all = await host.api('companies', { env, params: {} });
  assert.equal(all.ok, true);
  assert.equal(all.value.available, true);
  assert.deepEqual(all.value.ids, ['anthropic', 'openai', 'google-deepmind', 'nvidia']);
  const one = await host.api('companies', { env, params: { id: 'anthropic' } });
  assert.equal(one.value.companies.length, 1);
  assert.equal(one.value.companies[0].own[0].kind, 'essay');
  assert.equal((await host.api('companies', { env, params: { id: 'meta' } })).error.code, 'company-not-found');
  assert.equal((await host.api('companies', { env, params: { id: 'A B' } })).error.code, 'bad-param');
  /* 示例里的总结签名与 client.js 的规则一致。 */
  const { companySummary } = loadClientHelpers();
  assert.deepEqual(all.value.companies.map((c) => companySummary(c).state), ['fresh', 'missing', 'missing', 'missing']);
});

test('get_companies: overview table, one company with essays, sides, tensions and limit; missing file; unknown id', async (t) => {
  const { tool } = await started(t);
  const overview = textOf(await tool('get_companies', {}));
  assert.ok(overview.includes('| nvidia | 英伟达 | 0 | 0 | 0 |'));
  assert.ok(overview.includes('- **Anthropic**：示例数据里只有一篇署名长文'));
  assert.ok(overview.includes('get_companies（id）'));

  const anthropic = textOf(await tool('get_companies', { id: 'anthropic' }));
  assert.match(anthropic, /## AI 总结（最新，写于 2026-11-29）/);
  assert.match(anthropic, /- \*\*整体口径\*\*：/);
  assert.match(anthropic, /2024-10-11 · Dario Amodei（Anthropic CEO）〔长文 · 模型〕：《Machines of Loving Grace》.*（原文 https:\/\/www\.darioamodei\.com\/essay\/machines-of-loving-grace）/);
  assert.match(anthropic, /## 别人怎么说它（1 条）\n\n- 2026-11-28 · Gabe Greenberg（G2i 创始人兼 CEO）〔中性 · 商业模式〕：.*（2026-11-28 it-2）/);
  assert.match(anthropic, /## 对不上的地方\n\n它自己说的和别人说的暂时没有对不上的地方/);

  const openai = textOf(await tool('get_companies', { id: 'openai' }));
  assert.ok(openai.includes('## AI 总结（还没有总结）'));
  assert.ok(openai.includes('简报里还没有这家公司自己人的访谈或发文。'));

  const unknown = await tool('get_companies', { id: 'meta' });
  assert.equal(unknown.isError, true);
  assert.ok(textOf(unknown).includes('anthropic、openai、google-deepmind、nvidia'));

  /* 没有 companies.json：说明文件不在，不报错。 */
  const dir = mkdtempSync(join(tmpdir(), 'bt-noco-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(EXAMPLE_DATA, join(dir, 'data'), { recursive: true });
  const bare = await started(t, { extraEnv: { BEYOND_TOKEN_DATA_DIR: join(dir, 'data') } });
  const missing = await bare.tool('get_companies', { id: 'anthropic' });
  assert.equal(missing.isError, undefined);
  assert.ok(textOf(missing).includes('还没有 companies.json'));
});

test('get_companies: limit caps each side and says how many were left out', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bt-colimit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(EXAMPLE_DATA, join(dir, 'data'), { recursive: true });
  const own = Array.from({ length: 5 }, (_, i) => ({ date: `2026-11-2${i}`, kind: 'essay', who: 'Dario Amodei', title: `E${i}`, url: `https://example.com/${i}`, claim: 'c' }));
  own.push({ date: '2025-01-01', date_precision: 'month', kind: 'essay', who: 'Dario Amodei', title: 'Monthly', url: 'https://example.com/m', claim: 'c' });
  writeFileSync(join(dir, 'companies.json'), JSON.stringify({ updated: '2026-11-29', companies: [
    { id: 'anthropic', own, others: [], tensions: [{ kind: 'shift', text: '口风变了', refs: [{ date: '2026-11-28', item: 'it-2' }, { date: '2026-11-20', url: 'https://example.com/0' }] }] },
    { id: 'openai', own: [], others: [], tensions: [{ kind: 'vs_others', text: '跨公司', refs: [{ date: '2025-01-01', url: 'https://example.com/m' }] }] },
  ] }));
  const { tool } = await started(t, { extraEnv: { BEYOND_TOKEN_DATA_DIR: join(dir, 'data') } });
  const text = textOf(await tool('get_companies', { id: 'anthropic', limit: 2 }));
  assert.ok(text.includes('## 它自己说（6 条）'));
  assert.ok(text.includes('《E4》'));
  assert.ok(text.includes('《E3》'));
  assert.ok(!text.includes('《E2》'));
  assert.ok(text.includes('另有 4 条未列出'));
  assert.ok(text.includes('- 【口风变了】口风变了（出处：2026-11-28 it-2、2026-11-20 https://example.com/0）'));
  /* 只知道月份的长文只写到月。 */
  const all = textOf(await tool('get_companies', { id: 'anthropic', limit: 50 }));
  assert.ok(all.includes('- 2025-01 · Dario Amodei〔长文〕：《Monthly》c（原文 https://example.com/m）'));
  const cross = textOf(await tool('get_companies', { id: 'openai' }));
  assert.ok(cross.includes('（出处：2025-01-01 https://example.com/m）'));
});
