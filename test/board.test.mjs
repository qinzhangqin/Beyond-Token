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
import { join } from 'node:path';

import { apply, inject } from '../index.js';

const BOARD_PATH = '/api/beyond-token/board';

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
  assert.equal(harness.routes.size, 1);
  assert.ok(harness.routes.has(BOARD_PATH));

  await harness.unload();
  assert.equal(harness.routes.size, 0);
  assert.equal(harness.routes.has(BOARD_PATH), false);
});
