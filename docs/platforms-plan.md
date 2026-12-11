# 多平台接入方案：Claude Code、Codex

调研日期 2026-12-10。本机版本：Claude Code 2.1.322，Codex CLI 0.167.0，Node 22.23。宿主要提供什么，见 [host-contract.md](host-contract.md)。
两期已于同日一起实现，结果见下面「实施结果」；后面的「结论」到「风险」是实现前的调研稿，只改了一处被本机证据推翻的判断（Codex 的界面支持）。

## 实施结果（2026-12-10）

### 做了什么

| 部分 | 文件 |
|---|---|
| 核心新路由 `briefs`、`brief`、`debates`、`search`，`board` 加 `days` | `board-host.js` |
| stdio MCP server，七个工具，零依赖 | `mcp/server.mjs`、`mcp/tools.mjs`、`mcp/format.mjs`、`mcp/load.mjs`、`mcp/config.mjs` |
| 命令行 `serve` / `snapshot` / `config` | `bin/beyond-token.mjs` |
| MCP Apps 界面与静态快照共用的页面 | `mcp/ui.mjs`、`mcp/app-adapter.js`、`vendor/react.bundle.js` |
| Claude Code 插件 | `.claude-plugin/plugin.json`、`.claude-plugin/marketplace.json`、`.mcp.json`、`commands/token-board.md` |
| Codex 插件 | `.codex-plugin/plugin.json`、`.codex-mcp.json`、`.agents/plugins/marketplace.json` |
| 两边共用的技能 | `skills/beyond-token/SKILL.md` |
| 模拟的 MCP Apps 宿主（开发用，不进发布包） | `dev/mcp-app-host.mjs` |
| 测试 | `test/mcp.test.mjs`（22 条；加上原有的共 52 条） |

与方案不同的几处：

- 数据目录除了环境变量，还可以用 `--data` 参数和设置文件（`bin/beyond-token.mjs config --data`）。Codex 插件没有安装时填写设置的地方，设置文件就是给它用的；Claude Code 插件里没填的 `${user_config.dataDir}` 也会落到设置文件。
- `board_data` 和 `ui://` 资源只对在 `initialize` 里声明了 `io.modelcontextprotocol/ui` 的客户端列出，Claude Code、Codex CLI 看不到它们，不会误调。环境变量 `BEYOND_TOKEN_UI=on` / `off` 可以强制打开或关闭。
- `open_board` 同时带标准的 `_meta.ui.resourceUri`、旧写法 `ui/resourceUri` 和 OpenAI 的 `openai/outputTemplate`，与 Codex 官方插件的写法一致。
- 快照界面默认中文（`--lang en` 改英文）；MCP Apps 跟随宿主给的 `locale`。

### 验证

| 项目 | 结果 |
|---|---|
| 七个工具 | 起真实 server 子进程走完整握手，每个工具用本机 24 期真实数据各调一次，输出正常；`date: "../../../etc/passwd"` 返回 `bad-param` |
| Claude Code，`--plugin-dir` | 插件加载，6 个模型工具、命令 `/beyond-token:token-board` 和技能都出现；`/beyond-token:token-board 灵巧手` 由模型调 `search` 并按结果作答 |
| Claude Code，市场安装 | 本地市场 `claude plugin marketplace add` → `install` → `configure --values-stdin` 填 `dataDir`，模型调 `list_briefs` 拿到 24 期；测完卸载，设置还原 |
| Claude Code，`claude mcp add` | 状态 Connected；测完移除 |
| Codex | 本机没有登录（API 返回 401），模型回合跑不了。`codex mcp add` 与插件市场安装两条路都验证到：Codex 启动了 server、完成握手，模型提示里出现 `mcp__beyond_token` 工具命名空间（带本 server 的说明）和技能 `beyond-token:beyond-token`；测完都已移除，`config.toml` 与测试前一致 |
| 静态快照 | 用真实数据生成 1.3 MB 的单个 HTML，无头 Firefox 截图检查首页、议题交锋和暗色简报页 |
| MCP Apps 界面 | 本机没有能渲染的客户端，用 `dev/mcp-app-host.mjs` 在浏览器里验证：`ui/initialize` → `initialized` → `tool-result` → 界面 `tools/call board_data` → 渲染；宿主主题变量生效，暗色与全屏切换正常 |
| 原有宿主 | `npm test` 52 条通过；`orca plugin validate`、`orca plugin check` 通过；真实的 Orca `worker.ts` 装载新核心正常 |

### 主人在 Mac 的 Claude 桌面端上怎么实测

1. 终端里确认 node 路径：`which node`（例如 `/opt/homebrew/bin/node`）。
2. 先在终端试一次 server 能读到数据：
   `node <仓库>/bin/beyond-token.mjs snapshot --data <数据> --out ~/beyond-token.html && open ~/beyond-token.html`。
3. 编辑 `~/Library/Application Support/Claude/claude_desktop_config.json`，在 `mcpServers` 里加 README 里的那一段，`command` 写第 1 步的绝对路径。
4. 完全退出 Claude 桌面端（⌘Q）再打开；设置 → 开发者里应能看到 beyond-token 状态为运行中。
5. 新对话里说「打开 Token之上看板」。预期：模型调 `open_board`，回复下方出现看板（约 760 像素高，右下角有「全屏」按钮）。再说「最新一期讲了什么」，模型应调 `get_brief`。
6. 看板没出现时，按顺序查：
   - 回复里只有文字「已在对话里打开……」：说明桌面端没在 `initialize` 里声明 MCP Apps 能力，server 就没列出 `board_data`。在配置的 `env` 里加 `"BEYOND_TOKEN_UI": "on"` 重启再试；
   - 出现框但显示「没有连上 MCP 宿主」：桌面端没应答 `ui/initialize`，把 `~/Library/Logs/Claude/mcp-server-beyond-token.log` 发给我；
   - 框里提示设置数据目录：检查 `env` 里的 `BEYOND_TOKEN_DATA_DIR`。
7. 在浏览器里对照正常效果：`BEYOND_TOKEN_DATA_DIR=<数据> node <仓库>/dev/mcp-app-host.mjs`，打开 http://127.0.0.1:8765/ 。

## 结论

初步设想可行，但要做三处修正，另加一项补充：

1. **一个 MCP server，两边都能装。** 用 `board-host.js` 做一个 stdio MCP server，Claude Code（`claude mcp add` 或插件包里的 `.mcp.json`）和 Codex（`config.toml` 的 `[mcp_servers.*]` 或插件包里的 `mcp.json`）都能装，Claude 桌面端的聊天也能装。这一部分没有障碍。
2. **Claude Code 和 Codex CLI 现在都显示不了看板界面。** Claude 官方文档明说 Claude Code 只把 MCP Apps 的工具当文字调用，不渲染界面；能渲染的是 Claude 桌面端和网页端的聊天。Codex 的文档没有提到渲染 MCP Apps，本机 0.167.0 有一个 `enable_mcp_apps` 功能开关，状态是「under development」，默认关闭。所以在这两个平台的终端里，看板的主要形态是文字和表格；`client.js` 作为 `ui://` 资源渲染，先落在 Claude 桌面端的聊天里。
   （实现时补充：本机 Codex 缓存的官方插件 `data-analytics` 用本地 stdio server 提供 `ui://widget/…`（`text/html;profile=mcp-app`），说明写明在 ChatGPT 桌面端里测试。可见装在 ChatGPT 桌面端里的 Codex 很可能已经能显示这类界面，本 server 也按同样写法提供了，只是本机无法实测。）
3. **完整看板数据不能进模型上下文。** 本机 48 份简报约 1.2 MB，Claude Code 收到的工具结果是 `structuredContent` 的整段字符串（官方快速上手文档的观察）。所以给模型看的工具只返回精简的 Markdown；界面要的完整信封放在一个只给界面调用的工具里（MCP Apps 的 `visibility: ["app"]`），模型看不到它。
4. **补充：静态快照。** 加一个命令，把 React、`client.js`、适配层和当前数据打成一个独立 HTML 文件，在浏览器里打开就是完整看板。它不依赖任何平台的界面能力，是纯终端里最好的退化办法，Claude Code、Codex、没装插件的机器都能用。

推荐分两期做：第一期做文字版 MCP server、Claude Code 插件、Codex 配置和静态快照，约 3 个工作日；第二期做 MCP Apps 界面，先在 Claude 桌面端验证，约 2 个工作日。

## 一、各平台能接入的形态

### Claude Code

| 形态 | 能否用 | 说明与依据 |
|---|---|---|
| MCP server（stdio） | 能 | `claude mcp add <名字> -e KEY=值 -- <命令>`，作用域 local / user / project（本机 `claude mcp add --help`） |
| 插件包 | 能 | `.claude-plugin/plugin.json`（只有 `name` 必填）；`.mcp.json` 放在插件根目录，命令里用 `${CLAUDE_PLUGIN_ROOT}` 指自身位置；`skills/<名字>/SKILL.md`；`hooks/hooks.json`；`userConfig` 可声明 `directory` 类型的设置，以 `${user_config.KEY}` 或环境变量 `CLAUDE_PLUGIN_OPTION_<KEY>` 传给 MCP server [1] |
| 技能与斜杠命令 | 能 | 技能放 `skills/`，`commands/` 仍可用但文档建议新插件用技能 [1] |
| hook | 能，但不需要 | 看板只读、按需查询，没有要拦截的事件 |
| MCP Apps 界面 | 不能 | 「Claude Code calls the tool as text and doesn't render the UI」[2] |
| 对话旁的面板（本机版本的 mod） | 能，但不能跑 `client.js` | 2.1.322 的 mod 可以在终端和桌面端打开一个 Pane，但只能用宿主给的原生元素（`Box`、`Text`、`Markdown`、`Svg` 等），没有 DOM，也没有 iframe（本机类型定义 `Elements`）。要用就得把看板重写成原生元素，不划算；最多做一个「今日要点」小面板 |
| 侧栏渲染 HTML 文件 | 可能能 | 本机工具定义里有 `SendUserFile`，`display: "render"` 会在桌面端或远程界面的侧栏里直接显示 HTML。配合静态快照，可以在 Claude Code 桌面端看到完整看板。只在工具定义里看到，没有实测，纯终端没有这个侧栏 |

纯终端的退化：工具返回 Markdown 表格和段落，终端里可读；要看完整看板，用静态快照在浏览器里打开。

### Claude 桌面端与网页端（聊天，不是 Claude Code）

- 支持 MCP Apps，官方客户端列表写明 Claude 与 Claude Desktop [3]。
- 本地 stdio server 写进 `claude_desktop_config.json` 就能连。官方的 MCP Apps 示例 server 就是在本地运行、经这个配置文件接入桌面端的 [4]；自己写的本地 server 能否同样显示界面，文档没有单独说明，第二期要实测。
- 网页端和「按 URL 添加连接器」是从 Anthropic 的服务器去连，`localhost` 连不到 [2]；本地看板只能走桌面端的配置文件。
- 有一份 2026 年 5 月的问题报告：Windows 桌面端协商了能力、取到了界面资源，但没有渲染 [5]。是单个用户的报告，需要实测。

### Codex（CLI、IDE 扩展、Codex 桌面应用）

| 形态 | 能否用 | 说明与依据 |
|---|---|---|
| MCP server | 能 | `~/.codex/config.toml` 或项目内 `.codex/config.toml`（只对受信任项目生效）的 `[mcp_servers.<名字>]`：`command`（必填）、`args`、`env`、`env_vars`、`cwd`、`startup_timeout_sec`（默认 10）、`tool_timeout_sec`（默认 60）、`enabled_tools`、`disabled_tools`、`default_tools_approval_mode`。桌面应用、CLI 和 IDE 扩展共用这份配置 [6]。也可以 `codex mcp add <名字> --env K=V -- <命令>`（本机 `codex mcp add --help`） |
| 插件包 | 能 | 插件根目录放 `plugin.json`（旧的 `.codex-plugin/plugin.json` 仍兼容）；可带 `skills/`、`mcp.json`（注意没有点）、hooks。插件市场文件放 `~/.agents/plugins/marketplace.json` 或仓库内 `.agents/plugins/marketplace.json`，Git 仓库可用 `codex plugin marketplace add owner/repo` 添加，再 `codex plugin add <插件>@<市场>` [7]（本机 `codex plugin --help` 一致） |
| 技能 | 能 | `SKILL.md`，frontmatter 必填 `name`、`description`；位置是仓库内 `.agents/skills`、用户的 `~/.agents/skills` [8]。本机另有 `~/.codex/skills` 目录，文档没有列出，以文档为准 |
| AGENTS.md | 能 | 从 `~/.codex` 和项目根目录往下逐级拼接，默认上限 32 KiB [9]。看板用不着，最多加一句「问访谈简报时用 beyond-token 工具」 |
| MCP Apps 界面 | CLI 不能；桌面应用可能能 | 文档没有提到 Codex 渲染 `ui://` 资源 [6][7]；本机 `codex features list` 里 `enable_mcp_apps` 状态为「under development」、默认 `false`。ChatGPT 本身已完全兼容 MCP Apps（2026-02-22）[10]。本机缓存的官方 Codex 插件 `data-analytics` 用本地 stdio server 提供 MCP Apps 界面，并写明在 ChatGPT 桌面端测试，桌面应用很可能支持，未实测 |

### 小结

| 平台 | 数据 | 界面 | 安装方式 |
|---|---|---|---|
| DSH | `index.js` → `board-host.js` | `client.js`（已有） | 已有 |
| Orca | worker → `board-host.js` | `client.js`（已有） | 已有 |
| Claude Code | MCP server | 文字；静态快照；桌面端侧栏待实测 | 插件包或 `claude mcp add` |
| Claude 桌面端聊天 | MCP server | MCP Apps 渲染 `client.js` | `claude_desktop_config.json` |
| Codex | MCP server | 文字；静态快照；MCP Apps 等开关转正 | `config.toml` 或插件包 |

## 二、推荐方案

### 结构

```text
              ┌──────────── board-host.js（唯一数据核心，新增几条只读路由）
              │
 mcp/server.mjs（stdio MCP server，零依赖）
   ├─ 给模型的工具：list_briefs / get_brief / get_debates / get_debate_summary / get_companies / search / open_board
   ├─ 只给界面的工具：board_data（visibility: ["app"]）
   └─ ui://beyond-token/board：运行时拼出的单个 HTML
         = React 包 + mcp/app-adapter.js + client.js
              │
   ┌──────────┼───────────────┬───────────────────┐
 Claude Code 插件   Codex 配置或插件   Claude 桌面端配置   静态快照（bin/beyond-token.mjs snapshot）
```

### 工具设计

给模型看的工具都标 `readOnlyHint: true`，只返回文字（`content` 里的 Markdown），不返回 `structuredContent`，避免 Claude Code 把整段 JSON 塞进上下文。

| 工具 | 参数 | 返回 | 规模 |
|---|---|---|---|
| `list_briefs` | `limit`（默认 14） | 表格：日期、条目数、首选题头 | 约 1k 字 |
| `get_brief` | `date`（缺省最新一期）、`item_id`（可选） | 不给 `item_id`：这一期每条的题头、受访者、主题、一句摘要；给了：这一条的论述逻辑、主要观点、关键展望、风险 | 一期约 2k 字，一条约 3k 字 |
| `get_debates` | `status`（`active` / `cooling` / `all`，默认 `active`） | 表格：议题、问题、各方数、状态、总结状态 | 约 1k 字 |
| `get_debate_summary` | `id` | 分歧实质、哪方证据更硬、下一步追什么、检验节点，以及新鲜 / 过期 / 缺失；过期或缺失时附上「复制提示词」的同一段文字 | 约 1.5k 字 |
| `get_companies` | `id`（可选）、`limit`（每栏，默认 15） | 不给 `id`：四家公司的概况表（自己说、别人说、对不上的条数，最近一条，总结状态）；给 `id`：AI 总结、两栏说法、对不上的地方 | 约 1–3k 字 |
| `search` | `query`、`topic`、`since`（可选）、`limit`（默认 20） | 命中的条目：日期、条目 id、题头、命中片段 | 约 2k 字 |
| `open_board` | 无 | 一句话（「已打开看板，共 N 期」）；`_meta.ui.resourceUri` 指向 `ui://beyond-token/board`。不支持界面的客户端只看到这句话和快照命令 | 很短 |
| `board_data` | 无 | 完整看板信封，放 `structuredContent`；`visibility: ["app"]`，按规范客户端不会把它列给模型 [11] | 约 1.2 MB |

参数里的 `date` 必须匹配 `YYYY-MM-DD`，`item_id`、`id` 只在已读入的数据里查找，任何参数都不拼进文件路径，避免越出数据目录。

### 逻辑放在哪

- **读数据和筛选放进 `board-host.js`**。新增 `briefs`、`brief`、`debates`、`search` 几条只读路由，返回结构化数据，DSH 和 Orca 的界面以后也能用，宿主约定的路由表照常补齐。
- **排成 Markdown 放在 MCP server**：文字格式只有 MCP 用得上。
- **议题总结的签名和新鲜度判断不另写一份**：这套规则现在在 `client.js` 里（`debateSignature`、`debateSummary`、`debatePrompt`）。MCP server 按测试里已有的办法装载 `client.js`，用假的 React 取出这几个纯函数，规则只有一份。

### 设置

- 数据目录：环境变量 `BEYOND_TOKEN_DATA_DIR`，必填、绝对路径，没有默认值。没设置时每个工具都返回同一句提示（写明怎么设置），并标 `isError`。
- 代码目录：就是 server 自己所在的仓库，不用另设。
- Claude Code 插件用 `userConfig` 声明一个 `directory` 类型的 `dataDir`，安装时提示填写，经 `CLAUDE_PLUGIN_OPTION_DATADIR` 传给 server。

### 要新增的文件

| 文件 | 内容 | 行数估计 |
|---|---|---|
| `mcp/server.mjs` | stdio JSON-RPC：`initialize`、`ping`、`tools/list`、`tools/call`、`resources/list`、`resources/read`；装载 `board-host.js` 与 `client.js` 的纯函数 | 250 |
| `mcp/tools.mjs` | 七个工具的定义和 Markdown 排版 | 300 |
| `mcp/app-adapter.js` | 界面侧适配层：与 Orca 的 `adapter.js` 同一套 shim，fetch 改为经 postMessage 调 `board_data`；把宿主传来的主题和语言映射到九个 `--dsw-alias-*` token | 200 |
| `bin/beyond-token.mjs` | 命令行：`serve`（启动 MCP server）与 `snapshot --out <文件>`（静态快照） | 120 |
| `vendor/react.bundle.js` | 从 `orca-plugin/panel/vendor/` 复制一份到仓库根，供 MCP Apps 和快照使用（不改 Orca 插件本体） | 复制 |
| `.claude-plugin/plugin.json`、`.claude-plugin/marketplace.json`、`.mcp.json` | Claude Code 插件与市场 | 40 |
| `plugin.json`、`mcp.json`、`.agents/plugins/marketplace.json` | Codex 插件与市场 | 40 |
| `skills/beyond-token/SKILL.md` | 两边共用的技能：什么时候用哪个工具、终端里怎么打开快照 | 60 |
| `test/mcp.test.mjs` | 起一个 server 子进程走完整握手；每个工具的输出；与 `api('board')` 的数据一致；参数越界被拒 | 250 |
| `board-host.js` 新路由与测试 | `briefs`、`brief`、`debates`、`search` | 150 |
| README 各平台安装小节、`host-contract.md` 路由表 | 文档 | — |

`package.json` 的 `files` 要补上 `mcp/`、`bin/`、`vendor/`、`skills/` 和两套插件清单。仓库保持零运行时依赖：MCP 只用到 stdio 上按行分隔的 JSON-RPC，加上 MCP Apps 的少数几条 postMessage 消息，手写比引入官方 SDK 更轻，也和现有代码一致。

### 安装步骤草案

**Claude Code，插件方式**（推荐）

```text
/plugin marketplace add qinzhangqin/Beyond-Token
/plugin install beyond-token@beyond-token
```

安装时按提示填写「简报数据目录」。试用本地目录时用 `claude --plugin-dir <仓库绝对路径>`。

**Claude Code，只装 MCP server**

```sh
claude mcp add beyond-token -s user \
  -e BEYOND_TOKEN_DATA_DIR=/绝对路径/briefing/data \
  -- node /绝对路径/5_Token之上/bin/beyond-token.mjs serve
```

**Codex**（推荐直接写配置。Codex 插件文档没有写安装时填写设置的办法，用插件方式时数据目录仍要另外配置）

```toml
# ~/.codex/config.toml
[mcp_servers.beyond-token]
command = "node"
args = ["/绝对路径/5_Token之上/bin/beyond-token.mjs", "serve"]
default_tools_approval_mode = "auto"

[mcp_servers.beyond-token.env]
BEYOND_TOKEN_DATA_DIR = "/绝对路径/briefing/data"
```

或者 `codex mcp add beyond-token --env BEYOND_TOKEN_DATA_DIR=/绝对路径/briefing/data -- node /绝对路径/5_Token之上/bin/beyond-token.mjs serve`。

**Claude 桌面端**（看界面）

```json
{
  "mcpServers": {
    "beyond-token": {
      "command": "/绝对路径/node",
      "args": ["/绝对路径/5_Token之上/bin/beyond-token.mjs", "serve"],
      "env": { "BEYOND_TOKEN_DATA_DIR": "/绝对路径/briefing/data" }
    }
  }
}
```

Mac 上图形界面程序通常拿不到 shell 里的 `PATH`，`command` 写 `node` 的绝对路径。

**静态快照**（任何终端）

```sh
node bin/beyond-token.mjs snapshot --data /绝对路径/briefing/data --out ~/beyond-token.html
open ~/beyond-token.html        # Linux 用 xdg-open
```

### 工作量

| 期 | 内容 | 工作日 |
|---|---|---|
| 第一期 | `board-host.js` 新路由与测试；文字版 MCP server 与工具；Claude Code 插件、技能；Codex 配置与插件；静态快照；README | 约 3 |
| 第二期 | MCP Apps：`ui://` 资源、`app-adapter.js`、`board_data`、主题映射；在 Claude 桌面端（Mac）实测 | 约 2 |
| 以后 | Codex 的 `enable_mcp_apps` 转正后接界面；视需要做 Claude Code 的「今日要点」小面板 | 视情况 |

## 三、风险

| 风险 | 影响 | 应对 |
|---|---|---|
| Claude Code 和 Codex 都不渲染 MCP Apps | 在这两个平台里看不到图形看板 | 文字工具为主；静态快照；Claude 桌面端看界面；Codex 开关转正后再接 |
| 工具结果占用上下文 | Claude Code 会把 `structuredContent` 整段交给模型 | 给模型的工具只返回 Markdown、带 `limit`；完整信封只放在仅界面可调的 `board_data` |
| 某些客户端不认 `visibility` | `board_data` 可能被列给模型，模型误调会吞掉 1.2 MB | 工具描述写明「只给界面用」；`board_data` 加 `days` 上限参数，默认最近 30 期 |
| MCP Apps 规范仍在变 | 扩展仓库的规范文件标注「Draft」，消息名可能调整 | 只用最少的几条消息，适配层集中在一个文件里，改动面小 |
| 界面资源较大 | React 包约 220 KB、`client.js` 约 250 KB，单个 HTML 约 0.5 MB；各客户端对资源和工具结果的上限没有公开说明 | 第二期先在 Claude 桌面端实测；超限时把数据改成分页加载 |
| Claude 桌面端渲染问题 | 有 Windows 上不渲染的报告 [5] | 先在 Mac 上验证；文字版不受影响 |
| 数据离开本机 | 工具结果会作为对话内容发给模型服务商 | 只返回简报成稿里已有的公开信息摘要，不返回逐字稿，不返回本机以外的路径；README 写明 |
| 路径与 `node` 位置因机器而异 | Mac 与虚拟机路径不同，图形程序找不到 `node` | 不带默认路径，没设置就提示；文档写明用 `node` 的绝对路径 |
| 从 `client.js` 借纯函数 | MCP server 依赖界面文件里的函数名 | 测试固定这几个函数的导出；`client.js` 改名时测试先失败 |

## 出处

访问日期均为 2026-12-10。

1. Claude Code 插件参考：<https://code.claude.com/docs/en/plugins-reference>
2. Claude MCP Apps 快速上手：<https://claude.com/docs/connectors/building/mcp-apps/quickstart>
3. MCP Apps 概览（支持的客户端）：<https://modelcontextprotocol.io/extensions/apps/overview>
4. Claude MCP Apps 入门（本地运行示例 server）：<https://claude.com/docs/connectors/building/mcp-apps/getting-started>
5. 问题报告「MCP Apps UI Resource Not Rendering in Claude Desktop / claude.ai」：<https://github.com/modelcontextprotocol/ext-apps/issues/671>
6. Codex MCP 配置：<https://learn.chatgpt.com/docs/extend/mcp?surface=cli>（原 <https://developers.openai.com/codex/mcp> 已跳转）
7. Codex 插件构建：<https://developers.openai.com/codex/plugins/build>
8. Codex 技能：<https://learn.chatgpt.com/docs/build-skills>
9. Codex AGENTS.md：<https://learn.chatgpt.com/docs/agent-configuration/agents-md>
10. OpenAI Apps SDK 更新日志（2026-02-22「MCP Apps compatibility」）：<https://developers.openai.com/apps-sdk/changelog>
11. MCP Apps 规范草案（`_meta.ui.visibility`、`hostContext`）：<https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx>；SEP-1865：<https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp>

本机核对：`claude --help`、`claude mcp add --help`、`claude plugin --help`；`codex mcp add --help`、`codex plugin --help`、`codex features list`；Claude Code 2.1.322 自带的插件类型定义（mod 的 `Elements` 表）。
