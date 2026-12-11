/**
 * Token之上 MCP server（stdio，零依赖）。
 *
 * 传输：标准输入输出上按行分隔的 JSON-RPC 2.0。日志只写标准错误。
 * 方法：initialize、ping、tools/list、tools/call、resources/list、resources/read，以及通知 notifications/*。
 *
 * 数据：每次工具调用都重新装载 board-host.js 和 client.js 的纯函数，改了共享代码不用重启客户端。
 * 界面：客户端在 initialize 里声明 capabilities.extensions["io.modelcontextprotocol/ui"] 时，
 * 才列出只给界面用的 board_data 和 ui:// 资源；环境变量 BEYOND_TOKEN_UI=on / off 可强制打开或关闭。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveDataDir, setupHelp } from './config.mjs';
import { ROOT, loadBoardHost, loadClientHelpers } from './load.mjs';
import { APP_MIME, BOARD_URI, createToolRunner, resourceDefinitions, toolDefinitions } from './tools.mjs';
import { buildBoardHtml } from './ui.mjs';

/** MCP Apps 扩展的标识。 */
export const UI_EXTENSION = 'io.modelcontextprotocol/ui';

/** 支持的 MCP 协议版本，新的在前。 */
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const INSTRUCTIONS = [
  'Token之上：每日访谈简报（播客、视频、长文访谈）的只读查询。',
  '先用 list_briefs 看最近几期，get_brief 读一期或一条全文，search 按词找条目，',
  'get_debates 与 get_debate_summary 看不同受访者对同一问题的相反判断及 AI 总结，',
  'get_companies 看 Anthropic、OpenAI、Google DeepMind、英伟达自己怎么说、别人怎么说它。',
  '引用时写明日期和条目 id（如 2026-12-10 it-1）。open_board 打开看板界面。',
].join('');

/** 客户端是否声明了 MCP Apps 能力。 */
export function clientSupportsUi(capabilities, env = process.env) {
  const forced = String(env.BEYOND_TOKEN_UI || '').toLowerCase();
  if (forced === 'on') return true;
  if (forced === 'off') return false;
  const ext = capabilities && capabilities.extensions && capabilities.extensions[UI_EXTENSION];
  if (!ext || typeof ext !== 'object') return false;
  const types = Array.isArray(ext.mimeTypes) ? ext.mimeTypes : null;
  return types === null || types.includes(APP_MIME);
}

/**
 * 建一个 server。handle(message) 处理一条 JSON-RPC 消息，返回回复（通知返回 null）。
 * @param {{ argv?: string[], env?: object, root?: string }} [options]
 */
export function createServer({ argv = [], env = process.env, root = ROOT } = {}) {
  const state = { ui: false, initialized: false };
  const help = setupHelp(root);

  const callTool = (name, args, context) => {
    const runner = createToolRunner({
      host: loadBoardHost(join(root, 'board-host.js')),
      helpers: loadClientHelpers(join(root, 'client.js')),
      root,
      settings: () => resolveDataDir({ argv, env }),
      setupHelp: help,
    });
    return runner(name, args, context);
  };

  const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  async function dispatch(method, params, id) {
    switch (method) {
      case 'initialize': {
        const requested = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        state.ui = clientSupportsUi(params && params.capabilities, env);
        state.initialized = true;
        return reply(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: 'beyond-token', title: 'Token之上', version: VERSION },
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping':
        return reply(id, {});
      case 'tools/list':
        return reply(id, { tools: toolDefinitions({ ui: state.ui }) });
      case 'tools/call': {
        const name = params && typeof params.name === 'string' ? params.name : '';
        const result = await callTool(name, params && params.arguments, { ui: state.ui });
        if (result === null) return fail(id, -32602, `没有名为「${name}」的工具。`);
        return reply(id, result);
      }
      case 'resources/list':
        return reply(id, { resources: state.ui ? resourceDefinitions() : [] });
      case 'resources/templates/list':
        return reply(id, { resourceTemplates: [] });
      case 'resources/read': {
        const uri = params && typeof params.uri === 'string' ? params.uri : '';
        if (uri !== BOARD_URI) return fail(id, -32002, `没有资源 ${uri}`);
        const html = buildBoardHtml({ root, mode: 'mcp-app' });
        return reply(id, {
          contents: [{ uri: BOARD_URI, mimeType: APP_MIME, text: html, _meta: { ui: { prefersBorder: false } } }],
        });
      }
      default:
        return fail(id, -32601, `不支持的方法 ${method}`);
    }
  }

  return {
    state,
    async handle(message) {
      if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
        return fail(null, -32600, '不是合法的 JSON-RPC 2.0 消息');
      }
      const { id, method, params } = message;
      const isRequest = id !== undefined && id !== null;
      if (typeof method !== 'string') return isRequest ? fail(id, -32600, '缺少 method') : null;
      if (!isRequest) return null; /* 通知（notifications/initialized、notifications/cancelled 等）不回复。 */
      try {
        return await dispatch(method, params, id);
      } catch (cause) {
        return fail(id, -32603, `内部错误：${cause && cause.message ? cause.message : cause}`);
      }
    },
  };
}

/**
 * 在标准输入输出上运行 server，直到标准输入关闭。
 * @param {{ argv?: string[], env?: object, input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [options]
 */
export function runStdio({ argv = [], env = process.env, input = process.stdin, output = process.stdout } = {}) {
  const server = createServer({ argv, env });
  let buffer = '';
  let queue = Promise.resolve();
  const write = (value) => {
    if (value) output.write(`${JSON.stringify(value)}\n`);
  };
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, at).replace(/\r$/, '');
      buffer = buffer.slice(at + 1);
      if (line.trim() === '') continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: '无法解析的 JSON' } });
        continue;
      }
      /* 按到达顺序回复。 */
      queue = queue.then(() => server.handle(message)).then(write, (cause) => {
        process.stderr.write(`beyond-token: ${cause && cause.stack ? cause.stack : cause}\n`);
      });
    }
  });
  input.on('end', () => {
    queue.then(() => process.exit(0));
  });
  return server;
}
