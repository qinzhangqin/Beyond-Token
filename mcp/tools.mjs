/**
 * MCP 工具：定义与处理。全部只读；参数只在已读入的数据里筛选，不拼进文件路径。
 *
 * 给模型看的工具只返回 Markdown（content 里一段 text），不返回 structuredContent，
 * 并都带 limit。只给界面用的 board_data 返回完整看板信封（structuredContent），
 * 在 tools/list 里标 visibility: ["app"]，而且只对声明了 MCP Apps 能力的客户端列出。
 */
import { dirname, join } from 'node:path';
import {
  MAX_TEXT, cap, formatBriefs, formatCompanies, formatCompany, formatDebate, formatDebates, formatIssue, formatItem, formatSearch,
} from './format.mjs';

/** 看板界面资源。 */
export const BOARD_URI = 'ui://beyond-token/board.html';

/** MCP Apps 的 MIME 类型。 */
export const APP_MIME = 'text/html;profile=mcp-app';

/** 只读工具的注解。 */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const int = (min, max, dflt, description) => ({ type: 'integer', minimum: min, maximum: max, default: dflt, description });

/** 工具定义。ui 为 true 时才列出只给界面用的 board_data。 */
export function toolDefinitions({ ui }) {
  const tools = [
    {
      name: 'list_briefs',
      title: '简报列表',
      description: 'Token之上每日访谈简报：列出最近几期的日期、条数、首选题头和今日主线。用户问「最近有什么访谈」「这几天的简报」时先用它。',
      inputSchema: {
        type: 'object',
        properties: { limit: int(1, 90, 14, '列出几期，默认 14') },
        additionalProperties: false,
      },
      annotations: { title: '简报列表', ...READ_ONLY },
    },
    {
      name: 'get_brief',
      title: '读一期或一条简报',
      description: '读一期简报（每条的题头、受访者、主题、一句摘要），或加 item_id 读其中一条的全文：摘要、论述逻辑、主要观点与证据、关键展望、风险。date 缺省为最新一期。',
      inputSchema: {
        type: 'object',
        properties: {
          date: { ...DATE, description: '日期 YYYY-MM-DD，缺省为最新一期' },
          item_id: { type: 'string', maxLength: 64, description: '条目 id，如 it-1；给了就返回这一条的全文' },
          limit: int(1, 20, 10, '一期里最多列几条，默认 10'),
        },
        additionalProperties: false,
      },
      annotations: { title: '读简报', ...READ_ONLY },
    },
    {
      name: 'get_debates',
      title: '议题交锋列表',
      description: '列出议题交锋：不同访谈对同一问题的相反判断。每个议题给出问题、各方立场、最近出现日期和 AI 总结是否最新，活跃议题另附本周总览。',
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['active', 'cooling', 'all'], default: 'active', description: 'active 活跃（默认）、cooling 降温、all 全部' },
          limit: int(1, 30, 10, '最多列几个议题，默认 10'),
        },
        additionalProperties: false,
      },
      annotations: { title: '议题交锋', ...READ_ONLY },
    },
    {
      name: 'get_debate_summary',
      title: '议题详情与 AI 总结',
      description: '看一个议题：各方按立场分组的说法（人名、日期、条目），以及 AI 总结（分歧实质、哪方证据更硬、下一步追什么、检验节点）和它是否最新。总结过期或缺失时附上看板「复制提示词」的同一段文字。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', maxLength: 80, description: '议题 id，从 get_debates 的 id 列取' },
          limit: int(1, 40, 20, '最多列几方，默认 20'),
        },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: { title: '议题详情', ...READ_ONLY },
    },
    {
      name: 'get_companies',
      title: '公司追踪',
      description: '公司追踪：Anthropic、OpenAI、Google DeepMind、英伟达四家公司自己怎么说（员工与高管访谈、官方发文、署名长文）、别人怎么说它（投资人、对手、分析师、媒体，标看多看空），两边对不上或前后口风变了的地方，以及 AI 总结。不给 id 列出四家的概况，给 id 看一家的全部说法。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', maxLength: 40, description: '公司 id：anthropic、openai、google-deepmind 或 nvidia；不给则列出全部公司的概况' },
          limit: int(1, 50, 15, '看一家时，「它自己说」「别人怎么说它」两栏各最多列几条，默认 15'),
        },
        additionalProperties: false,
      },
      annotations: { title: '公司追踪', ...READ_ONLY },
    },
    {
      name: 'search',
      title: '搜索简报',
      description: '在最近 90 期简报里搜条目：题头、标题、受访者、节目、关键词、人物机构、摘要、论证、观点。空格分隔的词须全部出现。可按主题和日期筛选。',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 100, description: '搜索词，空格分隔的多个词须全部出现' },
          topic: { type: 'string', maxLength: 40, description: '主题 slug，如 embodied、capital、bizmodel、narrative' },
          since: { ...DATE, description: '起始日期（含）' },
          until: { ...DATE, description: '结束日期（含）' },
          limit: int(1, 50, 20, '最多返回几条，默认 20'),
        },
        required: ['query'],
        additionalProperties: false,
      },
      annotations: { title: '搜索简报', ...READ_ONLY },
    },
    {
      name: 'open_board',
      title: '打开看板',
      description: '打开 Token之上看板界面。支持 MCP Apps 的客户端（如 Claude 桌面端）会在对话里显示完整看板；其他客户端返回最新一期的目录和生成静态网页快照的命令。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { title: '打开看板', ...READ_ONLY },
      _meta: {
        ui: { resourceUri: BOARD_URI, visibility: ['model', 'app'] },
        'ui/resourceUri': BOARD_URI,
        'openai/outputTemplate': BOARD_URI,
        'openai/widgetAccessible': true,
        'openai/toolInvocation/invoking': '正在打开看板',
        'openai/toolInvocation/invoked': '已打开看板',
      },
    },
  ];
  if (ui) {
    tools.push({
      name: 'board_data',
      title: '看板数据（界面专用）',
      description: '只给看板界面调用：返回完整看板数据（可达 1 MB 以上）。模型不要调用它，读简报请用 get_brief 或 search。',
      inputSchema: {
        type: 'object',
        properties: { days: int(1, 90, 30, '读入最近几期，默认 30') },
        additionalProperties: false,
      },
      annotations: { title: '看板数据', ...READ_ONLY },
      _meta: { ui: { visibility: ['app'] } },
    });
  }
  return tools;
}

/** 看板界面资源的列表项。 */
export function resourceDefinitions() {
  return [{
    uri: BOARD_URI,
    name: 'beyond-token-board',
    title: 'Token之上看板',
    description: 'Token之上每日访谈简报看板（MCP Apps 界面）。',
    mimeType: APP_MIME,
    _meta: { ui: { prefersBorder: false } },
  }];
}

/** 文字结果。 */
function text(body, isError = false) {
  const result = { content: [{ type: 'text', text: cap(body, MAX_TEXT) }] };
  if (isError) result.isError = true;
  return result;
}

/** 核心路由失败时的文字。 */
function failed(answer) {
  const error = (answer && answer.error) || {};
  return text(`Token之上：${error.message || '读取失败'}（${error.code || 'error'}）`, true);
}

/** 把整数参数收进范围。 */
function clampInt(value, min, max, fallback) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** 可选字符串参数。 */
function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 建一组工具处理函数。
 * @param {{ host: object, helpers: object, root: string, settings: () => ({ ok: boolean, dataDir?: string, reason?: string }), setupHelp: string }} deps
 */
export function createToolRunner({ host, helpers, root, settings, setupHelp }) {
  /** 当前的 env；没设置数据目录时返回 null。 */
  function envOrNull() {
    const found = settings();
    if (!found.ok) return { error: found.reason === 'missing' ? setupHelp : `Token之上：${found.reason}\n\n${setupHelp}` };
    const briefingDir = dirname(found.dataDir);
    return {
      env: {
        dataDir: found.dataDir,
        briefingDir,
        topicsPath: join(briefingDir, 'topics.json'),
        setupHint: '请检查 MCP 设置里的简报数据目录（BEYOND_TOKEN_DATA_DIR 或 beyond-token config --data）。',
      },
    };
  }

  const snapshotCommand = `node "${join(root, 'bin', 'beyond-token.mjs')}" snapshot --out ~/beyond-token.html`;

  const handlers = {
    async list_briefs(args, env) {
      const answer = await host.api('briefs', { params: { limit: clampInt(args.limit, 1, 90, 14) }, env });
      return answer.ok ? text(formatBriefs(answer.value, helpers)) : failed(answer);
    },

    async get_brief(args, env) {
      const itemId = str(args.item_id);
      const answer = await host.api('brief', { params: { date: str(args.date), item: itemId }, env });
      if (!answer.ok) return failed(answer);
      if (answer.value.item) return text(formatItem(answer.value, helpers));
      return text(formatIssue(answer.value, { t: helpers.t, limit: clampInt(args.limit, 1, 20, 10) }));
    },

    async get_debates(args, env) {
      const status = ['active', 'cooling', 'all'].includes(str(args.status)) ? str(args.status) : 'active';
      const answer = await host.api('debates', { params: { status }, env });
      if (!answer.ok) return failed(answer);
      return text(formatDebates(answer.value, { helpers, status, limit: clampInt(args.limit, 1, 30, 10) }));
    },

    async get_debate_summary(args, env) {
      const id = str(args.id);
      if (id === '') return text('Token之上：请给出议题 id（从 get_debates 的 id 列取）。', true);
      const answer = await host.api('board', { params: {}, env });
      if (!answer.ok) return failed(answer);
      const file = answer.value.debates;
      const debates = file && Array.isArray(file.debates) ? file.debates : [];
      const debate = debates.find((one) => one && one.id === id);
      if (!debate) {
        const ids = debates.map((one) => one && one.id).filter(Boolean).join('、') || '（没有议题）';
        return text(`Token之上：没有 id 为「${id.slice(0, 80)}」的议题。现有议题：${ids}。`, true);
      }
      return text(formatDebate(debate, {
        helpers,
        paths: answer.value.paths,
        days: answer.value.days,
        updated: file.updated,
        windowDays: file.window_days,
        limit: clampInt(args.limit, 1, 40, 20),
      }));
    },

    async get_companies(args, env) {
      const id = str(args.id);
      const answer = await host.api('companies', { params: { id }, env });
      if (!answer.ok) return failed(answer);
      if (id === '' || !answer.value.available) return text(formatCompanies(answer.value, { helpers }));
      return text(formatCompany(answer.value.companies[0], { helpers, updated: answer.value.updated, limit: clampInt(args.limit, 1, 50, 15) }));
    },

    async search(args, env) {
      const params = {
        query: str(args.query),
        topic: str(args.topic),
        since: str(args.since),
        until: str(args.until),
        limit: clampInt(args.limit, 1, 50, 20),
      };
      const answer = await host.api('search', { params, env });
      if (!answer.ok) return failed(answer);
      const topics = (await host.api('board', { params: { days: 1 }, env })).value?.topics ?? {};
      const filters = [
        params.topic && `主题 ${topics[params.topic]?.name ?? params.topic}`,
        params.since && `自 ${params.since}`,
        params.until && `至 ${params.until}`,
      ];
      return text(formatSearch(answer.value, { topics, filters }));
    },

    async open_board(args, env, context) {
      const answer = await host.api('brief', { params: {}, env });
      if (!answer.ok) return failed(answer);
      const listing = await host.api('briefs', { params: { limit: 1 }, env });
      const total = listing.ok ? listing.value.total : 0;
      const latest = answer.value.brief;
      const theme = latest.cover && latest.cover.theme ? `今日主线：${latest.cover.theme}` : '';
      if (context.ui) {
        return text(`已在对话里打开 Token之上看板：共 ${total} 期，最新一期 ${latest.date}（${(latest.items || []).length} 条）。${theme}`);
      }
      return text([
        '当前客户端不显示看板界面。要看完整看板，在终端生成一份静态网页快照，再用浏览器打开：',
        '',
        '```sh',
        snapshotCommand,
        '```',
        '',
        `共 ${total} 期。下面是最新一期的目录。`,
        '',
        formatIssue(answer.value, { t: helpers.t, limit: 10 }),
      ].join('\n'));
    },

    async board_data(args, env) {
      const days = clampInt(args.days, 1, 90, 30);
      const answer = await host.api('board', { params: { days }, env });
      if (!answer.ok) return failed(answer);
      return {
        content: [{ type: 'text', text: `Token之上看板数据：${answer.value.days.length} 期（只供看板界面使用）。` }],
        structuredContent: answer.value,
      };
    },
  };

  /**
   * 调一个工具。
   * @returns {Promise<object|null>} CallToolResult；工具名不认识时返回 null
   */
  return async function callTool(name, args, context) {
    const handler = Object.prototype.hasOwnProperty.call(handlers, name) ? handlers[name] : null;
    if (!handler) return null;
    const resolved = envOrNull();
    if (resolved.error) return text(resolved.error, true);
    try {
      return await handler(args && typeof args === 'object' ? args : {}, resolved.env, context);
    } catch (cause) {
      return text(`Token之上：执行 ${name} 时出错：${cause && cause.message ? cause.message : cause}`, true);
    }
  };
}
