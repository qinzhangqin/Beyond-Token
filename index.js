/**
 * Host half of Beyond-Token (Token之上) for DSH.
 *
 * A thin adapter over the shared data core `board-host.js`, the same file the
 * Orca plugin loads. Two exact Fetch routes, both answered by the core's api():
 *   GET /api/beyond-token/board       the whole board (briefs, topics, debates, companies, paths)
 *   GET /api/beyond-token/companies   company tracking only (optional ?id=anthropic)
 * This file only decides *which* briefing directory to read and turns that into
 * the core's `env` (see docs/host-contract.md); every brief, topics.json,
 * debates.json, companies.json and site/ read happens in `board-host.js`. Three sources:
 *   - direct mode: `config.dataDir` points at a directory of *.brief.json;
 *   - workspace mode: scan registered workspaces (newest first) for
 *     `<workspace>/briefing/data`, pick the first one that has briefs.
 * Explicit `projectKey` / `sessionId` query parameters override both (debugging).
 *
 * This half never writes a file, never opens a store, registers no agent tool
 * and injects no system prompt: opening the board cannot touch an Agent or an
 * LLM, and a running turn is never interrupted.
 */
import { basename, dirname, isAbsolute, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** The shared core, next to this file. */
const BOARD_HOST_URL = new URL('./board-host.js', import.meta.url);

/**
 * Load the shared core exactly the way the Orca worker does: read the CommonJS
 * source and run it through `new Function('module', 'exports', 'require', …)`.
 * The package is `type: module`, so `board-host.js` cannot be imported or
 * required directly; this keeps one loading path for every host.
 * @param {string|URL} [file] - the core's location.
 * @returns {{ api: Function, hasBriefs: Function, readBoard: Function }} the core's exports.
 */
export function loadBoardHost(file = BOARD_HOST_URL) {
  const source = readFileSync(file, 'utf8');
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, createRequire(file));
  return module.exports;
}

/** The core, loaded once on first use so a broken file surfaces as a 500 on the route. */
let core = null;
function boardHost() {
  if (core === null) core = loadBoardHost();
  return core;
}

/** HTTP status for each failure code the core can return. */
const CORE_STATUS = {
  'board-missing': 404,
  'board-empty': 404,
  'board-no-datadir': 400,
  'unknown-route': 404,
  'bad-param': 400,
  'brief-not-found': 404,
  'item-not-found': 404,
  'company-not-found': 404,
};

/** Where a DSH user fixes the data directory; goes into the core's board-missing message. */
const SETUP_HINT = '请确认配置了数据目录（config.dataDir），或工作区里有 briefing/data。';

/** Host services this plugin needs; when one is absent the plugin stays inactive. */
export const inject = ['connection', 'workspaceRegistry', 'sessions', 'workingDirectory'];

/** Route prefix shared by every exact Fetch route this plugin serves. */
const API = '/api/beyond-token';

/** Core routes this host serves over HTTP; each one is `GET ${API}/<name>`. */
const ROUTES = ['board', 'companies'];

/**
 * Strip trailing slashes so the same directory always maps to the same key.
 * @param {string} value - absolute path text.
 * @returns {string} the normalized path.
 */
function normalizePath(value) {
  return value.replace(/\/+$/, '') || (value.startsWith('/') ? '/' : '');
}

/**
 * Tag an error with a stable machine code.
 * @param {string} code - machine code.
 * @param {string} [message] - human text, defaults to the code.
 * @returns {Error & { code: string }} the tagged error.
 */
function error(code, message = code) {
  return Object.assign(new Error(message), { code });
}

/**
 * Build the stable project reference shared by the route and the page.
 * A registered workspace keeps its durable `ws:<id>` key; an unregistered
 * directory falls back to `path:<normalized path>` so reading never fails.
 * @param {{ workspaceId?: string, title?: string, path?: string }} [fields] - identity fields.
 * @returns {{ key: string, workspaceId: string|null, title: string, path: string }} the project.
 */
function makeProject({ workspaceId, title, path } = {}) {
  const hasWorkspace = Boolean(workspaceId);
  const normalizedPath = typeof path === 'string' ? normalizePath(path) : '';

  if (!hasWorkspace && !normalizedPath) {
    throw error('project-needs-identity');
  }
  if (
    typeof path !== 'string'
    || (hasWorkspace && !(typeof workspaceId === 'string' && workspaceId.trim().length > 0))
  ) {
    throw error('invalid-project');
  }

  return {
    key: hasWorkspace ? `ws:${workspaceId}` : `path:${normalizedPath}`,
    workspaceId: hasWorkspace ? workspaceId : null,
    title: String(title),
    path: normalizedPath,
  };
}

/**
 * Build a JSON Response.
 * @param {unknown} value - lossless JSON payload.
 * @param {number} [status] - HTTP status.
 * @returns {Response} the response.
 */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * Build one structured failure. The UI shows `error.message` verbatim, so every
 * message names the next action the user can take.
 * @param {number} status - HTTP status.
 * @param {string} code - stable machine code.
 * @param {string} message - actionable Chinese sentence.
 * @returns {Response} the failure response.
 */
function failure(status, code, message) {
  return json({ ok: false, error: { code, message } }, status);
}

/**
 * An error carrying the HTTP status and machine code a route should report.
 * @param {number} status - HTTP status.
 * @param {string} code - stable machine code.
 * @param {string} message - actionable Chinese sentence.
 * @returns {Error & { status: number, code: string }} the tagged error.
 */
function httpError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

/**
 * Resolve a directory to a project reference, preferring the durable registry.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {string} path - absolute directory.
 * @returns {Promise<object|null>} the project reference, or null when no path is usable.
 */
async function projectForPath(ctx, path) {
  const directory = typeof path === 'string' ? path.trim() : '';
  if (directory === '' || !isAbsolute(directory)) return null;
  const registry = ctx.workspaceRegistry;
  try {
    const workspace = await registry.resolveByPath(directory);
    if (workspace !== undefined) {
      return makeProject({ workspaceId: workspace.id, title: workspace.title, path: workspace.path });
    }
  } catch {
    /* A deleted or unreadable directory falls through to the path identity. */
  }
  return makeProject({ title: basename(directory) || directory, path: directory });
}

/**
 * Resolve the project a Session works in, using its effective working directory.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {unknown} sessionId - the Session id reported by the page.
 * @returns {Promise<object|null>} the project reference, or null when the Session is not live.
 */
async function projectOfSession(ctx, sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return null;
  let session;
  try {
    session = ctx.sessions.get(sessionId);
  } catch {
    return null;
  }
  if (session === undefined) return null;
  let directory;
  try {
    directory = ctx.workingDirectory.get(session);
  } catch {
    return null;
  }
  return projectForPath(ctx, directory);
}

/**
 * Resolve an explicit project key.
 * `ws:<id>` is looked up in the durable registry so titles stay canonical;
 * `path:<dir>` reuses the registry when the directory is registered.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {unknown} key - the key sent by the caller.
 * @returns {Promise<object|null>} the project reference, or null.
 */
async function projectForKey(ctx, key) {
  if (key === null || key === undefined || key === '') return null;
  if (typeof key !== 'string') {
    throw httpError(400, 'bad-project', '项目参数格式不对：应为字符串或 null。');
  }
  if (key.startsWith('path:')) {
    return projectForPath(ctx, key.slice('path:'.length));
  }
  if (key.startsWith('ws:')) {
    const id = key.slice('ws:'.length);
    const workspace = ctx.workspaceRegistry.get(id);
    if (workspace !== undefined) {
      return makeProject({ workspaceId: workspace.id, title: workspace.title, path: workspace.path });
    }
    throw httpError(
      409,
      'workspace-gone',
      `项目「${id}」已不在 DSH 工作区列表里。请检查 projectKey，或去掉显式参数改用默认数据目录（config.dataDir）。`,
    );
  }
  throw httpError(400, 'bad-project', `无法识别的项目标识「${key}」。请使用 ws:<工作区 id> 或 path:<绝对路径>。`);
}

/**
 * The core env for a project whose briefing lives at `<project.path>/briefing`.
 * @param {{ key: string, path: string }} project - a resolved project.
 * @returns {object} the env passed to board-host.js.
 */
function workspaceEnv(project) {
  const briefingDir = join(project.path, 'briefing');
  return {
    dataDir: join(briefingDir, 'data'),
    briefingDir,
    topicsPath: join(briefingDir, 'topics.json'),
    favoritesPath: join(briefingDir, 'favorites.json'),
    project,
  };
}

/**
 * Register the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {{ dataDir?: string, topicsFile?: string }} [config] - plugin config.
 *   `dataDir`: absolute directory holding *.brief.json (direct mode).
 *   `topicsFile`: optional absolute path to topics.json (direct mode only).
 *   debates.json and companies.json always sit beside topics.json's default location: `<dataDir>/../`.
 */
export function apply(ctx, config = {}) {
  const configuredDir = typeof config?.dataDir === 'string' ? config.dataDir.trim() : '';
  const directMode = configuredDir !== '' && isAbsolute(configuredDir);
  const configuredTopics = typeof config?.topicsFile === 'string' ? config.topicsFile.trim() : '';

  /**
   * Wrap one route handler with the shared error contract.
   * @param {(request: Request) => Promise<Response>} handler - the route body.
   * @returns {(request: Request) => Promise<Response>} the guarded handler.
   */
  const guarded = (handler) => async (request) => {
    try {
      return await handler(request);
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      const code = typeof err?.code === 'string' ? err.code : 'internal';
      const message = err instanceof Error ? err.message : String(err);
      if (status >= 500) ctx.logger?.error?.(`beyond-token: ${message}`);
      return failure(
        status,
        code,
        status >= 500
          ? `Beyond-Token 读取失败：${message}。请确认数据目录可读，然后重启 DSH 桌面端重试。`
          : message,
      );
    }
  };

  /**
   * 解析这次请求读哪个目录，转成共享核心的 env。
   * 看板是独立应用：默认不跟会话走。
   * 显式传 projectKey 或 sessionId 时优先认（用于调试或对照）；
   * 否则配置了 config.dataDir 就直读该目录；
   * 再否则按「有简报的工作区」解析（registry.list 顺序即最近登记优先）。
   * 这里只解析出目录，读数据交给共享核心 board-host.js。
   * @param {URL} url - the request URL.
   * @returns {Promise<{ env: object } | { failure: Response }>} the env, or a ready failure response.
   */
  const resolveEnv = async (url) => {
    const explicitKey = url.searchParams.get('projectKey');
    const sessionId = url.searchParams.get('sessionId') ?? undefined;
    const dataDirOf = (entry) => join(entry.path, 'briefing', 'data');
    const explicitProject = (explicitKey !== null && explicitKey !== '')
      || (typeof sessionId === 'string' && sessionId !== '');
    if (explicitProject) {
      let project = null;
      if (explicitKey !== null && explicitKey !== '') {
        project = await projectForKey(ctx, explicitKey);
      } else if (typeof sessionId === 'string' && sessionId !== '') {
        project = await projectOfSession(ctx, sessionId);
      }
      if (project === null) {
        return { failure: failure(409, 'board-no-project', '显式项目参数没有解析到工作区：请检查 projectKey/sessionId，或去掉参数改用默认数据目录（config.dataDir）或工作区扫描。') };
      }
      return { env: workspaceEnv(project) };
    }
    if (directMode) {
      const parent = dirname(configuredDir);
      return {
        env: {
          dataDir: configuredDir,
          briefingDir: parent,
          topicsPath: configuredTopics !== '' && isAbsolute(configuredTopics)
            ? configuredTopics
            : join(configuredDir, '..', 'topics.json'),
          favoritesPath: join(parent, 'favorites.json'),
          project: makeProject({ title: basename(parent) || parent, path: parent }),
        },
      };
    }
    const listed = await ctx.workspaceRegistry.list();
    const candidates = (Array.isArray(listed) ? listed : [])
      .map((workspace) => makeProject({ workspaceId: workspace.id, title: workspace.title, path: workspace.path }));
    for (const entry of candidates) {
      if (await boardHost().hasBriefs(dataDirOf(entry))) return { env: workspaceEnv(entry) };
    }
    return { failure: failure(404, 'board-no-data', '已登记的工作区里都没有 briefing/data：请配置 config.dataDir 指向数据目录，或在工作区里准备 briefing/data。') };
  };

  ctx.effect(
    () => {
      const disposers = [];

      /*
       * 只读看板：把 briefing/data/*.brief.json 读成前端可直接渲染的 JSON。
       * 每条路由先解析出 env（读哪个目录），再交给共享核心的同名路由。
       */
      for (const name of ROUTES) {
        disposers.push(
          ctx.connection.fetch.register({
            path: `${API}/${name}`,
            methods: ['GET'],
            requestBody: 'buffered',
            fetch: guarded(async (request) => {
              const url = new URL(request.url);
              const resolved = await resolveEnv(url);
              if (resolved.failure) return resolved.failure;
              const params = Object.fromEntries(url.searchParams);
              delete params.projectKey;
              delete params.sessionId;
              const answer = await boardHost().api(name, {
                method: request.method,
                params,
                env: { ...resolved.env, setupHint: SETUP_HINT, now: new Date().toISOString() },
              });
              if (answer && answer.ok === true) return json(answer);
              const code = answer?.error?.code ?? 'internal';
              return json(answer, CORE_STATUS[code] ?? 500);
            }),
          }),
        );
      }

      return async () => {
        for (const dispose of disposers.reverse()) {
          try {
            await dispose();
          } catch {
            /* A route already gone is not an unload failure. */
          }
        }
      };
    },
    'beyond-token: fetch routes',
  );
}
