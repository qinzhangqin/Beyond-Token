/**
 * 简报数据目录的设置。没有默认路径：按下面的顺序找，都没有就返回一段「怎么设置」的提示。
 *
 *   1. 命令行参数 --data <绝对路径>
 *   2. 环境变量 BEYOND_TOKEN_DATA_DIR
 *   3. 设置文件 <XDG_CONFIG_HOME 或 ~/.config>/beyond-token/config.json 里的 dataDir
 *      （用 `node bin/beyond-token.mjs config --data <绝对路径>` 写入）
 *
 * 宿主没展开的占位符（如插件里没填的 ${user_config.dataDir}）和空串都当作没设置。
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

/** 环境变量名。 */
export const DATA_ENV = 'BEYOND_TOKEN_DATA_DIR';

/** 设置文件的位置。 */
export function configFile(env = process.env) {
  const base = env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(homedir(), '.config');
  return join(base, 'beyond-token', 'config.json');
}

/** 去掉首尾空白和尾斜杠；没展开的占位符当作空。 */
function clean(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text === '' || text.includes('${')) return '';
  return text.length > 1 ? text.replace(/\/+$/, '') : text;
}

/** 从命令行参数里取 --data 的值。 */
export function dataArg(argv = []) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--data') return argv[i + 1] ?? '';
    if (typeof argv[i] === 'string' && argv[i].startsWith('--data=')) return argv[i].slice('--data='.length);
  }
  return '';
}

/** 读设置文件里的 dataDir；没有文件或坏文件都当作没设置。 */
export function readConfigFile(env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(configFile(env), 'utf8'));
    return parsed && typeof parsed.dataDir === 'string' ? parsed.dataDir : '';
  } catch {
    return '';
  }
}

/**
 * 没设置时给用户的提示，写明三种设置办法。
 * @param {string} root - 仓库绝对路径，用来拼命令。
 */
export function setupHelp(root) {
  const cli = join(root, 'bin', 'beyond-token.mjs');
  return [
    'Token之上：还没有设置简报数据目录（briefing/data 的绝对路径，里面放 *.brief.json）。任选一种办法设置，然后重启所在的客户端：',
    `1. 写进设置文件：node "${cli}" config --data /绝对路径/briefing/data`,
    `2. 在 MCP 配置里给环境变量 ${DATA_ENV}=/绝对路径/briefing/data`,
    `3. Claude Code 插件：echo '{"dataDir":"/绝对路径/briefing/data"}' | claude plugin configure beyond-token@beyond-token --values-stdin`,
  ].join('\n');
}

/**
 * 解析数据目录。
 * @param {{ argv?: string[], env?: object }} [options]
 * @returns {{ ok: true, dataDir: string, source: string } | { ok: false, reason: string }}
 */
export function resolveDataDir({ argv = [], env = process.env } = {}) {
  const candidates = [
    ['--data', clean(dataArg(argv))],
    [DATA_ENV, clean(env[DATA_ENV])],
    [configFile(env), clean(readConfigFile(env))],
  ];
  for (const [source, value] of candidates) {
    if (value === '') continue;
    if (!isAbsolute(value)) return { ok: false, reason: `${source} 给的「${value}」不是绝对路径。` };
    return { ok: true, dataDir: value, source };
  }
  return { ok: false, reason: 'missing' };
}
