/**
 * Token之上 · 看板的数据与 API 核心（唯一一份，CommonJS）。
 *
 * 所有宿主都走这里读数据：
 *   - Orca 插件 local.token-board：worker 每次请求用 node:fs 重新读取本文件，
 *     以 new Function('module','exports','require', 源码) 按 CommonJS 执行，改这里不用重装插件；
 *   - DSH 插件 index.js：同样按 CommonJS 装载本文件（package.json 是 type: module，
 *     不能 import / require 它），只把工作区、直读、projectKey、sessionId 解析成 env 再转过来；
 *   - 以后的 MCP server 等新宿主：同样装载，见 docs/host-contract.md。
 * 浏览器半（看板 UI）是同目录的 client.js，只认 fetch('/api/beyond-token/<name>')。
 *
 * 设计契约（完整版见 docs/host-contract.md）：
 *   - 本文件用 CommonJS（module.exports），只 require node 内置模块；不要改成 ESM 语法，
 *     否则 Orca worker 的 new Function 装载会失败。
 *   - 导出 api(name, ctx)：name 是浏览器 fetch('/api/beyond-token/<name>') 的路径段；
 *     ctx = { method, params, env }。返回 { ok:true, value } 或 { ok:false, error:{code,message} }。
 *   - env 由宿主注入：
 *       dataDir       必填，briefing/data 绝对路径（*.brief.json）
 *       briefingDir   briefing/ 绝对路径；缺省取 dataDir 上一级。debates.json、companies.json 与 site/ 在这里
 *       topicsPath    topics.json 绝对路径；缺省 <dataDir 上一级>/topics.json
 *       favoritesPath 收藏存储的建议位置（预留，当前没有路由使用）
 *       now           ISO8601 当前时间（预留）
 *       project       可选 { key, workspaceId, title, path }：宿主已解析出的项目（如 DSH 的 ws:<id>）；
 *                     缺省按 dataDir 上一级生成 path:<目录>
 *       setupHint     可选，board-missing 消息里「去哪里改数据目录」那一句，各宿主写自己的设置入口
 *   - 看板只读，不触发模型请求、不启动 Agent，不写任何文件。
 *   - 新增路由：在 api() 的 switch 里加 case，并在 docs/host-contract.md 的路由表里补一行。
 */
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');

/** 一次最多读入看板的简报期数。 */
const MAX_DAYS = 90;

/** 简报日期的格式；参数里的日期只用来在已读入的数据里比对，不拼进文件路径。 */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** board-missing 消息里缺省的设置提示（Orca 的说法）。 */
const DEFAULT_SETUP_HINT = '请在设置里把 dataDir 指向 briefing/data。';

/** 去掉尾斜杠，让同一目录始终映射到同一 key。 */
function normalizePath(value) {
  return value.replace(/\/+$/, '') || (value.startsWith('/') ? '/' : '');
}

/** 构造路由与页面共享的稳定项目引用（未登记目录用 path:<目录>）。 */
function makeProject(p) {
  const normalizedPath = normalizePath(p);
  return {
    key: `path:${normalizedPath}`,
    workspaceId: null,
    title: path.basename(normalizedPath) || normalizedPath,
    path: normalizedPath,
  };
}

/** 读错误的简短原因：优先 errno code。 */
function reason(cause, fallback) {
  return (cause && (cause.code || cause.message)) || fallback;
}

/**
 * 目录里有没有至少一份 *.brief.json。目录不存在或读不了都算没有。
 * DSH 扫工作区时用它判断哪个工作区有简报。
 * @param {string} dataDir
 * @returns {Promise<boolean>}
 */
async function hasBriefs(dataDir) {
  try {
    const list = await fsp.readdir(dataDir);
    return list.some((name) => name.endsWith('.brief.json'));
  } catch {
    return false;
  }
}

/**
 * 读取议题交锋 briefing/debates.json。缺文件是常态：debates 为 null、不报警告；
 * 读不了或结构不对同样为 null，但回传一条警告，前端据此知道这一块为什么没有。
 * @param {string} file
 * @returns {Promise<{ debates: object|null, warning: string|null }>}
 */
async function readDebates(file) {
  let text;
  try {
    text = await fsp.readFile(file, 'utf8');
  } catch (cause) {
    if (cause && cause.code === 'ENOENT') return { debates: null, warning: null };
    return { debates: null, warning: `debates.json：${reason(cause, '读取失败')}，议题交锋已跳过` };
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

/** 公司追踪里固定的四家公司，页面按这个顺序排；文件里多出来的公司排在后面。 */
const COMPANY_ORDER = ['anthropic', 'openai', 'google-deepmind', 'nvidia'];

/** 公司 id 的格式：小写字母、数字和连字符。参数里的 id 只在已读入的数据里比对，不拼进文件路径。 */
const COMPANY_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * 读取公司追踪 briefing/companies.json，做法与 readDebates 相同：缺文件是常态，companies 为 null、不报警告；
 * 读不了或结构不对同样为 null，但回传一条警告。
 * 只留下有字符串 id 的公司，own / others / tensions 不是数组时当作空数组，按 COMPANY_ORDER 排序。
 * @param {string} file
 * @returns {Promise<{ companies: object|null, warning: string|null }>}
 */
async function readCompanies(file) {
  let text;
  try {
    text = await fsp.readFile(file, 'utf8');
  } catch (cause) {
    if (cause && cause.code === 'ENOENT') return { companies: null, warning: null };
    return { companies: null, warning: `companies.json：${reason(cause, '读取失败')}，公司追踪已跳过` };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return { companies: null, warning: `companies.json：${(cause && cause.message) || '解析失败'}，公司追踪已跳过` };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.companies)) {
    return { companies: null, warning: 'companies.json：缺少 companies 数组，公司追踪已跳过' };
  }
  const arr = (value) => (Array.isArray(value) ? value.filter((entry) => entry && typeof entry === 'object') : []);
  const rank = (id) => {
    const at = COMPANY_ORDER.indexOf(id);
    return at < 0 ? COMPANY_ORDER.length : at;
  };
  const companies = parsed.companies
    .filter((one) => one && typeof one === 'object' && typeof one.id === 'string' && one.id.trim() !== '')
    .map((one) => ({ ...one, own: arr(one.own), others: arr(one.others), tensions: arr(one.tensions) }))
    .map((one, index) => ({ one, index }))
    .sort((a, b) => rank(a.one.id) - rank(b.one.id) || a.index - b.index)
    .map(({ one }) => one);
  return { companies: { ...parsed, companies }, warning: null };
}

/**
 * 页面引用本地文件要用的绝对路径：总结提示词把每一方指向 data/<date>.brief.json，
 * 有网页版时再给 site/<date>.html。路径由宿主给，Mac 与虚拟机各自生成自己的路径。
 * @param {string} briefingDir
 * @param {string} dataDir
 * @returns {Promise<{ dataDir: string, briefingDir: string, siteDir: string, siteDates: string[] }>}
 */
async function readPaths(briefingDir, dataDir) {
  const siteDir = path.join(briefingDir, 'site');
  let siteDates = [];
  try {
    siteDates = (await fsp.readdir(siteDir))
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.html$/.test(name))
      .map((name) => name.slice(0, 10))
      .sort()
      .reverse();
  } catch {
    siteDates = [];
  }
  return { dataDir, briefingDir, siteDir, siteDates };
}

/** env.project 是否是一个可用的项目引用。 */
function isProject(value) {
  return Boolean(value) && typeof value === 'object'
    && typeof value.key === 'string' && typeof value.title === 'string' && typeof value.path === 'string';
}

/**
 * 读取 dataDir 下 *.brief.json（倒序，最多 90 期）＋ topics.json ＋ debates.json ＋ companies.json，返回看板信封。
 * @param {object} env 见文件头的 env 说明
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: { code: string, message: string } }>}
 */
async function readBoard(env, options) {
  const maxDays = clampInt(options && options.days, 1, MAX_DAYS, MAX_DAYS);
  const dataDir = env && typeof env.dataDir === 'string' ? env.dataDir : '';
  if (dataDir === '' || !path.isAbsolute(dataDir)) {
    return {
      ok: false,
      error: { code: 'board-no-datadir', message: `没有给出简报数据目录的绝对路径（dataDir）。${(env && env.setupHint) || DEFAULT_SETUP_HINT}` },
    };
  }
  const parent = path.dirname(dataDir);
  const briefingDir = env.briefingDir || parent;
  const project = isProject(env.project) ? env.project : makeProject(parent);
  const topicsFile = env.topicsPath || path.join(parent, 'topics.json');
  const debatesFile = path.join(briefingDir, 'debates.json');
  const companiesFile = path.join(briefingDir, 'companies.json');

  let names;
  try {
    names = await fsp.readdir(dataDir);
  } catch (cause) {
    // 目录可能被移动或重建：把实际尝试过的绝对路径写进错误，便于自助排查。
    return {
      ok: false,
      error: {
        code: 'board-missing',
        message: `「${project.title}」里没有可读的简报数据目录（${dataDir}）。${env.setupHint || DEFAULT_SETUP_HINT}原因：${reason(cause, 'unknown')}。`,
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
  // 单份成稿坏掉不该拖垮整块看板，但也不能静默：把坏文件名回传给前端提示。
  const warnings = [];
  for (const name of files.slice(0, maxDays)) {
    try {
      const brief = JSON.parse(await fsp.readFile(path.join(dataDir, name), 'utf8'));
      if (brief && typeof brief.date === 'string' && Array.isArray(brief.items)) {
        days.push(brief);
      } else {
        warnings.push(`${name}：缺少 date 或 items，已跳过`);
      }
    } catch (cause) {
      warnings.push(`${name}：${reason(cause, '解析失败')}，已跳过`);
    }
  }

  let topics = {};
  try {
    topics = JSON.parse(await fsp.readFile(topicsFile, 'utf8'));
  } catch {
    topics = {};
  }

  /* 议题交锋：缺文件时不显示这一块；坏文件同样不显示，但进 warnings。 */
  const debated = await readDebates(debatesFile);
  if (debated.warning) warnings.push(debated.warning);
  /* 公司追踪：同一套读法，缺文件时页面入口隐藏。 */
  const tracked = await readCompanies(companiesFile);
  if (tracked.warning) warnings.push(tracked.warning);
  const paths = await readPaths(briefingDir, dataDir);

  return {
    ok: true,
    value: {
      project,
      dataDir,
      generatedAt: new Date().toISOString(),
      topics,
      debates: debated.debates,
      companies: tracked.companies,
      paths,
      days,
      warnings,
      fileCount: files.length,
    },
  };
}

/** 把参数收成 [min, max] 内的整数；不是数字时用缺省值。 */
function clampInt(value, min, max, fallback) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** 参数错误的信封。 */
function badParam(message) {
  return { ok: false, error: { code: 'bad-param', message } };
}

/** 取一个可选的字符串参数；空串当作没给。 */
function optString(params, key) {
  const value = params && params[key];
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value.trim() : String(value).trim();
}

/** 一条的题头：schema 2 用 headline，旧稿退回 thesis，再退回中文标题。 */
function headlineOf(item) {
  if (!item || typeof item !== 'object') return '';
  return String(item.headline || item.thesis || item.title_zh || item.title || '');
}

/** 一期的摘要信息，供列表用。 */
function briefDigest(day) {
  const items = Array.isArray(day.items) ? day.items : [];
  const leadId = day.lead && typeof day.lead.id === 'string' ? day.lead.id : null;
  const leadItem = leadId ? items.find((item) => item && item.id === leadId) : null;
  const topics = {};
  for (const item of items) {
    for (const slug of (item && Array.isArray(item.topics) ? item.topics : [])) topics[slug] = (topics[slug] || 0) + 1;
  }
  return {
    date: day.date,
    items: items.length,
    lead: leadItem ? { id: leadItem.id, headline: headlineOf(leadItem) } : null,
    theme: day.cover && typeof day.cover.theme === 'string' ? day.cover.theme : '',
    topics,
  };
}

/**
 * 'briefs'：最近几期的目录。params.limit 默认 14，范围 1–90。
 * value = { project, dataDir, fileCount, total, briefs: [{ date, items, lead, theme, topics }], warnings }
 */
async function listBriefs(env, params) {
  const board = await readBoard(env);
  if (!board.ok) return board;
  const limit = clampInt(params && params.limit, 1, MAX_DAYS, 14);
  const { project, dataDir, fileCount, days, warnings } = board.value;
  return {
    ok: true,
    value: { project, dataDir, fileCount, total: days.length, briefs: days.slice(0, limit).map(briefDigest), warnings },
  };
}

/**
 * 'brief'：一期或一条。params.date 缺省为最新一期，须是 YYYY-MM-DD；params.item 是条目 id。
 * 日期和 id 只在已读入的数据里查找，不拼进文件路径。
 * value = { date, topics, brief, item }（不给 item 时 item 为 null）
 */
async function getBrief(env, params) {
  const date = optString(params, 'date');
  const itemId = optString(params, 'item');
  if (date !== '' && !DATE_RE.test(date)) return badParam(`日期「${date.slice(0, 40)}」格式不对，应为 YYYY-MM-DD。`);
  if (itemId.length > 64) return badParam('条目 id 过长。');
  const board = await readBoard(env);
  if (!board.ok) return board;
  const { days, topics } = board.value;
  const brief = date === '' ? days[0] : days.find((day) => day.date === date);
  if (!brief) {
    const near = days.slice(0, 7).map((day) => day.date).join('、');
    return { ok: false, error: { code: 'brief-not-found', message: `没有 ${date} 这一期。最近几期：${near}。` } };
  }
  let item = null;
  if (itemId !== '') {
    item = (brief.items || []).find((entry) => entry && entry.id === itemId) || null;
    if (!item) {
      const ids = (brief.items || []).map((entry) => entry && entry.id).filter(Boolean).join('、');
      return { ok: false, error: { code: 'item-not-found', message: `${brief.date} 这一期没有条目「${itemId}」。这一期的条目：${ids}。` } };
    }
  }
  return { ok: true, value: { date: brief.date, topics, brief, item } };
}

/**
 * 'debates'：议题交锋。params.status 取 active / cooling / all（缺省 all）。
 * value = { available, updated, windowDays, overview, total, debates, warnings }；没有 debates.json 时 available 为 false。
 */
async function listDebates(env, params) {
  const status = optString(params, 'status') || 'all';
  if (!['active', 'cooling', 'all'].includes(status)) return badParam(`status 只能是 active、cooling 或 all，收到「${status.slice(0, 20)}」。`);
  const board = await readBoard(env, { days: 1 });
  if (!board.ok) return board;
  const file = board.value.debates;
  const all = file && Array.isArray(file.debates) ? file.debates.filter((one) => one && typeof one === 'object') : [];
  const isCooling = (one) => one.status === 'cooling';
  const debates = status === 'all' ? all : all.filter((one) => (status === 'cooling' ? isCooling(one) : !isCooling(one)));
  return {
    ok: true,
    value: {
      available: Boolean(file),
      updated: file && typeof file.updated === 'string' ? file.updated : null,
      windowDays: file && typeof file.window_days === 'number' ? file.window_days : null,
      overview: file && file.overview && typeof file.overview === 'object' ? file.overview : null,
      total: all.length,
      debates,
      warnings: board.value.warnings.filter((w) => w.startsWith('debates.json')),
    },
  };
}

/**
 * 'companies'：公司追踪。params.id 可选，给了只返回那一家（id 只在已读入的数据里比对）。
 * value = { available, updated, total, ids, companies, warnings }；没有 companies.json 时 available 为 false、companies 为空数组。
 */
async function listCompanies(env, params) {
  const id = optString(params, 'id');
  if (id !== '' && !COMPANY_ID_RE.test(id)) return badParam(`公司 id「${id.slice(0, 40)}」格式不对，应为小写字母、数字和连字符，如 anthropic。`);
  const board = await readBoard(env, { days: 1 });
  if (!board.ok) return board;
  const file = board.value.companies;
  const all = file ? file.companies : [];
  const ids = all.map((one) => one.id);
  let companies = all;
  if (id !== '') {
    companies = all.filter((one) => one.id === id);
    if (file && companies.length === 0) {
      return { ok: false, error: { code: 'company-not-found', message: `companies.json 里没有公司「${id}」。现有公司：${ids.join('、') || '（没有公司）'}。` } };
    }
  }
  return {
    ok: true,
    value: {
      available: Boolean(file),
      updated: file && typeof file.updated === 'string' ? file.updated : null,
      total: all.length,
      ids,
      companies,
      warnings: board.value.warnings.filter((w) => w.startsWith('companies.json')),
    },
  };
}

/** 一条里参与检索的文本，按字段给权重。旧稿的 thesis / chain / points 也算。 */
function searchFields(item) {
  const fields = [];
  const add = (name, weight, value) => {
    if (typeof value === 'string' && value.trim() !== '') fields.push({ name, weight, text: value });
  };
  const list = (value) => (Array.isArray(value) ? value : []);
  add('题头', 5, headlineOf(item));
  add('标题', 4, [item.title, item.title_zh].filter(Boolean).join(' / '));
  add('受访者', 4, item.guest);
  add('节目', 4, item.show || item.outlet);
  add('关键词', 3, list(item.keywords).join(' '));
  add('人物与机构', 3, list(item.entities).map((e) => e && [e.name, e.note].filter(Boolean).join(' ')).join(' / '));
  add('摘要', 2, item.summary && item.summary.core);
  add('摘要', 2, list(item.summary && item.summary.bullets).map((b) => b && b.text).filter(Boolean).join(' '));
  add('论证', 1, item.logic && item.logic.argument);
  add('论证', 1, list(item.logic && item.logic.steps).join(' '));
  add('观点', 1, list(item.views).flatMap((g) => list(g && g.claims)).map((c) => c && c.claim).filter(Boolean).join(' '));
  add('与研究', 1, list(item.research).map((r) => r && r.text).filter(Boolean).join(' '));
  add('旧稿', 1, [typeof item.chain === 'string' ? item.chain : list(item.chain).join(' '), list(item.points).map((p) => (typeof p === 'string' ? p : p && p.text)).join(' ')].join(' '));
  return fields;
}

/** 以第一个命中词为中心截一段，两侧各约 40 字。 */
function snippetOf(text, term) {
  const flat = text.replace(/\s+/g, ' ');
  const at = flat.toLowerCase().indexOf(term);
  if (at < 0) return flat.slice(0, 80);
  const start = Math.max(0, at - 40);
  const end = Math.min(flat.length, at + term.length + 40);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

/**
 * 'search'：在已读入的简报里找条目。params.query 必填（空格分隔的词须全部出现，不分大小写）；
 * topic 限定主题 slug；since / until 限定日期（YYYY-MM-DD，含端点）；limit 默认 20，范围 1–50。
 * value = { query, total, hits: [{ date, id, headline, guest, show, topics, matched, snippet, score }] }
 */
async function search(env, params) {
  const query = optString(params, 'query');
  if (query === '') return badParam('请给出要搜索的词（query）。');
  if (query.length > 100) return badParam('搜索词太长，请控制在 100 字以内。');
  const topic = optString(params, 'topic');
  const since = optString(params, 'since');
  const until = optString(params, 'until');
  for (const [key, value] of [['since', since], ['until', until]]) {
    if (value !== '' && !DATE_RE.test(value)) return badParam(`${key} 应为 YYYY-MM-DD，收到「${value.slice(0, 20)}」。`);
  }
  const limit = clampInt(params && params.limit, 1, 50, 20);
  const board = await readBoard(env);
  if (!board.ok) return board;
  const { days, topics } = board.value;
  if (topic !== '' && !Object.prototype.hasOwnProperty.call(topics, topic)) {
    return badParam(`没有主题「${topic.slice(0, 30)}」。可用的主题：${Object.keys(topics).join('、') || '（topics.json 为空）'}。`);
  }
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  for (const day of days) {
    if ((since !== '' && day.date < since) || (until !== '' && day.date > until)) continue;
    for (const item of day.items || []) {
      if (!item || typeof item !== 'object') continue;
      if (topic !== '' && !(Array.isArray(item.topics) && item.topics.includes(topic))) continue;
      const fields = searchFields(item);
      const all = fields.map((f) => f.text).join('\n').toLowerCase();
      if (!terms.every((term) => all.includes(term))) continue;
      let score = 0;
      const matched = [];
      let best = null;
      for (const field of fields) {
        const lower = field.text.toLowerCase();
        const count = terms.filter((term) => lower.includes(term)).length;
        if (count === 0) continue;
        score += field.weight * count;
        if (!matched.includes(field.name)) matched.push(field.name);
        if (!best || field.weight * count > best.rank) best = { rank: field.weight * count, field };
      }
      hits.push({
        date: day.date,
        id: item.id,
        headline: headlineOf(item),
        guest: item.guest || '',
        show: item.show || item.outlet || '',
        topics: Array.isArray(item.topics) ? item.topics : [],
        matched,
        snippet: best ? snippetOf(best.field.text, terms.find((term) => best.field.text.toLowerCase().includes(term))) : '',
        score,
      });
    }
  }
  hits.sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { ok: true, value: { query, total: hits.length, hits: hits.slice(0, limit) } };
}

/**
 * 通用 API 分发。name = fetch('/api/beyond-token/<name>') 的路径段。
 * 新增路由时在此 switch 加 case，并同步 docs/host-contract.md 的路由表。
 * 所有路由只读；参数只用来在已读入的数据里筛选，不拼进文件路径。
 * @param {string} name
 * @param {{ method?: string, params?: any, env: any }} ctx
 */
async function api(name, ctx) {
  const env = (ctx && ctx.env) || {};
  const params = (ctx && ctx.params && typeof ctx.params === 'object') ? ctx.params : {};
  switch (name) {
    case 'board':
      return readBoard(env, { days: params.days });
    case 'briefs':
      return listBriefs(env, params);
    case 'brief':
      return getBrief(env, params);
    case 'debates':
      return listDebates(env, params);
    case 'companies':
      return listCompanies(env, params);
    case 'search':
      return search(env, params);

    default:
      return {
        ok: false,
        error: { code: 'unknown-route', message: `没有名为「${name}」的看板路由。` },
      };
  }
}

module.exports = {
  readBoard, readDebates, readCompanies, readPaths, hasBriefs, api, makeProject, normalizePath,
  listBriefs, getBrief, listDebates, listCompanies, search, headlineOf, MAX_DAYS, DATE_RE, COMPANY_ORDER,
};
