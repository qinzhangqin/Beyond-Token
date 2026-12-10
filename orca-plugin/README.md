# Token之上（Orca 插件 · 自动更新）

把 DSH 插件「5_Token之上」的**看板**剥离「灵感」后，移植成的 Orca 原生插件。
右侧栏「Token之上」面板，只读每日访谈简报看板；不触发模型请求、不启动 Agent。

**自动更新**：插件本体是稳定加载器，运行时动态加载共享文件夹 `5_Token之上/` 里的
`client.js`（看板 UI）与 `board-host.js`（数据 / API 核心）。改这两个共享文件，插件**无需重装**即自动生效。
新功能（如收藏、定时清理）只需加在共享代码里。

- 插件 key：`local.token-board`
- 面板：`token-board`（`ui: html`，入口 `panel/index.html`）
- 执行：`trusted-worker`（独立 Node 进程读文件）；能力仅 `settings:own`。

## 结构

稳定加载器（一般不动）：

- `src/worker.ts` —— 通用加载器。每次请求用 `node:fs` 重新读取共享 `board-host.js` 并以 CommonJS 执行，
  把 `fetch('/api/beyond-token/<name>')` 转发给它的 `api(name, ctx)`；另应面板请求返回共享 `client.js` 原文。
- `src/protocol.ts` —— 面板↔worker 契约，声明 `clientSource` 与 `api` 请求。
- `panel/adapter.js` —— 适配层：向 worker 取共享 `client.js` 原文并执行；提供 `window.__ModuleLoader__`、
  cordis 客户端上下文 shim（`locale`/`effect`/`slots`）；把看板所有 `fetch('/api/beyond-token/<name>')`
  通用转发到 `orca.plugin.request('api', {name,method,params})`。
- `panel/vendor/react.bundle.js` —— React 19 + react-dom/client 打包成的 IIFE（esbuild，暴露 `window.React`/`window.ReactDOM`）。
- `panel/index.html` —— 把看板的 `--dsw-alias-*` 设计 token 映射到 Orca 的 `--orca-*` 主题变量，随宿主明暗主题。

共享代码（动态加载，改这里即自动更新；位于 `5_Token之上/`，不在本插件目录内）：

- `client.js` —— 看板 UI（React，`window.__ModuleLoader__.load` 工厂，仅 `require('react')`）。
- `board-host.js` —— 数据 / API 核心（CommonJS，`module.exports = { readBoard, api, … }`）。
  `api(name, ctx)` 的 `ctx.env = { dataDir, topicsPath, briefingDir, favoritesPath, now }`。
  当前实现 `'board'` 路由（行为同 DSH `index.js` 的 `GET /api/beyond-token/board`）；收藏 / 清理路由在此扩展。

## 安装与设置

在 Orca 终端运行（换成本机 `orca-plugin` 目录的绝对路径）：

```sh
orca plugin install <orca-plugin 的绝对路径>
```

然后打开「设置 → Token之上」，填写两项。两项都必填，插件不带默认路径：

- 「简报数据目录」`dataDir` —— `briefing/data` 的绝对路径（存放 `*.brief.json`）。
  `topics.json` 与 `debates.json` 取该目录上一级（`briefing/`）。
- 「共享代码目录」`codeDir` —— `5_Token之上` 的绝对路径（含 `client.js` 与 `board-host.js`）。

任何一项为空或不是绝对路径时，面板不加载看板，只显示一条提示，写明缺哪一项、去哪里填
（错误码 `settings-missing`）。想先看示例，可把「简报数据目录」指向本仓库的 `examples/briefing/data`。

## 与「灵感」的关系

本插件**只含看板**，不含灵感收件箱（`@local/inspiration-inbox`）的任何代码、路由或词条。

## 开发 / 验证

```sh
orca plugin validate .
orca plugin check .
orca plugin shot local.token-board --panel token-board --out shot.png   # 渲染面板 PNG
orca plugin open local.token-board --panel token-board                  # 在 Orca 里打开
```

改共享 `client.js` / `board-host.js` **无需重装**（动态加载）；只有改本插件本体
（`worker.ts` / `adapter.js` / `orca-plugin.json` / React vendor）才需 `orca plugin install .` 重装。
