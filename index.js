/**
 * Host half of Beyond-Token (Token之上), V0.1.
 *
 * A read-only briefing board data service. One exact Fetch route:
 *   GET /api/beyond-token/board
 * reads `briefing/data/*.brief.json` and returns JSON the Web page renders
 * directly. Two data sources:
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
import { readFile, readdir } from 'node:fs/promises';

/** Host services this plugin needs; when one is absent the plugin stays inactive. */
export const inject = ['connection', 'workspaceRegistry', 'sessions', 'workingDirectory'];

/** Route prefix shared by every exact Fetch route this plugin serves. */
const API = '/api/beyond-token';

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
 * Read the cross-interview debates file (`briefing/debates.json`).
 * A missing file is normal (the board just omits the block): `debates` is null
 * and no warning. An unreadable or malformed file is also null, but leaves a
 * warning so the page can say why the block is gone.
 * @param {string} file - absolute path to debates.json.
 * @returns {Promise<{ debates: object|null, warning: string|null }>} the parsed file and an optional warning.
 */
async function readDebates(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') return { debates: null, warning: null };
    return { debates: null, warning: `debates.json：${cause?.code ?? cause?.message ?? '读取失败'}，议题交锋已跳过` };
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.debates)) {
      return { debates: parsed, warning: null };
    }
    return { debates: null, warning: 'debates.json：缺少 debates 数组，议题交锋已跳过' };
  } catch (cause) {
    return { debates: null, warning: `debates.json：${cause?.message ?? '解析失败'}，议题交锋已跳过` };
  }
}

/**
 * Absolute locations the page needs to cite local files (the summary prompt links
 * each debate side to `data/<date>.brief.json` and, when rendered, `site/<date>.html`).
 * Paths come from the Host so a Mac and the VM each produce their own.
 * @param {string} briefingDir - absolute `briefing/` directory.
 * @param {string} dataDir - absolute directory holding *.brief.json.
 * @returns {Promise<{ dataDir: string, briefingDir: string, siteDir: string, siteDates: string[] }>} the paths.
 */
async function readPaths(briefingDir, dataDir) {
  const siteDir = join(briefingDir, 'site');
  let siteDates = [];
  try {
    siteDates = (await readdir(siteDir))
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.html$/.test(name))
      .map((name) => name.slice(0, 10))
      .sort()
      .reverse();
  } catch {
    siteDates = [];
  }
  return { dataDir, briefingDir, siteDir, siteDates };
}

/**
 * Register the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {{ dataDir?: string, topicsFile?: string }} [config] - plugin config.
 *   `dataDir`: absolute directory holding *.brief.json (direct mode).
 *   `topicsFile`: optional absolute path to topics.json (direct mode only).
 *   debates.json always sits beside topics.json's default location: `<dataDir>/../debates.json`.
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

  ctx.effect(
    () => {
      const disposers = [];

      /* 只读看板：把 briefing/data/*.brief.json 读成前端可直接渲染的 JSON。 */
      disposers.push(
        ctx.connection.fetch.register({
          path: `${API}/board`,
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: guarded(async (request) => {
            const url = new URL(request.url);
            const explicitKey = url.searchParams.get('projectKey');
            const sessionId = url.searchParams.get('sessionId') ?? undefined;
            const dataDirOf = (entry) => join(entry.path, 'briefing', 'data');
            const hasBriefs = async (entry) => {
              try {
                const list = await readdir(dataDirOf(entry));
                return list.some((name) => name.endsWith('.brief.json'));
              } catch {
                return false;
              }
            };

            /*
             * 看板是独立应用：默认不跟会话走。
             * 显式传 projectKey 或 sessionId 时优先认（用于调试或对照）；
             * 否则配置了 config.dataDir 就直读该目录；
             * 再否则按「有简报的工作区」解析（registry.list 顺序即最近登记优先）。
             */
            const explicitProject = (explicitKey !== null && explicitKey !== '')
              || (typeof sessionId === 'string' && sessionId !== '');
            let project = null;
            let dataDir;
            let topicsFile;
            let debatesFile;
            let briefingDir;
            if (explicitProject) {
              if (explicitKey !== null && explicitKey !== '') {
                project = await projectForKey(ctx, explicitKey);
              } else if (typeof sessionId === 'string' && sessionId !== '') {
                project = await projectOfSession(ctx, sessionId);
              }
              if (project === null) {
                return failure(409, 'board-no-project', '显式项目参数没有解析到工作区：请检查 projectKey/sessionId，或去掉参数改用默认数据目录（config.dataDir）或工作区扫描。');
              }
              dataDir = dataDirOf(project);
              topicsFile = join(project.path, 'briefing', 'topics.json');
              debatesFile = join(project.path, 'briefing', 'debates.json');
            } else if (directMode) {
              dataDir = configuredDir;
              const parent = dirname(dataDir);
              project = makeProject({ title: basename(parent) || parent, path: parent });
              topicsFile = configuredTopics !== '' && isAbsolute(configuredTopics)
                ? configuredTopics
                : join(dataDir, '..', 'topics.json');
              debatesFile = join(dataDir, '..', 'debates.json');
              briefingDir = parent;
            } else {
              const listed = await ctx.workspaceRegistry.list();
              const candidates = (Array.isArray(listed) ? listed : [])
                .map((workspace) => makeProject({ workspaceId: workspace.id, title: workspace.title, path: workspace.path }));
              for (const entry of candidates) {
                if (await hasBriefs(entry)) {
                  project = entry;
                  break;
                }
              }
              if (project === null) {
                return failure(404, 'board-no-data', '已登记的工作区里都没有 briefing/data：请配置 config.dataDir 指向数据目录，或在工作区里准备 briefing/data。');
              }
              dataDir = dataDirOf(project);
              topicsFile = join(project.path, 'briefing', 'topics.json');
              debatesFile = join(project.path, 'briefing', 'debates.json');
            }

            let names;
            try {
              names = await readdir(dataDir);
            } catch (cause) {
              // 目录可能被移动或重建：把实际尝试过的绝对路径写进错误，便于自助排查。
              return failure(
                404,
                'board-missing',
                `「${project.title}」里没有可读的简报数据目录（${dataDir}）。请确认配置了数据目录（config.dataDir），或工作区里有 briefing/data。原因：${cause?.code ?? cause?.message ?? 'unknown'}。`,
              );
            }
            const files = names.filter((name) => name.endsWith('.brief.json')).sort().reverse();
            if (files.length === 0) {
              return failure(404, 'board-empty', `「${project.title}」的数据目录里还没有成稿简报：请先准备 *.brief.json。目录：${dataDir}。`);
            }

            const days = [];
            // 单份成稿坏掉不该拖垮整块看板，但也不能静默：把坏文件名回传给前端提示。
            const warnings = [];
            for (const name of files.slice(0, 90)) {
              try {
                const brief = JSON.parse(await readFile(join(dataDir, name), 'utf8'));
                if (brief && typeof brief.date === 'string' && Array.isArray(brief.items)) {
                  days.push(brief);
                } else {
                  warnings.push(`${name}：缺少 date 或 items，已跳过`);
                }
              } catch (cause) {
                warnings.push(`${name}：${cause?.code ?? cause?.message ?? '解析失败'}，已跳过`);
              }
            }

            let topics = {};
            try {
              topics = JSON.parse(await readFile(topicsFile, 'utf8'));
            } catch {
              topics = {};
            }

            /* 议题交锋：缺文件时不显示这一块；坏文件同样不显示，但进 warnings。 */
            const debated = await readDebates(debatesFile);
            if (debated.warning) warnings.push(debated.warning);
            const paths = await readPaths(briefingDir ?? join(project.path, 'briefing'), dataDir);

            return json({
              ok: true,
              value: {
                project,
                dataDir,
                generatedAt: new Date().toISOString(),
                topics,
                debates: debated.debates,
                paths,
                days,
                warnings,
                fileCount: files.length,
              },
            });
          }),
        }),
      );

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
