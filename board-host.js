/**
 * Token之上 · 共享看板核心（Orca 无关，CommonJS）。
 *
 * 这是 Orca 插件「local.token-board」运行时动态加载的共享代码：插件 worker 每次
 * 请求都用 node:fs 重新读取本文件并执行，因此在这里改逻辑，插件无需重装即自动生效。
 * 浏览器半（看板 UI）是同目录的 client.js，同样被插件动态加载。
 *
 * 设计契约（给扩展者 / Claude）：
 *   - 本文件用 CommonJS（module.exports），可用 require('node:fs' / 'node:path')。
 *   - 导出 api(name, ctx)：name 是浏览器 fetch('/api/beyond-token/<name>') 的路径段；
 *     ctx = { method, params, env }。返回 { ok:true, value } 或 { ok:false, error:{code,message} }。
 *   - env = { dataDir, topicsPath, briefingDir, favoritesPath, now }（由 worker 注入）。
 *       dataDir      briefing/data 绝对路径（*.brief.json）
 *       topicsPath   briefing/topics.json
 *       briefingDir  briefing/ 绝对路径
 *       favoritesPath briefing/favorites.json（收藏存储，建议位置；可扩展者自定）
 *       now          ISO8601 当前时间
 *   - 看板只读，不触发模型请求、不启动 Agent。收藏是唯一允许的写入（写 favoritesPath）。
 *   - 新增路由：在 api() 的 switch 里加 case（如 'favorites' GET/POST、'cleanup'）。
 *     浏览器半 client.js 用 fetch(`${API}/<name>`) 调用，插件适配层会自动转发到这里。
 *
 * 当前实现：'board' 路由，行为与 DSH 宿主半 5_Token之上/index.js 的
 * GET /api/beyond-token/board 一致（direct mode，只读 dataDir）。信封里的 debates 是
 * briefing/debates.json 原样（缺文件或坏文件时为 null，坏文件另进 warnings）。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** 去掉尾斜杠，让同一目录始终映射到同一 key。 */
function normalizePath(value) {
  return value.replace(/\/+$/, '') || (value.startsWith('/') ? '/' : '');
}

/** 构造路由与页面共享的稳定项目引用。 */
function makeProject(p) {
  const normalizedPath = normalizePath(p);
  return {
    key: `path:${normalizedPath}`,
    workspaceId: null,
    title: path.basename(normalizedPath) || normalizedPath,
    path: normalizedPath,
  };
}

/**
 * 读取议题交锋 briefing/debates.json。缺文件是常态：debates 为 null、不报警告；
 * 读不了或结构不对同样为 null，但回传一条警告，前端据此知道这一块为什么没有。
 */
function readDebates(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (cause) {
    if (cause && cause.code === 'ENOENT') return { debates: null, warning: null };
    return { debates: null, warning: `debates.json：${(cause && (cause.code || cause.message)) || '读取失败'}，议题交锋已跳过` };
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.debates)) {
      return { debates: parsed, warning: null };
    }
    return { debates: null, warning: 'debates.json：缺少 debates 数组，议题交锋已跳过' };
  } catch (cause) {
    return { debates: null, warning: `debates.json：${(cause && cause.message) || '解析失败'}，议题交锋已跳过` };
  }
}

/**
 * 页面引用本地文件要用的绝对路径：总结提示词把每一方指向 data/<date>.brief.json，
 * 有网页版时再给 site/<date>.html。路径由宿主给，Mac 与虚拟机各自生成自己的路径。
 */
function readPaths(briefingDir, dataDir) {
  const siteDir = path.join(briefingDir, 'site');
  let siteDates = [];
  try {
    siteDates = fs.readdirSync(siteDir)
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.html$/.test(name))
      .map((name) => name.slice(0, 10))
      .sort()
      .reverse();
  } catch {
    siteDates = [];
  }
  return { dataDir, briefingDir, siteDir, siteDates };
}

/** 读取 dataDir 下 *.brief.json（倒序，最多 90）＋ topics.json ＋ debates.json，返回看板信封。 */
function readBoard(env) {
  const dataDir = env.dataDir;
  const parent = path.dirname(dataDir);
  const project = makeProject(parent);
  const topicsFile = env.topicsPath || path.join(parent, 'topics.json');
  const debatesFile = path.join(env.briefingDir || parent, 'debates.json');

  let names;
  try {
    names = fs.readdirSync(dataDir);
  } catch (cause) {
    return {
      ok: false,
      error: {
        code: 'board-missing',
        message: `「${project.title}」里没有可读的简报数据目录（${dataDir}）。请在设置里把 dataDir 指向 briefing/data。原因：${(cause && (cause.code || cause.message)) || 'unknown'}。`,
      },
    };
  }

  const files = names.filter((name) => name.endsWith('.brief.json')).sort().reverse();
  if (files.length === 0) {
    return {
      ok: false,
      error: {
        code: 'board-empty',
        message: `「${project.title}」的数据目录里还没有成稿简报：请先准备 *.brief.json。目录：${dataDir}。`,
      },
    };
  }

  const days = [];
  const warnings = [];
  for (const name of files.slice(0, 90)) {
    try {
      const brief = JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
      if (brief && typeof brief.date === 'string' && Array.isArray(brief.items)) {
        days.push(brief);
      } else {
        warnings.push(`${name}：缺少 date 或 items，已跳过`);
      }
    } catch (cause) {
      warnings.push(`${name}：${(cause && (cause.code || cause.message)) || '解析失败'}，已跳过`);
    }
  }

  let topics = {};
  try {
    topics = JSON.parse(fs.readFileSync(topicsFile, 'utf8'));
  } catch {
    topics = {};
  }

  const debated = readDebates(debatesFile);
  if (debated.warning) warnings.push(debated.warning);
  const paths = readPaths(env.briefingDir || parent, dataDir);

  return {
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
  };
}

/**
 * 通用 API 分发。name = fetch('/api/beyond-token/<name>') 的路径段。
 * 扩展者（Claude）在此 switch 增加收藏 / 清理等路由；浏览器半 client.js 相应增加 fetch 调用。
 * @param {string} name
 * @param {{ method?: string, params?: any, env: any }} ctx
 */
async function api(name, ctx) {
  const env = ctx.env || {};
  switch (name) {
    case 'board':
      return readBoard(env);

    /* ---- 扩展点（留给 Claude 设计实现）----
     * case 'favorites':           // GET 列出收藏 / POST 切换收藏，写 env.favoritesPath
     *   return favorites(name, ctx);
     * case 'cleanup':             // 触发或查询定时清理（非收藏 7 天 / 收藏 14 天）
     *   return cleanup(ctx);
     * -------------------------------------- */

    default:
      return {
        ok: false,
        error: { code: 'unknown-route', message: `没有名为「${name}」的看板路由。` },
      };
  }
}

module.exports = { readBoard, readDebates, readPaths, api, makeProject, normalizePath };
