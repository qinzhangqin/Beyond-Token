#!/usr/bin/env node
/**
 * Token之上命令行。
 *
 *   beyond-token serve    [--data <dir>]                      启动 stdio MCP server（给 Claude Code、Codex、Claude 桌面端）
 *   beyond-token snapshot [--data <dir>] [--out <file>] [--days N] [--lang zh|en]   生成一份静态网页快照，浏览器打开就是完整看板
 *   beyond-token config   [--data <dir>]                      写入或查看数据目录设置
 *
 * 数据目录没有默认路径：依次取 --data、环境变量 BEYOND_TOKEN_DATA_DIR、设置文件，都没有就提示怎么设置。
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { configFile, dataArg, resolveDataDir, setupHelp } from '../mcp/config.mjs';
import { ROOT, loadBoardHost } from '../mcp/load.mjs';
import { runStdio } from '../mcp/server.mjs';
import { buildBoardHtml } from '../mcp/ui.mjs';

const [command, ...rest] = process.argv.slice(2);

/** 取 --name 的值。 */
function option(name) {
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === `--${name}`) return rest[i + 1] ?? '';
    if (rest[i].startsWith(`--${name}=`)) return rest[i].slice(name.length + 3);
  }
  return '';
}

/** ~ 开头的路径展开成家目录。 */
function expandHome(p) {
  return p === '~' || p.startsWith('~/') ? join(homedir(), p.slice(1)) : p;
}

function die(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function usage() {
  process.stdout.write([
    'Token之上（Beyond-Token）命令行',
    '',
    '  node bin/beyond-token.mjs serve    [--data <briefing/data 绝对路径>]',
    '      启动 stdio MCP server。',
    '  node bin/beyond-token.mjs snapshot [--data <dir>] [--out <file.html>] [--days N] [--lang zh|en]',
    '      生成静态网页快照（默认写到当前目录 beyond-token-<最新日期>.html，最多 90 期，界面中文）。',
    '  node bin/beyond-token.mjs config   [--data <dir>]',
    `      写入数据目录设置（${configFile()}），不带参数时显示当前设置。`,
    '',
  ].join('\n'));
}

async function snapshot() {
  const found = resolveDataDir({ argv: rest });
  if (!found.ok) die(found.reason === 'missing' ? setupHelp(ROOT) : `${found.reason}\n\n${setupHelp(ROOT)}`);
  const days = Number(option('days') || 90);
  if (!Number.isInteger(days) || days < 1 || days > 90) die('--days 应为 1 到 90 的整数。');
  const briefingDir = dirname(found.dataDir);
  const host = loadBoardHost();
  const answer = await host.api('board', {
    params: { days },
    env: { dataDir: found.dataDir, briefingDir, topicsPath: join(briefingDir, 'topics.json'), setupHint: '请检查 --data 或数据目录设置。' },
  });
  if (!answer.ok) die(`Token之上：${answer.error.message}`);
  const latest = answer.value.days[0]?.date ?? 'empty';
  const out = resolve(expandHome(option('out') || `beyond-token-${latest}.html`));
  const lang = option('lang') || 'zh';
  if (lang !== 'zh' && lang !== 'en') die('--lang 只能是 zh 或 en。');
  const html = buildBoardHtml({ root: ROOT, mode: 'snapshot', envelope: answer.value, title: `Token之上 · ${latest}`, lang });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html, 'utf8');
  process.stdout.write(`已生成快照：${out}\n${answer.value.days.length} 期，最新 ${latest}，${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(0)} KB。用浏览器打开这个文件即可。\n`);
  if (answer.value.warnings.length > 0) process.stdout.write(`跳过的文件：${answer.value.warnings.join('；')}\n`);
}

function config() {
  const file = configFile();
  const given = dataArg(rest).trim();
  if (given === '') {
    const found = resolveDataDir({ argv: [] });
    process.stdout.write(found.ok
      ? `当前数据目录：${found.dataDir}\n来源：${found.source}\n设置文件：${file}\n`
      : `${found.reason === 'missing' ? setupHelp(ROOT) : found.reason}\n设置文件：${file}\n`);
    return;
  }
  const dataDir = resolve(expandHome(given));
  if (!isAbsolute(given) && !given.startsWith('~')) process.stdout.write(`已把相对路径展开为 ${dataDir}\n`);
  if (!existsSync(dataDir)) die(`目录不存在：${dataDir}`);
  const briefs = readdirSync(dataDir).filter((name) => name.endsWith('.brief.json')).length;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ dataDir }, null, 2)}\n`, 'utf8');
  process.stdout.write(`已写入 ${file}\n数据目录：${dataDir}（${briefs} 份简报）\n`);
  if (briefs === 0) process.stdout.write('注意：这个目录里还没有 *.brief.json。\n');
}

switch (command) {
  case 'serve':
    runStdio({ argv: rest });
    break;
  case 'snapshot':
    await snapshot();
    break;
  case 'config':
    config();
    break;
  case undefined:
  case 'help':
  case '--help':
  case '-h':
    usage();
    break;
  default:
    usage();
    process.exit(1);
}
