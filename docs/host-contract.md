# 宿主接口约定

Token之上看板由三部分组成：

| 部分 | 文件 | 运行位置 | 份数 |
|---|---|---|---|
| 看板界面 | `client.js` | 浏览器（或任何能跑 React 的网页环境） | 所有宿主共用一份 |
| 数据与 API 核心 | `board-host.js` | Node | 所有宿主共用一份 |
| 宿主适配层 | DSH：`index.js`；Orca：`orca-plugin/src/worker.ts` + `orca-plugin/panel/adapter.js` | 各平台自己的进程 | 每个平台一份 |

新平台只写第三部分。适配层做两件事：在界面侧给 `client.js` 准备它要的运行环境，在数据侧把平台的设置解析成 `env` 交给 `board-host.js`。两侧之间只有一条约定：界面发出的 `fetch('/api/beyond-token/<name>')`，由适配层转给 `board-host.js` 的 `api(name, ctx)`，再把返回的信封原样交回界面。

```text
client.js ──fetch('/api/beyond-token/board')──▶ 适配层 ──api('board', { method, params, env })──▶ board-host.js
    ▲                                              │                                                  │
    └──────────── { ok, value } / { ok, error } ◀──┴─────────────── 同一个信封 ◀──────────────────────┘
```

看板只读：不写文件，不发模型请求，不启动 Agent。适配层也要守这一条。

## 一、界面侧：宿主要给 client.js 什么

范例是 Orca 的 `orca-plugin/panel/adapter.js`（约 180 行，下文的「范例」都指它）。

### 1. 模块加载

`client.js` 不是 ES 模块，执行后立刻调用全局的模块加载器：

```js
window.__ModuleLoader__.load({ id: 'beyond-token', factory(require) { … return module; } });
```

宿主要在执行 `client.js` 之前定义 `window.__ModuleLoader__.load(mod)`，在里面调用 `mod.factory(require)`。`require` 只会被问到一个名字 `'react'`，其他名字可以直接抛错。

`factory` 返回的模块对象：

| 字段 | 用途 |
|---|---|
| `apply(ctx)` | 注册词条、侧栏入口和看板页，见下面第 3–5 条 |
| `debatePrompt`、`debateSignature`、`overviewSignature`、`debateSummary`、`debateOverview` | 纯函数，不发请求，测试和其他宿主可以复用 |
| `companySignature`、`companySummary` | 公司追踪的签名与总结新鲜度，规则同议题，与 `briefing/companies_sig.py` 一致 |
| `boardView(view, { days, debates, companies })` | 页面路由的回落：没有数据的页面、已撤掉的 `method` 和不认识的名字都落回 `home` |
| `mark` | 图记的 SVG path（24×24），宿主可以拿来做面板图标 |

执行 `client.js` 原文有两种办法：DSH 由 cordis 打包加载；Orca 面板的 CSP 不允许 `eval` / `new Function`，范例改用内联 `<script>`，把原文放进 `textContent` 再插入 `<head>`。新平台按自己的 CSP 选一种。

### 2. React

`require('react')` 要返回 React 18 或 19 的完整对象。`client.js` 用到 `createElement`、`Fragment`、`useState`、`useEffect`、`useLayoutEffect`、`useRef`、`useCallback`。挂载用的 `ReactDOM.createRoot` 由宿主自己调用，`client.js` 不碰 ReactDOM。范例用的是 `orca-plugin/panel/vendor/react.bundle.js`：React 19 加 `react-dom/client`，打成一个 IIFE，挂在 `window.React` 和 `window.ReactDOM` 上，约 220 KB，可以直接复用。

### 3. locale

```js
ctx.locale.register(ns, { zh: { key: text, … }, en: { … } })  // 返回注销函数
ctx.locale.bind(ns)                                            // 返回 t(key) => string
```

`ns` 固定为 `'beyond-token'`。`t` 找不到当前语言的词条时退回 `zh`，再找不到就返回 key 本身。`t` 不需要支持插值，`client.js` 自己替换 `{name}` 占位符。当前语言由宿主决定，范例读 `window.orca.locale`，以 `en` 开头时用英文，否则用中文。

### 4. effect

```js
ctx.effect(factory, label)
```

宿主立即调用 `factory()`；它返回函数时，把这个函数记作卸载时要调用的清理函数。`label` 只用于日志。

### 5. slots

```js
ctx.slots.inject(name, fn)          // 宿主直接调用 fn() 并返回它的结果即可
ctx.slots.register(spec, Component) // 返回注销函数
```

`client.js` 注册两个位置：

| `spec.name` | 内容 | 宿主必须挂载吗 |
|---|---|---|
| `'main'` | 看板页组件 `BoardPage`，不接收 props | 必须。宿主记下这个组件，用 `ReactDOM.createRoot(el).render(React.createElement(BoardPage))` 挂到自己的容器里 |
| `'sidebar.panellist'` | 侧栏入口图标，`spec.label()` 返回入口名，组件接收 `{ size }` | 可选。没有侧栏的宿主忽略它，范例就是这样做的 |

`apply(ctx)` 跑完以后，宿主没有拿到 `'main'` 组件，就当作加载失败，显示一行提示。

### 6. fetch 转发

`client.js` 只发一个请求：

```js
const response = await fetch('/api/beyond-token/board', { headers: { accept: 'application/json' } });
const payload = await response.json();
```

宿主有真正的 HTTP 服务时（DSH），注册同路径的路由即可。DSH 注册了 `board` 和 `companies` 两条，后者供调试与以后的界面直接取公司追踪；界面目前只用 `board`，公司追踪的数据在它的 `companies` 字段里。没有时（Orca、MCP Apps），在执行 `client.js` 之前替换 `window.fetch`：

- URL 里含 `/api/beyond-token/` 时，取后面一段作 `name`，查询串拆成 `params`；`init.body` 是 JSON 字符串时把字段并入 `params`；`init.method` 缺省为 `GET`；
- 把 `{ name, method, params }` 交给数据侧，拿到信封；
- 返回一个对象，至少带 `ok: true`、`status: 200` 和 `json()`（返回信封）；
- 其他 URL 交回原来的 `fetch`。

界面只看信封里的 `ok`，不看 HTTP 状态码，所以转发失败时也应返回 `{ ok: false, error: { code, message } }` 的信封，`message` 会原样显示给用户。

### 7. 样式与浏览器能力

`client.js` 自带全部 CSS（一个 `<style>` 元素），不加载外部字体或脚本，不访问网络。它读九个设计 token，宿主在 `:root` 上把它们映射到自己的主题变量，才能跟随明暗主题：

```text
--dsw-alias-label-primary      --dsw-alias-label-secondary
--dsw-alias-bg-base            --dsw-alias-bg-layer-1        --dsw-alias-bg-layer-2
--dsw-alias-border-l1          --dsw-alias-border-l2
--dsw-alias-brand-primary      --dsw-alias-state-error-primary
```

范例的映射写在 `orca-plugin/panel/index.html`，每个 token 都带一个系统色兜底。挂载容器要有确定的高度（范例是 `#root { height: 100% }`），看板内部自己滚动。

另外用到的浏览器能力：`ResizeObserver`（按宽度切一栏或两栏）、`requestAnimationFrame`、`navigator.clipboard.writeText`（复制提示词；不可用时退回文本框和 `document.execCommand`）。

## 二、数据侧：宿主要给 board-host.js 什么

### 1. 装载方式

`board-host.js` 是 CommonJS，只 `require` Node 内置模块（`node:fs/promises`、`node:path`）。仓库的 `package.json` 是 `"type": "module"`，所以它不能被 `import`，也不能被普通的 `require` 装载（会被当成 ES 模块）。所有宿主都这样装载：

```js
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

function loadBoardHost(file) {
  const source = readFileSync(file, 'utf8');
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, createRequire(file));
  return module.exports;
}
```

DSH 的 `index.js` 导出了同名函数 `loadBoardHost`，在首次请求时装载一次；Orca 的 worker 每次请求都重新装载，改了 `board-host.js` 不用重装插件。新宿主按需要选其中一种。

改 `board-host.js` 时不要写 `import` / `export` 语法，否则上面的装载会失败。

### 2. env

`api(name, ctx)` 的 `ctx.env` 由宿主注入：

| 字段 | 必填 | 含义 | 缺省 |
|---|---|---|---|
| `dataDir` | 是 | `briefing/data` 的绝对路径，里面放 `*.brief.json` | 没有缺省；缺失或不是绝对路径时返回 `board-no-datadir` |
| `briefingDir` | 否 | `briefing/` 的绝对路径；`debates.json`、`companies.json` 和 `site/` 在这里 | `dataDir` 的上一级 |
| `topicsPath` | 否 | `topics.json` 的绝对路径 | `<dataDir 的上一级>/topics.json` |
| `project` | 否 | 宿主已解析出的项目 `{ key, workspaceId, title, path }`，原样放进信封 | 按 `dataDir` 的上一级生成 `{ key: 'path:<目录>', workspaceId: null, title: <目录名>, path: <目录> }` |
| `setupHint` | 否 | 数据目录读不到时，错误消息里「去哪里改」那一句，写成本平台的设置入口 | `请在设置里把 dataDir 指向 briefing/data。` |
| `favoritesPath` | 否 | 收藏文件的建议位置，预留，当前没有路由使用 | — |
| `now` | 否 | ISO 8601 当前时间，预留 | — |

两个宿主现在给的 env：

| 宿主 | `dataDir` 从哪来 | 其他字段 |
|---|---|---|
| Orca | 设置「简报数据目录」 | `briefingDir` = 上一级，`topicsPath`、`favoritesPath` 在 `briefingDir` 下，不给 `project`、`setupHint` |
| DSH 直读模式 | `config.dataDir` | `topicsPath` 可由 `config.topicsFile` 覆盖；`project` = `path:<上一级>`；`setupHint` 指向 `config.dataDir` |
| DSH 工作区模式 | 最近登记、`<工作区>/briefing/data` 里有简报的第一个工作区 | `project` = `ws:<工作区 id>`，其余字段都在 `<工作区>/briefing` 下 |
| DSH 显式参数 | 查询参数 `projectKey`（`ws:<id>` / `path:<目录>`）或 `sessionId` | 同工作区模式 |

### 3. 两个目录的设置

新平台至少要让用户设置两个绝对路径：

| 设置 | 指向 | 用途 |
|---|---|---|
| 简报数据目录 | `briefing/data` | 变成 `env.dataDir`；`topics.json`、`debates.json`、`companies.json`、`site/` 默认都在它的上一级 |
| 共享代码目录 | 本仓库根目录（含 `client.js` 与 `board-host.js`） | 宿主从这里读两份共享代码 |

DSH 的代码目录就是插件包本身，不需要单独设置；数据目录可以不设，按工作区扫描。

Orca 两项都必填，不带默认路径。有一项为空或不是绝对路径时，两个请求都返回 `settings-missing`，消息写明缺哪一项、去哪里填，面板原样显示。

新平台建议沿用 Orca 的做法，不猜路径，没填就提示。

## 三、api(name, ctx) 的路由与返回形状

```js
const answer = await api(name, { method: 'GET', params: {}, env });
// answer = { ok: true, value } 或 { ok: false, error: { code, message } }
```

`api` 总是返回信封，不抛异常；`message` 是一句中文，写明下一步该做什么，界面原样显示。

### 路由表

| name | 方法 | params | 返回 |
|---|---|---|---|
| `board` | GET | `days`（可选，1–90，缺省 90） | 看板信封，见下 |
| `briefs` | GET | `limit`（1–90，缺省 14） | `{ project, dataDir, fileCount, total, briefs: [{ date, items, lead, theme, topics }], warnings }` |
| `brief` | GET | `date`（YYYY-MM-DD，缺省最新一期）、`item`（条目 id，可选） | `{ date, topics, brief, item }`；不给 `item` 时 `item` 为 `null` |
| `debates` | GET | `status`（`active` / `cooling` / `all`，缺省 `all`） | `{ available, updated, windowDays, overview, total, debates, warnings }`；没有 debates.json 时 `available` 为 `false` |
| `companies` | GET | `id`（可选，小写字母、数字和连字符，如 `anthropic`） | `{ available, updated, total, ids, companies, warnings }`；给了 `id` 时 `companies` 只含那一家；没有 companies.json 时 `available` 为 `false`、`companies` 为空数组 |
| `search` | GET | `query`（必填，≤100 字，空格分隔的词须全部出现）、`topic`、`since`、`until`、`limit`（1–50，缺省 20） | `{ query, total, hits: [{ date, id, headline, guest, show, topics, matched, snippet, score }] }`，按得分、日期排序 |
| 其他任何名字 | — | — | `{ ok: false, error: { code: 'unknown-route' } }` |

所有路由只读。`date`、`item` 等参数只在已读入的数据里比对，不拼进文件路径；格式不对时返回 `bad-param`。
`briefs`、`brief`、`search` 在最近 90 期里查找。DSH 和 Orca 的界面目前只用 `board`，其余路由供 MCP server 使用，以后界面也可以直接调；DSH 另把 `companies` 注册成 HTTP 路由。

新增路由时，在 `board-host.js` 的 `api()` 里加一个 `case`，并在这张表里补一行。

### board 的 value

| 字段 | 类型 | 内容 |
|---|---|---|
| `project` | `{ key, workspaceId, title, path }` | `env.project`，或按 `dataDir` 上一级生成的 `path:` 项目 |
| `dataDir` | string | 实际读取的数据目录 |
| `generatedAt` | string | 读取时间，ISO 8601 |
| `topics` | object | `topics.json` 原样；缺文件或坏文件时是 `{}` |
| `debates` | object \| null | `debates.json` 原样（须含 `debates` 数组）；缺文件、坏文件或没有 `debates` 数组时是 `null` |
| `companies` | object \| null | `companies.json`（须含 `companies` 数组）：只留有 `id` 的公司，`own`、`others`、`tensions` 不是数组时补成空数组，按 Anthropic、OpenAI、Google DeepMind、英伟达排序，其余字段原样；缺文件、坏文件或没有 `companies` 数组时是 `null` |
| `paths` | `{ dataDir, briefingDir, siteDir, siteDates }` | 本机绝对路径；`siteDates` 是 `site/` 下已渲染的 `YYYY-MM-DD.html` 的日期，新的在前 |
| `days` | object[] | 结构完整的 `*.brief.json` 原样，新的在前，最多读 90 份（`MAX_DAYS`） |
| `warnings` | string[] | 跳过的坏文件，每条以文件名开头：坏简报、缺 `date` 或 `items` 的简报、坏 `debates.json`、坏 `companies.json` |
| `fileCount` | number | 目录里 `*.brief.json` 的总数，含超过 90 份的和坏文件 |

`days` 里每份简报的结构见 [brief-schema.md](brief-schema.md)，`debates.json` 与 `companies.json` 的结构见 README 的「议题交锋」「公司追踪」两节。

### 错误码

核心返回的：

| code | 何时 | DSH 的 HTTP 状态 |
|---|---|---|
| `board-no-datadir` | `env.dataDir` 缺失或不是绝对路径 | 400 |
| `board-missing` | 数据目录读不到；消息含目录绝对路径和 `env.setupHint` | 404 |
| `board-empty` | 数据目录里没有 `*.brief.json` | 404 |
| `unknown-route` | `name` 不认识 | 404 |
| `bad-param` | 参数格式不对：日期不是 YYYY-MM-DD、`status` 不在三个值里、公司 id 格式不对、搜索词为空或过长、主题不存在 | 400 |
| `brief-not-found` | 没有这一期；消息列出最近几期 | 404 |
| `item-not-found` | 这一期没有这个条目；消息列出这一期的条目 | 404 |
| `company-not-found` | companies.json 里没有这家公司；消息列出现有公司的 id | 404 |

各宿主适配层自己返回的（不经过核心）：

| 宿主 | code | 何时 |
|---|---|---|
| DSH | `board-no-data`（404） | 工作区模式下没有一个工作区有简报 |
| DSH | `board-no-project`（409）、`bad-project`（400）、`workspace-gone`（409） | 显式 `projectKey` / `sessionId` 解析失败 |
| DSH | 其他（500） | 装载核心或读文件时抛出异常 |
| Orca | `settings-missing` | 两个目录设置有一项为空或不是绝对路径 |
| Orca | `client-missing` | 共享代码目录里读不到 `client.js` |
| Orca | `host-error` | 装载或执行 `board-host.js` 抛出异常 |
| Orca | `worker-error` | 面板到 worker 的请求本身失败（由 `adapter.js` 生成） |

### 其他导出

`board-host.js` 还导出这些函数，供宿主和测试使用，都是异步的（`normalizePath`、`makeProject` 除外）：

| 导出 | 用途 |
|---|---|
| `readBoard(env, { days })` | 等同 `api('board', { env, params: { days } })` |
| `listBriefs`、`getBrief`、`listDebates`、`listCompanies`、`search` | 五条路由各自的实现，参数同路由表 |
| `headlineOf(item)` | 一条的题头：`headline`，旧稿退回 `thesis`，再退回标题 |
| `DATE_RE` | 日期格式 `YYYY-MM-DD` |
| `hasBriefs(dataDir)` | 目录里有没有 `*.brief.json`；DSH 扫工作区时用它 |
| `readDebates(file)` | 读一个 `debates.json`，返回 `{ debates, warning }` |
| `readCompanies(file)` | 读一个 `companies.json`，返回 `{ companies, warning }`，整理规则同 board 的 `companies` 字段 |
| `COMPANY_ORDER` | 公司追踪的固定顺序：`anthropic`、`openai`、`google-deepmind`、`nvidia` |
| `readPaths(briefingDir, dataDir)` | 返回 `paths` 字段 |
| `makeProject(dir)`、`normalizePath(p)` | 生成 `path:` 项目引用、去掉尾斜杠 |
| `MAX_DAYS` | 一次最多读入的期数（90） |

## 四、范例：Orca 适配层逐段对照

| 约定 | Orca 的实现 |
|---|---|
| 读两个目录设置 | `worker.ts` 的 `resolveDirs()`：`orca.settings.get('dataDir' / 'codeDir')`，去尾斜杠，校验绝对路径，否则 `settings-missing` |
| 交出 `client.js` 原文 | `worker.ts` 处理 `clientSource` 请求，读 `<codeDir>/client.js` |
| 装载核心 | `worker.ts` 的 `loadHost()`：每次请求 `readFileSync` + `new Function` |
| 拼 env | `worker.ts` 处理 `api` 请求：`dataDir`、`briefingDir`、`topicsPath`、`favoritesPath`、`now` |
| React | `panel/index.html` 先加载 `vendor/react.bundle.js` |
| 模块加载器、locale、effect、slots | `panel/adapter.js` 的 `window.__ModuleLoader__`、`shimCtx`、`boot()` |
| fetch 转发 | `panel/adapter.js` 替换 `window.fetch`，转成 `orca.plugin.request('api', { name, method, params })` |
| 主题 token | `panel/index.html` 把九个 `--dsw-alias-*` 映射到 `--orca-*` |
| 出错提示 | `panel/adapter.js` 的 `fail()`：一段提示文字替换整个面板 |

## 五、接新平台的检查清单

1. 平台能跑 Node 吗？能，就按「二、1」装载 `board-host.js`；不能，就走 MCP server（`bin/beyond-token.mjs serve`），见 [platforms-plan.md](platforms-plan.md)。
   MCP Apps 的网页适配层是 `mcp/app-adapter.js`，静态快照也用它，可以当作第二个界面侧范例。
2. 平台能显示网页吗？能，就按「一」准备运行环境，挂载 `'main'` 组件；不能，就只用数据侧，把信封转成文字。
3. 两个目录怎么设置、没设置时提示什么。
4. 补测试：新宿主读同一个数据目录，信封与 `api('board')` 的结果一致（`generatedAt` 除外）。`test/board.test.mjs` 里「shared core」开头的几条是写法范例。
