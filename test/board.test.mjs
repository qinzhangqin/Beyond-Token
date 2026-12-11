/**
 * Integration tests for the Host half of Beyond-Token: the single read-only
 * board route, its two data sources (config.dataDir direct mode and workspace
 * scan), explicit project overrides, error codes, and clean unload.
 *
 * The fake context exposes no LLM service, no tool registry and no store, so
 * any path that tried to reach a model or write a file would throw instead of
 * passing silently.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { apply, inject } from '../index.js';

const BOARD_PATH = '/api/beyond-token/board';
const COMPANIES_PATH = '/api/beyond-token/companies';

/**
 * Build one fake Host context plus the resources the plugin registers.
 * @param {{ workspaces?: Array<{id: string, title: string, path: string}>, sessions?: Map<string, {id: string, cwd: string}> }} [options] - fixtures.
 * @returns {object} the harness.
 */
function createHarness(options = {}) {
  const workspaces = options.workspaces ?? [];
  const sessions = options.sessions ?? new Map();
  const routes = new Map();
  const disposers = [];

  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route);
          return async () => {
            routes.delete(route.path);
          };
        },
      },
    },
    sessions: {
      get(id) {
        return sessions.get(id);
      },
    },
    workingDirectory: {
      get(session) {
        return session.cwd;
      },
    },
    workspaceRegistry: {
      get(id) {
        return workspaces.find((workspace) => workspace.id === id);
      },
      async resolveByPath(path) {
        return workspaces.find((workspace) => workspace.path === path);
      },
      async list() {
        return workspaces;
      },
    },
    effect(factory) {
      const disposer = factory();
      if (typeof disposer === 'function') disposers.push(disposer);
      return disposer;
    },
  };

  return {
    ctx,
    routes,
    async unload() {
      for (const dispose of disposers.reverse()) await dispose();
    },
  };
}

/**
 * Call the board route through the registered (guarded) handler.
 * @param {object} harness - the fake context harness.
 * @param {string} [query] - query string including the leading '?'.
 * @returns {Promise<{status: number, body: object}>} the parsed response.
 */
async function callBoard(harness, query = '') {
  const route = harness.routes.get(BOARD_PATH);
  assert.ok(route, 'board route must be registered');
  const response = await route.fetch(new Request(`http://localhost${BOARD_PATH}${query}`));
  return { status: response.status, body: await response.json() };
}

/**
 * Make a fresh temporary directory and register its removal.
 * @param {import('node:test').TestContext} t - the running test.
 * @returns {Promise<string>} the absolute temporary directory.
 */
async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'beyond-token-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Write one brief file into a data directory.
 * @param {string} dataDir - absolute directory holding *.brief.json.
 * @param {string} date - the brief date, also the file stem.
 * @param {object} [brief] - full payload override.
 */
async function writeBrief(dataDir, date, brief) {
  await mkdir(dataDir, { recursive: true });
  const payload = brief ?? { schema: 2, date, items: [{ headline: `判断 ${date}`, access_level: 'summary' }] };
  await writeFile(join(dataDir, `${date}.brief.json`), JSON.stringify(payload), 'utf8');
}

/** Write a raw text file (used for corrupt JSON fixtures). */
async function writeRaw(dataDir, name, text) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(join(dataDir, name), text, 'utf8');
}

test('inject declares exactly the four host services', () => {
  assert.deepEqual(inject, ['connection', 'workspaceRegistry', 'sessions', 'workingDirectory']);
});

test('direct mode: config.dataDir reads briefs descending and topics from the parent', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'briefing', 'data');
  await writeBrief(dataDir, '2026-11-28');
  await writeBrief(dataDir, '2026-11-29');
  const topics = { bizmodel: { name: '商业模式', short: '商业', desc: 'd', color: '#123456' } };
  await writeFile(join(root, 'briefing', 'topics.json'), JSON.stringify(topics), 'utf8');

  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { status, body } = await callBoard(harness);

  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.value.fileCount, 2);
  assert.deepEqual(body.value.days.map((day) => day.date), ['2026-11-29', '2026-11-28']);
  assert.deepEqual(body.value.topics, topics);
  assert.deepEqual(body.value.warnings, []);
  assert.equal(body.value.dataDir, dataDir);
  assert.equal(body.value.project.key, `path:${join(root, 'briefing')}`);
  assert.equal(body.value.project.title, 'briefing');
  assert.ok(typeof body.value.generatedAt === 'string');
});

test('direct mode: config.topicsFile overrides the default topics location', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'data');
  await writeBrief(dataDir, '2026-11-28');
  const topicsFile = join(root, 'elsewhere', 'topics.json');
  await mkdir(join(root, 'elsewhere'), { recursive: true });
  const topics = { capital: { name: '资本', short: '资本', desc: 'd', color: '#654321' } };
  await writeFile(topicsFile, JSON.stringify(topics), 'utf8');

  const harness = createHarness();
  apply(harness.ctx, { dataDir, topicsFile });
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.topics, topics);
});

test('workspace scan: picks the first registered workspace that has briefs', async (t) => {
  const root = await tempDir(t);
  const emptyWs = join(root, 'empty-ws');
  const briefWs = join(root, 'brief-ws');
  await mkdir(emptyWs, { recursive: true });
  await writeBrief(join(briefWs, 'briefing', 'data'), '2026-11-29');

  const harness = createHarness({
    workspaces: [
      { id: 'ws-empty', title: 'Empty', path: emptyWs },
      { id: 'ws-brief', title: 'Brief', path: briefWs },
    ],
  });
  apply(harness.ctx, {});
  const { status, body } = await callBoard(harness);

  assert.equal(status, 200);
  assert.equal(body.value.project.key, 'ws:ws-brief');
  assert.equal(body.value.project.workspaceId, 'ws-brief');
  assert.equal(body.value.fileCount, 1);
  assert.equal(body.value.dataDir, join(briefWs, 'briefing', 'data'));
});

test('explicit projectKey: ws: resolves the registry, path: resolves an unregistered directory', async (t) => {
  const root = await tempDir(t);
  const registered = join(root, 'registered');
  const loose = join(root, 'loose');
  await writeBrief(join(registered, 'briefing', 'data'), '2026-11-28');
  await writeBrief(join(loose, 'briefing', 'data'), '2026-11-29');

  const harness = createHarness({
    workspaces: [{ id: 'ws-reg', title: 'Registered', path: registered }],
  });
  apply(harness.ctx, {});

  const byWs = await callBoard(harness, '?projectKey=ws:ws-reg');
  assert.equal(byWs.status, 200);
  assert.equal(byWs.body.value.project.key, 'ws:ws-reg');
  assert.equal(byWs.body.value.days[0].date, '2026-11-28');

  const byPath = await callBoard(harness, `?projectKey=${encodeURIComponent(`path:${loose}`)}`);
  assert.equal(byPath.status, 200);
  assert.equal(byPath.body.value.project.key, `path:${loose}`);
  assert.equal(byPath.body.value.project.workspaceId, null);
  assert.equal(byPath.body.value.days[0].date, '2026-11-29');
});

test('explicit sessionId resolves the session working directory', async (t) => {
  const root = await tempDir(t);
  const wsDir = join(root, 'session-ws');
  await writeBrief(join(wsDir, 'briefing', 'data'), '2026-11-29');
  const harness = createHarness({
    workspaces: [{ id: 'ws-s', title: 'Session WS', path: wsDir }],
    sessions: new Map([['sess-1', { id: 'sess-1', cwd: wsDir }]]),
  });
  apply(harness.ctx, {});
  const { status, body } = await callBoard(harness, '?sessionId=sess-1');
  assert.equal(status, 200);
  assert.equal(body.value.project.key, 'ws:ws-s');
});

test('error codes: board-no-data, board-empty, board-missing', async (t) => {
  const root = await tempDir(t);

  // No workspace has any brief -> board-no-data.
  const emptyHarness = createHarness({ workspaces: [] });
  apply(emptyHarness.ctx, {});
  const noData = await callBoard(emptyHarness);
  assert.equal(noData.status, 404);
  assert.equal(noData.body.ok, false);
  assert.equal(noData.body.error.code, 'board-no-data');

  // Data directory exists but holds no brief -> board-empty.
  const emptyDir = join(root, 'empty-data');
  await mkdir(emptyDir, { recursive: true });
  const emptyDirHarness = createHarness();
  apply(emptyDirHarness.ctx, { dataDir: emptyDir });
  const empty = await callBoard(emptyDirHarness);
  assert.equal(empty.status, 404);
  assert.equal(empty.body.error.code, 'board-empty');

  // Data directory does not exist -> board-missing, message names the path.
  const missingDir = join(root, 'does-not-exist');
  const missingHarness = createHarness();
  apply(missingHarness.ctx, { dataDir: missingDir });
  const missing = await callBoard(missingHarness);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'board-missing');
  assert.ok(missing.body.error.message.includes(missingDir));
});

test('explicit project failures: bad-project 400, workspace-gone 409, board-no-project 409', async (t) => {
  const harness = createHarness({ workspaces: [] });
  apply(harness.ctx, {});

  const bad = await callBoard(harness, '?projectKey=nonsense');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'bad-project');

  const gone = await callBoard(harness, '?projectKey=ws:missing');
  assert.equal(gone.status, 409);
  assert.equal(gone.body.error.code, 'workspace-gone');

  const noProject = await callBoard(harness, '?sessionId=unknown-session');
  assert.equal(noProject.status, 409);
  assert.equal(noProject.body.error.code, 'board-no-project');
});

test('corrupt and incomplete briefs go to warnings without sinking the board', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'data');
  await writeBrief(dataDir, '2026-11-29');
  await writeRaw(dataDir, '2026-11-28.brief.json', '{ this is not json');
  await writeRaw(dataDir, '2026-11-27.brief.json', JSON.stringify({ date: '2026-11-27' })); // no items

  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { status, body } = await callBoard(harness);

  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.value.fileCount, 3);
  assert.deepEqual(body.value.days.map((day) => day.date), ['2026-11-29']);
  assert.equal(body.value.warnings.length, 2);
  assert.ok(body.value.warnings.some((w) => w.includes('2026-11-28.brief.json')));
  assert.ok(body.value.warnings.some((w) => w.includes('2026-11-27.brief.json')));
});

test('missing topics.json yields an empty topics object', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'data');
  await writeBrief(dataDir, '2026-11-29');
  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.topics, {});
});

test('unload: effect disposers unregister the route', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'data');
  await writeBrief(dataDir, '2026-11-29');
  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  assert.equal(harness.routes.size, 2);
  assert.ok(harness.routes.has(BOARD_PATH));
  assert.ok(harness.routes.has(COMPANIES_PATH));

  await harness.unload();
  assert.equal(harness.routes.size, 0);
  assert.equal(harness.routes.has(BOARD_PATH), false);
});

/* ---- 议题交锋 debates.json：与 topics.json 同级，进 board 信封的 debates 字段 ---- */

const DEBATES = {
  updated: '2026-11-29',
  window_days: 7,
  debates: [{
    id: 'd1', title: '议题', question: '问题？', check: '检验节点', first_seen: '2026-11-28', last_seen: '2026-11-29', status: 'active',
    sides: [
      { stance: '甲', who: 'A', date: '2026-11-29', item: 'it-1', claim: '主张甲' },
      { stance: '乙', who: 'B', date: '2026-11-28', item: 'it-1', claim: '主张乙' },
    ],
  }],
};

test('direct mode: debates.json beside topics.json lands in the envelope', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'briefing', 'data');
  await writeBrief(dataDir, '2026-11-29');
  await writeFile(join(root, 'briefing', 'debates.json'), JSON.stringify(DEBATES), 'utf8');
  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.debates, DEBATES);
  assert.deepEqual(body.value.warnings, []);
});

test('workspace scan: debates.json is read from <workspace>/briefing', async (t) => {
  const root = await tempDir(t);
  const ws = join(root, 'ws');
  await writeBrief(join(ws, 'briefing', 'data'), '2026-11-29');
  await writeFile(join(ws, 'briefing', 'debates.json'), JSON.stringify(DEBATES), 'utf8');
  const harness = createHarness({ workspaces: [{ id: 'ws-1', title: 'WS', path: ws }] });
  apply(harness.ctx, {});
  const { body } = await callBoard(harness);
  assert.equal(body.value.debates.debates[0].id, 'd1');
});

test('missing debates.json: debates is null and no warning', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'data');
  await writeBrief(dataDir, '2026-11-29');
  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { status, body } = await callBoard(harness);
  assert.equal(status, 200);
  assert.equal(body.value.debates, null);
  assert.deepEqual(body.value.warnings, []);
});

test('corrupt or shapeless debates.json: debates is null and a warning names the file', async (t) => {
  for (const text of ['{ not json', JSON.stringify({ updated: '2026-11-29' })]) {
    const root = await tempDir(t);
    const dataDir = join(root, 'data');
    await writeBrief(dataDir, '2026-11-29');
    await writeRaw(root, 'debates.json', text);
    const harness = createHarness();
    apply(harness.ctx, { dataDir });
    const { status, body } = await callBoard(harness);
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.value.debates, null);
    assert.equal(body.value.days.length, 1);
    assert.equal(body.value.warnings.length, 1);
    assert.ok(body.value.warnings[0].startsWith('debates.json'));
  }
});

/* 共享核心 board-host.js（Orca 插件用）：按 worker 的方式用 new Function 装载 CommonJS 源码。 */
async function loadBoardHost() {
  const { readFile } = await import('node:fs/promises');
  const { createRequire } = await import('node:module');
  const source = await readFile(new URL('../board-host.js', import.meta.url), 'utf8');
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, createRequire(import.meta.url));
  return module.exports;
}

test('board-host.js: debates read from briefingDir, missing → null, corrupt → warning', async (t) => {
  const host = await loadBoardHost();
  const root = await tempDir(t);
  const briefingDir = join(root, 'briefing');
  const dataDir = join(briefingDir, 'data');
  await writeBrief(dataDir, '2026-11-29');
  const env = { dataDir, briefingDir, topicsPath: join(briefingDir, 'topics.json') };

  const missing = await host.api('board', { env });
  assert.equal(missing.ok, true);
  assert.equal(missing.value.debates, null);
  assert.deepEqual(missing.value.warnings, []);

  await writeFile(join(briefingDir, 'debates.json'), JSON.stringify(DEBATES), 'utf8');
  const present = await host.api('board', { env });
  assert.deepEqual(present.value.debates, DEBATES);
  assert.deepEqual(present.value.warnings, []);

  // 没有 briefingDir 时退回 dataDir 上一级。
  const fallback = await host.api('board', { env: { dataDir } });
  assert.deepEqual(fallback.value.debates, DEBATES);

  await writeFile(join(briefingDir, 'debates.json'), '[broken', 'utf8');
  const corrupt = await host.api('board', { env });
  assert.equal(corrupt.ok, true);
  assert.equal(corrupt.value.debates, null);
  assert.equal(corrupt.value.days.length, 1);
  assert.ok(corrupt.value.warnings.some((w) => w.startsWith('debates.json')));
});

/* ---- 总结提示词：宿主给绝对路径（paths），前端用它引用本地文件 ---- */

test('paths: both hosts report dataDir, briefingDir, siteDir and the rendered site dates', async (t) => {
  const root = await tempDir(t);
  const briefingDir = join(root, 'my briefing', '简报');
  const dataDir = join(briefingDir, 'data');
  await writeBrief(dataDir, '2026-11-29');
  await writeRaw(join(briefingDir, 'site'), '2026-11-28.html', '<html></html>');
  await writeRaw(join(briefingDir, 'site'), 'index.html', '<html></html>');
  const expected = { dataDir, briefingDir, siteDir: join(briefingDir, 'site'), siteDates: ['2026-11-28'] };

  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.paths, expected);

  const host = await loadBoardHost();
  const answer = await host.api('board', { env: { dataDir, briefingDir } });
  assert.deepEqual(answer.value.paths, expected);
});

test('paths: workspace mode points at <workspace>/briefing; no site dir gives no dates', async (t) => {
  const root = await tempDir(t);
  const ws = join(root, 'ws');
  await writeBrief(join(ws, 'briefing', 'data'), '2026-11-29');
  const harness = createHarness({ workspaces: [{ id: 'ws-1', title: 'WS', path: ws }] });
  apply(harness.ctx, {});
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.paths, {
    dataDir: join(ws, 'briefing', 'data'),
    briefingDir: join(ws, 'briefing'),
    siteDir: join(ws, 'briefing', 'site'),
    siteDates: [],
  });
});

/** 同 loadBoardHost，供文件后部的测试使用。 */
const loadBoardHost_ = loadBoardHost;

/** 装载 client.js（假的模块加载器与 React），取出纯函数 debatePrompt。 */
async function loadClientModule() {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  let captured = null;
  const fakeWindow = { __ModuleLoader__: { load(mod) { captured = mod; } } };
  new Function('window', source)(fakeWindow);
  const React = { createElement() { return null; }, Fragment: 'fragment' };
  return captured.factory((name) => {
    assert.equal(name, 'react');
    return React;
  });
}

test('debatePrompt: cites each side by data file + item id, absolute path, encoded file:// link and site page', async () => {
  const { debatePrompt } = await loadClientModule();
  const paths = {
    dataDir: '/Users/demo user/Shared Folder/研究/briefing/data',
    briefingDir: '/Users/demo user/Shared Folder/研究/briefing',
    siteDir: '/Users/demo user/Shared Folder/研究/briefing/site',
    siteDates: ['2026-11-29'],
  };
  const days = [{ date: '2026-11-29', items: [{ id: 'it-1', headline: '条目甲的题头' }] }];
  const text = debatePrompt(DEBATES.debates, { paths, days, updated: DEBATES.updated, windowDays: 7 });

  assert.match(text, /^# 议题交锋总结：议题/);
  assert.ok(text.includes('- 问题：问题？'));
  assert.ok(text.includes('- 检验节点：检验节点'));
  assert.ok(text.includes('立场「甲」'));
  assert.ok(text.includes('A（2026-11-29）：主张甲'));
  assert.ok(text.includes('原条目：条目甲的题头'));
  assert.ok(text.includes('引用：data/2026-11-29.brief.json 条目 it-1'));
  assert.ok(text.includes('引用：data/2026-11-28.brief.json 条目 it-1'));
  assert.ok(text.includes('路径：/Users/demo user/Shared Folder/研究/briefing/data/2026-11-29.brief.json'));
  const encoded = 'file:///Users/demo%20user/Shared%20Folder/%E7%A0%94%E7%A9%B6/briefing';
  assert.ok(text.includes(`链接：${encoded}/data/2026-11-29.brief.json`));
  // 网页版只对存在的日期给出，并带条目锚点。
  assert.ok(text.includes('网页：/Users/demo user/Shared Folder/研究/briefing/site/2026-11-29.html#it-1'));
  assert.ok(text.includes(`网页链接：${encoded}/site/2026-11-29.html#it-1`));
  assert.ok(!text.includes('site/2026-11-28.html'));
  // 要求：分歧实质、证据强弱、下一步材料。
  for (const ask of ['分歧的实质', '证据更硬', '下一步该追的材料']) assert.ok(text.includes(ask), ask);
  assert.ok(!text.includes('共同的分歧根源'), 'single-debate prompt has no cross-debate ask');
});

test('debatePrompt: several debates are numbered; without paths only relative refs are given', async () => {
  const { debatePrompt } = await loadClientModule();
  const two = [DEBATES.debates[0], { ...DEBATES.debates[0], id: 'd2', title: '议题二', status: 'cooling' }];
  const text = debatePrompt(two, {});
  assert.match(text, /^# 议题交锋总结（2 个议题）/);
  assert.ok(text.includes('## 议题 1：议题'));
  assert.ok(text.includes('## 议题 2：议题二'));
  assert.ok(text.includes('- 状态：降温'));
  assert.ok(text.includes('共同的分歧根源'));
  assert.ok(text.includes('引用：data/2026-11-29.brief.json 条目 it-1'));
  assert.ok(!text.includes('file://'));
  assert.ok(!text.includes('路径：'));
});

test('debateSignature: sides as date|item|who, sorted by code point, joined by newlines', async () => {
  const { debateSignature } = await loadClientModule();
  const debate = {
    sides: [
      { who: '齐红威', date: '2026-11-29', item: 'it-3', claim: '说法不进签名' },
      { who: '李银川', date: '2026-11-29', item: 'it-3' },
      { who: 'Ege Erdil', date: '2026-11-28', item: 'it-3' },
    ],
  };
  // 李（U+674E）排在齐（U+9F50）前面；日期先比，所以 11-28 在最前。
  assert.equal(debateSignature(debate), '2026-11-28|it-3|Ege Erdil\n2026-11-29|it-3|李银川\n2026-11-29|it-3|齐红威');
  // 与 sides 的先后无关，与 stance、claim 无关。
  const shuffled = { sides: [debate.sides[2], { ...debate.sides[0], stance: '另一个立场', claim: '换了说法' }, debate.sides[1]] };
  assert.equal(debateSignature(shuffled), debateSignature(debate));
  // 按码点排序（与 Python sorted 一致）：U+FF5E 在扩展区的 U+20000 之前；按 UTF-16 代码单元排会反过来。
  const astral = { sides: [{ who: '\u{20000}', date: 'd', item: 'i' }, { who: '～', date: 'd', item: 'i' }] };
  assert.equal(debateSignature(astral), 'd|i|～\nd|i|\u{20000}');
  // 缺字段写成空串；没有 sides 或不是对象的 side 不进签名。
  assert.equal(debateSignature({ sides: [{ who: 'A' }, null, 'x'] }), '||A');
  assert.equal(debateSignature({}), '');
});

test('debateSummary: fresh when the signature matches, stale when the sides changed, missing without content', async () => {
  const { debateSummary, debateSignature } = await loadClientModule();
  const base = {
    sides: [
      { stance: '甲', who: 'A', date: '2026-11-29', item: 'it-1' },
      { stance: '乙', who: 'B', date: '2026-11-28', item: 'it-2' },
    ],
  };
  const summary = { updated: '2026-11-29', signature: debateSignature(base), crux: ' 实质 ', stronger: '更硬', next: ['追甲', '', 3, '追乙'], check: '检验' };
  const fresh = debateSummary({ ...base, summary });
  assert.equal(fresh.state, 'fresh');
  assert.equal(fresh.summary.crux, '实质');
  assert.deepEqual(fresh.summary.next, ['追甲', '追乙']);
  assert.equal(fresh.summary.updated, '2026-11-29');

  // 新增一方、换了条目：签名对不上，旧总结照常返回。
  const added = { ...base, sides: [...base.sides, { stance: '乙', who: 'C', date: '2026-11-30', item: 'it-1' }], summary };
  assert.equal(debateSummary(added).state, 'stale');
  assert.equal(debateSummary(added).summary.crux, '实质');
  const moved = { sides: [base.sides[0], { ...base.sides[1], item: 'it-9' }], summary };
  assert.equal(debateSummary(moved).state, 'stale');
  // 没写签名也算过期。
  assert.equal(debateSummary({ ...base, summary: { ...summary, signature: undefined } }).state, 'stale');
  // next 写成一个字符串时收成一条。
  assert.deepEqual(debateSummary({ ...base, summary: { ...summary, next: '只有一条' } }).summary.next, ['只有一条']);

  // 缺失：没有 summary、不是对象、四个正文字段都空。
  for (const value of [undefined, null, 'text', [], {}, { signature: debateSignature(base), crux: ' ', next: [] }]) {
    const got = debateSummary({ ...base, summary: value });
    assert.equal(got.state, 'missing', JSON.stringify(value));
    assert.equal(got.summary, null);
  }
});

test('overviewSignature / debateOverview: active debates by id, each id + summary.signature, joined by a blank line', async () => {
  const { overviewSignature, debateOverview, debateSignature } = await loadClientModule();
  const one = { id: '议题乙', status: 'active', sides: [{ who: '乙', date: 'd', item: 'i' }] };
  one.summary = { signature: debateSignature(one), crux: 'x' };
  const two = { id: 'alpha', status: 'active', sides: [{ who: '甲', date: 'd', item: 'i' }] };
  const cool = { id: 'zzz', status: 'cooling', sides: [], summary: { signature: 's', crux: 'y' } };
  const debates = [one, cool, two];
  // alpha 在「议」之前；没有总结的议题签名为空串；降温的不算。
  assert.equal(overviewSignature(debates), 'alpha\n\n\n议题乙\nd|i|乙');

  const file = { debates, overview: { updated: '2026-12-10', signature: overviewSignature(debates), text: ' 总览 ' } };
  assert.deepEqual(debateOverview(file), { overview: { updated: '2026-12-10', text: '总览', signature: file.overview.signature }, state: 'fresh' });
  // 某个活跃议题的总结重写了：总览过期。降温议题的总结变了不影响。
  assert.equal(debateOverview({ ...file, debates: [{ ...one, summary: { ...one.summary, signature: '新' } }, cool, two] }).state, 'stale');
  assert.equal(debateOverview({ ...file, debates: [one, { ...cool, summary: { signature: '新', crux: 'y' } }, two] }).state, 'fresh');
  // 新增活跃议题：总览过期。
  assert.equal(debateOverview({ ...file, debates: [...debates, { id: 'beta', sides: [] }] }).state, 'stale');
  // 缺失：没有 overview、text 为空、文件为 null。
  assert.equal(debateOverview({ debates }).state, 'missing');
  assert.equal(debateOverview({ debates, overview: { text: '  ', signature: '' } }).state, 'missing');
  assert.equal(debateOverview(null).state, 'missing');
});

test('examples/briefing/debates.json: summaries and overview follow the rules, one summary is stale on purpose', async () => {
  const { readFile } = await import('node:fs/promises');
  const { debateSummary, debateOverview } = await loadClientModule();
  const file = JSON.parse(await readFile(new URL('../examples/briefing/debates.json', import.meta.url), 'utf8'));
  const states = Object.fromEntries(file.debates.map((one) => [one.id, debateSummary(one).state]));
  assert.deepEqual(states, { 'superintelligence-pause': 'fresh', 'embodied-data-route': 'stale', 'app-vs-model': 'fresh' });
  assert.equal(debateOverview(file).state, 'fresh');
  for (const one of file.debates) {
    const { summary } = debateSummary(one);
    assert.ok(summary.crux && summary.stronger && summary.check, one.id);
    assert.ok(summary.next.length >= 1 && summary.next.length <= 3, one.id);
    assert.match(one.summary.updated, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('mark: masthead, sidebar entry, icon.svg and the Orca panel icon draw one and the same path', async () => {
  const { readFile } = await import('node:fs/promises');
  const client = await loadClientModule();
  assert.match(client.mark, /^M[\dMmHhVvLlZz .,-]+$/);

  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  /* 页内不再另画图形：刊头和侧栏入口都只引用 BOARD_MARK，没有第二份坐标。 */
  assert.equal(source.match(/h\('path', \{ d: BOARD_MARK \}\)/g)?.length, 2);
  assert.doesNotMatch(source, /h\('rect'/);

  const svg = await readFile(new URL('../icon.svg', import.meta.url), 'utf8');
  assert.deepEqual([...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]), [client.mark]);

  const manifest = JSON.parse(await readFile(new URL('../orca-plugin/orca-plugin.json', import.meta.url), 'utf8'));
  const icons = manifest.contributes.panels.map((panel) => panel.icon);
  assert.deepEqual(icons, [{ path: client.mark, viewBox: '0 0 24 24', mode: 'fill' }]);
});

/* ---- 两个宿主走同一核心：DSH index.js 只解析 env，读数据全在 board-host.js ---- */

/** Orca worker 给共享核心的 env（与 orca-plugin/src/worker.ts 一致）。 */
function orcaEnv(dataDir) {
  const briefingDir = dirname(dataDir);
  return {
    dataDir,
    topicsPath: join(briefingDir, 'topics.json'),
    briefingDir,
    favoritesPath: join(briefingDir, 'favorites.json'),
    now: new Date().toISOString(),
  };
}

/** 去掉每次都不同的 generatedAt，便于比对两个宿主的信封。 */
function stable(answer) {
  if (!answer?.ok) return answer;
  const { generatedAt, ...rest } = answer.value;
  assert.ok(typeof generatedAt === 'string');
  return { ok: true, value: rest };
}

test('shared core: index.js loads board-host.js the same way the Orca worker does', async () => {
  const { loadBoardHost } = await import('../index.js');
  const viaDsh = loadBoardHost();
  const viaOrca = await loadBoardHost_();
  assert.deepEqual(Object.keys(viaDsh).sort(), Object.keys(viaOrca).sort());
  for (const name of ['api', 'readBoard', 'readDebates', 'readPaths', 'hasBriefs', 'makeProject', 'normalizePath']) {
    assert.equal(typeof viaDsh[name], 'function', name);
  }
});

test('shared core: index.js reads no briefing data itself', async () => {
  const { readFile } = await import('node:fs/promises');
  // 只看代码，不看注释。
  const source = (await readFile(new URL('../index.js', import.meta.url), 'utf8'))
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /fs\/promises/);
  assert.doesNotMatch(source, /\breaddir\b/);
  assert.doesNotMatch(source, /JSON\.parse/);
  assert.doesNotMatch(source, /debates\.json/);
  // 唯一的文件读取是装载 board-host.js。
  assert.equal(source.match(/readFileSync\(/g)?.length, 1);
  assert.match(source, /new URL\('\.\/board-host\.js', import\.meta\.url\)/);
});

test('shared core: DSH direct mode and Orca give the same envelope for the same directory', async (t) => {
  const host = await loadBoardHost_();
  const root = await tempDir(t);
  const briefingDir = join(root, '研究 briefing');
  const dataDir = join(briefingDir, 'data');
  await writeBrief(dataDir, '2026-11-27');
  await writeBrief(dataDir, '2026-11-29');
  await writeRaw(dataDir, '2026-11-28.brief.json', '{ broken');
  await writeRaw(dataDir, '2026-11-26.brief.json', JSON.stringify({ date: '2026-11-26' }));
  await writeFile(join(briefingDir, 'topics.json'), JSON.stringify({ capital: { name: '资本' } }), 'utf8');
  await writeFile(join(briefingDir, 'debates.json'), JSON.stringify(DEBATES), 'utf8');
  await writeRaw(join(briefingDir, 'site'), '2026-11-29.html', '<html></html>');

  const harness = createHarness();
  apply(harness.ctx, { dataDir });
  const dsh = await callBoard(harness);
  const orca = await host.api('board', { method: 'GET', params: {}, env: orcaEnv(dataDir) });

  assert.equal(dsh.status, 200);
  assert.deepEqual(stable(dsh.body), stable(orca));
  assert.equal(orca.value.days.length, 2);
  assert.equal(orca.value.warnings.length, 2);
  assert.deepEqual(orca.value.paths.siteDates, ['2026-11-29']);

  // 坏的 debates.json：两边同样跳过并给同一条警告。
  await writeFile(join(briefingDir, 'debates.json'), '[', 'utf8');
  const dsh2 = await callBoard(harness);
  const orca2 = await host.api('board', { env: orcaEnv(dataDir) });
  assert.deepEqual(stable(dsh2.body), stable(orca2));
  assert.equal(orca2.value.debates, null);
});

test('shared core: failures carry the same code from both hosts; DSH adds the HTTP status and its own setup hint', async (t) => {
  const host = await loadBoardHost_();
  const root = await tempDir(t);
  const emptyDir = join(root, 'empty', 'data');
  await mkdir(emptyDir, { recursive: true });
  const missingDir = join(root, 'missing', 'data');

  for (const [dataDir, code] of [[emptyDir, 'board-empty'], [missingDir, 'board-missing']]) {
    const harness = createHarness();
    apply(harness.ctx, { dataDir });
    const dsh = await callBoard(harness);
    const orca = await host.api('board', { env: orcaEnv(dataDir) });
    assert.equal(dsh.status, 404);
    assert.equal(dsh.body.ok, false);
    assert.equal(orca.ok, false);
    assert.equal(dsh.body.error.code, code);
    assert.equal(orca.error.code, code);
    assert.ok(dsh.body.error.message.includes(dataDir));
    assert.ok(orca.error.message.includes(dataDir));
  }

  // board-missing：DSH 指向 config.dataDir，Orca 保留原来的设置提示。
  const harness = createHarness();
  apply(harness.ctx, { dataDir: missingDir });
  const dsh = await callBoard(harness);
  assert.ok(dsh.body.error.message.includes('config.dataDir'));
  const orca = await host.api('board', { env: orcaEnv(missingDir) });
  assert.ok(orca.error.message.includes('请在设置里把 dataDir 指向 briefing/data。'));
});

test('shared core: env.project overrides the derived project; unknown routes and missing dataDir are structured errors', async (t) => {
  const host = await loadBoardHost_();
  const root = await tempDir(t);
  const dataDir = join(root, 'briefing', 'data');
  await writeBrief(dataDir, '2026-11-29');

  const derived = await host.api('board', { env: { dataDir } });
  assert.deepEqual(derived.value.project, { key: `path:${join(root, 'briefing')}`, workspaceId: null, title: 'briefing', path: join(root, 'briefing') });

  const project = { key: 'ws:w1', workspaceId: 'w1', title: '工作区', path: root };
  const given = await host.api('board', { env: { dataDir, project } });
  assert.deepEqual(given.value.project, project);

  assert.equal(await host.hasBriefs(dataDir), true);
  assert.equal(await host.hasBriefs(join(root, 'nope')), false);

  const unknown = await host.api('nope', { env: { dataDir } });
  assert.deepEqual(unknown.error.code, 'unknown-route');
  for (const env of [{}, { dataDir: 'relative/data' }]) {
    const answer = await host.api('board', { env });
    assert.equal(answer.ok, false);
    assert.equal(answer.error.code, 'board-no-datadir');
  }
});

/* ---- 公司追踪 companies.json：与 debates.json 同目录、同一套读法与缺失容错 ---- */

const COMPANIES = {
  schema: 1,
  updated: '2026-12-10',
  companies: [
    { id: 'nvidia', name: 'NVIDIA', own: [], others: [{ date: '2026-12-04', item: 'it-1', who: 'Matt Garman', claim: 'x', lean: 'bear' }], tensions: [] },
    { id: 'anthropic', name: 'Anthropic', own: [{ date: '2025-04-24', kind: 'essay', who: 'Dario Amodei', title: 'T', url: 'https://example.com/e' }], others: 'not-an-array' },
    { name: 'no id, dropped' },
    { id: 'xai', name: 'xAI', own: [], others: [], tensions: [] },
    { id: 'openai', name: 'OpenAI', own: [{ date: '2026-11-29', item: 'it-1', who: 'Sam Altman', claim: 'y' }], others: [], tensions: [{ kind: 'shift', text: 'z', refs: [] }] },
  ],
};

test('board-host.js: companies.json read from briefingDir, ordered, arrays normalized; missing → null, corrupt → warning', async (t) => {
  const host = await loadBoardHost();
  const root = await tempDir(t);
  const briefingDir = join(root, 'briefing');
  const dataDir = join(briefingDir, 'data');
  await writeBrief(dataDir, '2026-11-29');
  const env = { dataDir, briefingDir };

  const missing = await host.api('board', { env });
  assert.equal(missing.ok, true);
  assert.equal(missing.value.companies, null);
  assert.deepEqual(missing.value.warnings, []);
  const none = await host.api('companies', { env, params: {} });
  assert.deepEqual(none.value, { available: false, updated: null, total: 0, ids: [], companies: [], warnings: [] });

  await writeFile(join(briefingDir, 'companies.json'), JSON.stringify(COMPANIES), 'utf8');
  const present = await host.api('board', { env });
  const ids = present.value.companies.companies.map((one) => one.id);
  /* 固定四家按 Anthropic、OpenAI、Google DeepMind、英伟达排，多出来的排在后面；没有 id 的丢掉。 */
  assert.deepEqual(ids, ['anthropic', 'openai', 'nvidia', 'xai']);
  assert.equal(present.value.companies.updated, '2026-12-10');
  const anthropic = present.value.companies.companies[0];
  assert.deepEqual(anthropic.others, []);
  assert.deepEqual(anthropic.tensions, []);
  assert.equal(anthropic.own[0].kind, 'essay');
  /* 没有 briefingDir 时退回 dataDir 上一级。 */
  assert.deepEqual((await host.api('board', { env: { dataDir } })).value.companies, present.value.companies);

  const one = await host.api('companies', { env, params: { id: 'openai' } });
  assert.equal(one.ok, true);
  assert.equal(one.value.available, true);
  assert.equal(one.value.total, 4);
  assert.deepEqual(one.value.ids, ['anthropic', 'openai', 'nvidia', 'xai']);
  assert.deepEqual(one.value.companies.map((c) => c.id), ['openai']);
  const unknown = await host.api('companies', { env, params: { id: 'meta' } });
  assert.equal(unknown.error.code, 'company-not-found');
  assert.ok(unknown.error.message.includes('anthropic、openai'));
  const bad = await host.api('companies', { env, params: { id: '../x' } });
  assert.equal(bad.error.code, 'bad-param');

  for (const [text, hint] of [['[broken', 'companies.json'], [JSON.stringify({ companies: 'no' }), '缺少 companies 数组']]) {
    await writeFile(join(briefingDir, 'companies.json'), text, 'utf8');
    const corrupt = await host.api('board', { env });
    assert.equal(corrupt.ok, true);
    assert.equal(corrupt.value.companies, null);
    assert.equal(corrupt.value.days.length, 1);
    assert.ok(corrupt.value.warnings.some((w) => w.startsWith('companies.json') && w.includes(hint)), corrupt.value.warnings.join('|'));
    const route = await host.api('companies', { env, params: {} });
    assert.equal(route.value.available, false);
    assert.equal(route.value.warnings.length, 1);
  }
});

test('DSH: companies.json lands in the board envelope and on its own route; unknown id is a 404', async (t) => {
  const root = await tempDir(t);
  const dataDir = join(root, 'briefing', 'data');
  await writeBrief(dataDir, '2026-11-29');
  const harness = createHarness();
  apply(harness.ctx, { dataDir });

  const empty = await callBoard(harness);
  assert.equal(empty.body.value.companies, null);

  await writeFile(join(root, 'briefing', 'companies.json'), JSON.stringify(COMPANIES), 'utf8');
  const { body } = await callBoard(harness);
  assert.deepEqual(body.value.companies.companies.map((one) => one.id), ['anthropic', 'openai', 'nvidia', 'xai']);

  const route = harness.routes.get(COMPANIES_PATH);
  const all = await route.fetch(new Request(`http://localhost${COMPANIES_PATH}`));
  assert.equal(all.status, 200);
  assert.equal((await all.json()).value.total, 4);
  const one = await route.fetch(new Request(`http://localhost${COMPANIES_PATH}?id=nvidia`));
  assert.deepEqual((await one.json()).value.companies.map((c) => c.id), ['nvidia']);
  const gone = await route.fetch(new Request(`http://localhost${COMPANIES_PATH}?id=meta`));
  assert.equal(gone.status, 404);
  assert.equal((await gone.json()).error.code, 'company-not-found');
});

test('companySignature / companySummary: date|item-or-url|who sorted by code point; fresh, stale, missing', async () => {
  const { companySignature, companySummary } = await loadClientModule();
  const company = {
    own: [
      { date: '2026-12-07', item: 'it-2', who: 'Sam Altman' },
      { date: '2025-04-24', kind: 'essay', url: 'https://example.com/e', who: 'Dario Amodei' },
    ],
    others: [{ date: '2026-12-07', item: 'it-1', who: 'Steve Jurvetson' }, null],
  };
  assert.equal(companySignature(company), [
    '2025-04-24|https://example.com/e|Dario Amodei',
    '2026-12-07|it-1|Steve Jurvetson',
    '2026-12-07|it-2|Sam Altman',
  ].join('\n'));
  assert.equal(companySignature({}), '');
  const fresh = { ...company, summary: { updated: '2026-12-10', signature: companySignature(company), stance: ' 口径 ', watch: 'one' } };
  assert.deepEqual(companySummary(fresh), {
    state: 'fresh',
    summary: { updated: '2026-12-10', signature: companySignature(company), stance: '口径', shifts: '', watch: ['one'] },
  });
  assert.equal(companySummary({ ...fresh, own: [] }).state, 'stale');
  assert.deepEqual(companySummary({ ...company, summary: { stance: '', shifts: ' ', watch: [] } }), { summary: null, state: 'missing' });
  assert.deepEqual(companySummary(company), { summary: null, state: 'missing' });
});

test('boardView: pages without data and the retired method page fall back to home', async () => {
  const { boardView } = await loadClientModule();
  const full = { days: 3, debates: 2, companies: 4 };
  assert.equal(boardView('home', full), 'home');
  assert.equal(boardView('brief', full), 'brief');
  assert.equal(boardView('debate', full), 'debate');
  assert.equal(boardView('company', full), 'company');
  assert.equal(boardView('method', full), 'home');
  assert.equal(boardView('nope', full), 'home');
  assert.equal(boardView('brief', { ...full, days: 0 }), 'home');
  assert.equal(boardView('debate', { ...full, debates: 0 }), 'home');
  assert.equal(boardView('company', { ...full, companies: 0 }), 'home');
  assert.equal(boardView('company', {}), 'home');
});

test('client.js: the method page and its route are gone; label definitions survive as hover notes', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  for (const gone of ['const renderMethod =', 'renderMethod()', "'board.navMethod'", "'board.toMethod'", "'board.methodLede'", "go('method'"]) {
    assert.ok(!source.includes(gone), gone);
  }
  /* 四套定义仍在：观点类型、各区块、视角六档、材料等级。 */
  for (const kept of ["'board.kindRule'", "'board.blockDesc.views'", "'board.voiceRule'", "'board.levelRule'", "'board.argDesc.chain_limit'"]) {
    assert.ok(source.includes(kept), kept);
  }
  for (const id of ['views', 'points', 'chain', 'logic', 'prospects', 'risks', 'voices', 'levels']) {
    assert.ok(source.includes(`renderHelp('${id}')`), id);
  }
  assert.ok(source.includes("const helpOf = { summary: 'summary', access: 'levels' };"));
});
