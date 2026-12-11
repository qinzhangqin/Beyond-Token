/**
 * 装载两份共享代码，供 MCP server 与静态快照使用。
 *
 * - board-host.js：数据核心，按 Orca worker 与 DSH index.js 相同的方式（new Function + CommonJS）装载；
 * - client.js：只取其中的纯函数（议题与公司的签名、总结新鲜度、复制提示词）和中文词条，
 *   用假的模块加载器和 React 执行，不渲染任何界面。规则只有 client.js 一份。
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 仓库根目录（含 board-host.js、client.js）。 */
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * 装载数据核心 board-host.js。
 * @param {string} [file]
 * @returns {object} board-host.js 的导出
 */
export function loadBoardHost(file = join(ROOT, 'board-host.js')) {
  const source = readFileSync(file, 'utf8');
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, createRequire(file));
  return module.exports;
}

/**
 * 从 client.js 取纯函数与词条。
 * @param {string} [file]
 * @returns {{ debatePrompt: Function, debateSignature: Function, overviewSignature: Function,
 *   debateSummary: Function, debateOverview: Function, companySignature: Function, companySummary: Function,
 *   mark: string, t: (key: string) => string }}
 */
export function loadClientHelpers(file = join(ROOT, 'client.js')) {
  const source = readFileSync(file, 'utf8');
  let captured = null;
  const fakeWindow = { __ModuleLoader__: { load(mod) { captured = mod; } } };
  new Function('window', source)(fakeWindow);
  if (!captured || typeof captured.factory !== 'function') throw new Error('client.js 没有调用 window.__ModuleLoader__.load');
  const React = { createElement() { return null; }, Fragment: 'fragment' };
  const module = captured.factory((name) => {
    if (name === 'react') return React;
    throw new Error(`client.js 请求了未知模块 ${name}`);
  });
  for (const name of ['debatePrompt', 'debateSignature', 'overviewSignature', 'debateSummary', 'debateOverview', 'companySignature', 'companySummary']) {
    if (typeof module[name] !== 'function') throw new Error(`client.js 没有导出 ${name}`);
  }

  /* 跑一遍 apply(ctx)，只收词条：slots / effect 都是空操作。 */
  let dictionaries = null;
  const ctx = {
    locale: {
      bind: () => (key) => key,
      register: (ns, dicts) => { dictionaries = dicts; return () => {}; },
    },
    effect: (fn) => { fn(); return () => {}; },
    slots: { inject: (name, fn) => fn(), register: () => () => {} },
  };
  if (typeof module.apply === 'function') module.apply(ctx);
  const zh = (dictionaries && dictionaries.zh) || {};
  const t = (key) => (typeof zh[key] === 'string' ? zh[key] : key);

  return {
    debatePrompt: module.debatePrompt,
    debateSignature: module.debateSignature,
    overviewSignature: module.overviewSignature,
    debateSummary: module.debateSummary,
    debateOverview: module.debateOverview,
    companySignature: module.companySignature,
    companySummary: module.companySummary,
    mark: module.mark,
    t,
  };
}
