# Beyond-Token（Token之上）

DeepSeek Harness（DSH）桌面端的**每日访谈简报看板**，只读插件。

它把 `briefing/data/*.brief.json` 成稿渲染成一块可浏览的看板：左侧栏一个「Token之上」入口，
中央 pane 四个视图——

- **首页**：刊头、最新一期的首选卡片、今日核心判断一览、按「焦点／态度／视角」三张内容信号卡片、议题索引，以及公司追踪的四格索引；
- **简报**：按日期分组的列表栏＋阅读栏，阅读栏依次呈现题头、摘要、论述逻辑、主要观点、关键展望、风险与条末行表；
  每一期在列表栏末尾有一块默认折叠的「检索方法与排除项」（采集窗口、生成时间、编者说明、检索方法、本轮排除、主线、人物与机构、标的、关键词、主题空窗）；
- **议题交锋**：每个议题一张卡片，按立场列出各方的说法和检验节点；卡片随宽度排成一列或两列；
- **公司追踪**：Anthropic、OpenAI、Google DeepMind、英伟达四家公司，每家一份 AI 总结、两栏时间线「它自己说」「别人怎么说它」，以及对不上或口风变了的地方。

标注的定义（观点类型、各区块的写法、视角六档、材料等级）写在对应标签和标题旁的「?」里：悬停或聚焦时显示，触屏点一下钉住，再点或按 Esc 关上。

看板**双读**：条级有 `headline` 与 `views` 走 schema 2 新规则，否则走旧稿（`thesis`/`chain`/`points`）路径。
每条带 `signals` 内容标注（焦点 `focus`、态度 `outlook`、视角 `voice`），看板只按字面值渲染，不参与判断。

## 要求

- DSH 桌面端 `>=0.2.1-rc.4`（见 `package.json` 的 `engines.dsh`）。
- 客户端平台：web。主机侧只依赖 `connection`、`workspaceRegistry`、`sessions`、`workingDirectory` 四个服务。
- 用 Orca 插件时：Orca `>=1.4.274`（见 `orca-plugin/orca-plugin.json` 的 `engines.orca`）。
- 用 MCP server 或静态快照时：Node `>=18`。

## 安装

### 从 GitHub 下载并安装

1. 在本仓库首页选择 **Code → Download ZIP**。解压到准备长期存放插件的位置，找到同时包含 `package.json` 和 `cordis.patch.yml` 的目录。
2. 首次想看示例时，按[用示例数据快速体验](#用示例数据快速体验)设置 `dataDir`，指向解压目录里的 `examples/briefing/data`。使用已有工作区简报时，保留默认配置 `config: {}`。
3. 在 DSH 桌面端的**主会话**中执行以下调用，把引号中的内容替换为第 1 步找到的目录的绝对路径。

   ```text
   plugin_manager install_bundle(target: "<插件目录的绝对路径>")
   ```

4. 重启 DSH，在左侧栏打开「Token之上」。如果选择了示例数据，进入「简报」后应能分别打开 **2026-11-29** 和 **2026-11-28** 两期内容。

### 手动链接安装

编辑 `~/.dsh/profiles/desktop/package.json`：

1. 在 `dependencies` 里加一行（用本包的绝对路径替换占位符）：

   ```json
   "beyond-token": "link:/path/to/beyond-token"
   ```

2. 把 `"beyond-token"` 加进 `dsh.profile.bundles` 数组。
3. 重启 DSH 桌面端。

### 安装 Orca 插件

`orca-plugin/` 是同一块看板的 Orca 版。插件本体只是加载器，运行时从本仓库目录读 `client.js`（看板界面）
和 `board-host.js`（读数据的核心），所以更新仓库代码后不用重装插件。

1. 在 Orca 终端运行下面的命令，把尖括号里的内容换成本机 `orca-plugin` 目录的绝对路径：

   ```sh
   orca plugin install <orca-plugin 绝对路径>
   ```

2. 打开「设置 → Token之上」，填写两项：
   - 「简报数据目录」：`briefing/data` 的绝对路径（存放 `*.brief.json`）。想先看示例，填本仓库 `examples/briefing/data` 的绝对路径；
   - 「共享代码目录」：本仓库根目录（含 `client.js` 与 `board-host.js`）的绝对路径。
3. 在 Orca 右侧栏打开「Token之上」面板。

插件不带默认路径。两项中有一项为空或不是绝对路径时，面板不加载看板，只显示一条提示，写明缺哪一项、去哪里填。

### 接入 AI 客户端（MCP）

仓库带一个 stdio MCP server（`bin/beyond-token.mjs serve`），读数据走与 DSH、Orca 相同的 `board-host.js`，
不依赖第三方包，只要 Node 18 以上。工具全部只读，参数只在已读入的数据里筛选，不拼进文件路径；
给模型的工具只返回 Markdown，并都带 `limit`。

| 工具 | 用途 |
|---|---|
| `list_briefs` | 最近几期：日期、条数、首选题头、今日主线（limit 默认 14） |
| `get_brief` | 一期的目录（date 缺省最新一期），或加 `item_id` 读一条全文 |
| `get_debates` | 议题交锋列表与本周总览（status：active / cooling / all） |
| `get_debate_summary` | 一个议题的各方说法与 AI 总结，过期时附「复制提示词」的同一段文字 |
| `get_companies` | 公司追踪：不给 `id` 列出四家公司的概况；给 `id`（如 `anthropic`）看一家的 AI 总结、两栏说法与对不上的地方 |
| `search` | 按词搜条目，可限主题和日期 |
| `open_board` | 打开看板界面；不显示界面的客户端返回最新一期目录和快照命令 |
| `board_data` | 只给看板界面调用（`visibility: ["app"]`），只对声明了 MCP Apps 能力的客户端列出，`days` 默认 30、最多 90 |

**先设置数据目录。** 没有默认路径，没设置时每个工具都返回一段怎么设置的说明。三种办法任选其一（优先级从高到低）：

1. 命令行参数 `--data /绝对路径/briefing/data`；
2. 环境变量 `BEYOND_TOKEN_DATA_DIR`（写进各客户端的 MCP 配置）；
3. 设置文件：`node bin/beyond-token.mjs config --data /绝对路径/briefing/data`，写到 `~/.config/beyond-token/config.json`。

下面的 `<仓库>` 换成本仓库的绝对路径，`<数据>` 换成 `briefing/data` 的绝对路径。

#### Claude Code：插件（推荐）

插件包含 MCP server、技能 `beyond-token` 和命令 `/token-board`。

在终端里一次装好并填上数据目录：

```sh
claude plugin marketplace add qinzhangqin/Beyond-Token
claude plugin install beyond-token@beyond-token --config dataDir=<数据>
```

也可以在 Claude Code 里输入 `/plugin marketplace add qinzhangqin/Beyond-Token` 和 `/plugin install beyond-token@beyond-token`，
再用 `/plugin configure beyond-token@beyond-token` 填「简报数据目录」。之后要改，运行
`echo '{"dataDir":"<数据>"}' | claude plugin configure beyond-token@beyond-token --values-stdin`，重启 Claude Code 生效。
试用本地仓库：`claude --plugin-dir <仓库>`。`/token-board` 不带参数读最新一期；带日期读那一期；
带「议题」看议题交锋；带「快照」生成静态网页；其他文字当搜索词。

#### Claude Code：只装 MCP server

```sh
claude mcp add beyond-token -s user -e BEYOND_TOKEN_DATA_DIR=<数据> -- node <仓库>/bin/beyond-token.mjs serve
```

#### Codex：CLI、IDE 扩展与桌面应用共用一份配置

```sh
codex mcp add beyond-token --env BEYOND_TOKEN_DATA_DIR=<数据> -- node <仓库>/bin/beyond-token.mjs serve
```

等价的 `~/.codex/config.toml`：

```toml
[mcp_servers.beyond-token]
command = "node"
args = ["<仓库>/bin/beyond-token.mjs", "serve"]

[mcp_servers.beyond-token.env]
BEYOND_TOKEN_DATA_DIR = "<数据>"
```

也可以装成 Codex 插件（含同一个技能）：`codex plugin marketplace add qinzhangqin/Beyond-Token`，再
`codex plugin add beyond-token@beyond-token`。插件没有安装时填写设置的界面，数据目录用 `config --data` 写进设置文件。

#### Claude 桌面端：在对话里看板

Claude 桌面端支持 MCP Apps，`open_board` 会在对话里显示完整看板。编辑
`~/Library/Application Support/Claude/claude_desktop_config.json`（Windows 在 `%APPDATA%\Claude\`）：

```json
{
  "mcpServers": {
    "beyond-token": {
      "command": "<node 的绝对路径>",
      "args": ["<仓库>/bin/beyond-token.mjs", "serve"],
      "env": { "BEYOND_TOKEN_DATA_DIR": "<数据>" }
    }
  }
}
```

图形界面程序通常拿不到 shell 的 `PATH`，`command` 写 `which node` 给出的绝对路径。保存后完全退出并重开 Claude 桌面端，
在对话里说「打开 Token之上看板」。

#### 静态快照：任何终端

```sh
node <仓库>/bin/beyond-token.mjs snapshot --data <数据> --out ~/beyond-token.html
open ~/beyond-token.html        # Linux 用 xdg-open
```

快照把 React、看板界面和数据打成一个 HTML 文件（最多 90 期，约 1.3 MB），不访问网络，跟随系统明暗；`--lang en` 生成英文界面。

#### 界面支持：哪里能看到看板

| 客户端 | 文字工具 | 看板界面 |
|---|---|---|
| Claude Code（终端） | 能 | 不显示；用静态快照 |
| Codex CLI | 能 | 不显示；用静态快照 |
| Claude 桌面端 | 能 | 按 MCP Apps 规范在对话里显示 |
| ChatGPT 桌面端里的 Codex | 能 | 官方插件有同类界面，未实测 |
| DSH、Orca | — | 原有插件 |

**验证情况（0.4.0 发布时）。** Claude Code 已实跑：插件按本地目录加载和从市场安装两种方式，都由模型实际调用了工具；`claude mcp add` 装上后状态为已连接。
Codex 只验证到连接握手：Codex 启动了 server，工具和技能出现在模型提示里，模型调用工具还没有实测。
Claude 桌面端的看板界面只在浏览器里的模拟宿主（`dev/mcp-app-host.mjs`）验证过，还没有在 Claude 桌面端上实测。

新平台要提供什么、`api(name, ctx)` 有哪些路由和返回形状，见 [docs/host-contract.md](docs/host-contract.md)；
各平台的调研与取舍见 [docs/platforms-plan.md](docs/platforms-plan.md)。

## 配置

插件配置写在 `cordis.patch.yml` 的 insert 行 `config` 里（默认 `{}`）。两个可选键：

| 键 | 含义 |
|---|---|
| `config.dataDir` | 绝对路径，直接指向含 `*.brief.json` 的目录（**直读模式**）。设了它就只读这个目录，不再扫工作区。 |
| `config.topicsFile` | 可选绝对路径，指向 `topics.json`（仅直读模式生效）。缺省读 `dataDir` 上一级的 `topics.json`。 |

**默认（工作区模式）**：未设 `dataDir` 时，按 `workspaceRegistry.list()` 的顺序（最近登记优先）
扫描各工作区的 `<workspace>/briefing/data`，选中第一个有简报的工作区。`topics.json` 读该工作区的
`<workspace>/briefing/topics.json`。

调试时可在请求上显式传 `projectKey`（`ws:<id>` 或 `path:<绝对路径>`）或 `sessionId` 覆盖默认解析。

### 用示例数据快速体验

包里带了清洗过的示例数据 `examples/briefing/`（两份成稿＋主题定义）。把 `config.dataDir` 指向它的
绝对路径即可立刻看到看板：

```yaml
# cordis.patch.yml
- insert:
    - id: beyond-token
      name: 'beyond-token'
      config:
        dataDir: '/path/to/beyond-token/examples/briefing/data'
```

`topics.json` 会自动从 `examples/briefing/topics.json`（`dataDir` 的上一级）读到。

## 数据格式

成稿文件是 `brief.json`，顶层 `schema: 2`，含 `date`、`window`、`cover`、`lead`、`items[]`、
`news_leads`、`excluded`、`method`、`run` 等键；每条 item 带 `headline`、`summary`、`logic`、`views`、
`prospects`、`risks`、`entities`、`keywords`、`research`、`signals`、`access_level` 等字段。
其中 `logic` 含 `steps`（3–7 环因果链，每环 4–40 字，阅读栏逐环编号）、`weak`（最弱一环下标，标红）与
`argument`（120–320 字一段话，按环的顺序把论证写完整，显示在链下方的「论证」段落；旧稿没有这个键时不显示）。
主机侧只校验顶层 `date`（字符串）与 `items`（数组），单份坏文件进 `warnings` 不拖垮整块看板，
最多读最近 90 份（按文件名倒序）。

完整字段区间、`signals` 枚举、硬规则与文体口径见 [docs/brief-schema.md](docs/brief-schema.md)。

### 议题交锋 debates.json

`debates.json` 与 `topics.json` 同级（直读模式是 `dataDir` 上一级，工作区模式是
`<workspace>/briefing/debates.json`，Orca 插件是 `briefingDir`），由上游每天维护：把近 `window_days`
天里不同访谈对同一问题给出的相反判断汇成一个议题。

```json
{
  "updated": "2026-11-29",
  "window_days": 7,
  "debates": [
    {
      "id": "embodied-data-route",
      "title": "具身数据：真机采集，还是合成数据",
      "question": "机器人训练数据的主力来源，是规模化真机采集还是合成？",
      "sides": [
        { "stance": "真机采集", "who": "齐红威", "date": "2026-11-28", "item": "it-1", "claim": "……" },
        { "stance": "合成为主", "who": "李银川", "date": "2026-11-29", "item": "it-3", "claim": "……" }
      ],
      "check": "首代家庭机器人开售时，各家披露的真机数据与合成数据占比",
      "first_seen": "2026-11-28",
      "last_seen": "2026-11-29",
      "status": "active",
      "summary": {
        "updated": "2026-11-29",
        "signature": "2026-11-28|it-1|齐红威\n2026-11-29|it-3|李银川",
        "crux": "分歧实质，1–2 句",
        "stronger": "哪一方证据更硬、为什么，2–4 句",
        "next": ["下一步该追的材料，说明它检验哪个分歧"],
        "check": "到什么时候、看到什么结果算哪一方对，1–2 句"
      }
    }
  ],
  "overview": {
    "updated": "2026-11-29",
    "signature": "embodied-data-route\n2026-11-28|it-1|齐红威\n2026-11-29|it-3|李银川",
    "text": "全部活跃议题的总览，3–6 句"
  }
}
```

`sides[].date` + `item` 指向 `data/<date>.brief.json` 里 `id` 相同的条目；`status` 为 `active` 或 `cooling`。
主机把文件原样放进 board 信封的 `debates` 字段，只校验顶层有 `debates` 数组：缺文件时为 `null`、不提示；
坏文件或缺数组时同样为 `null`，并在 `warnings` 里写一条。导航上的「议题交锋」页按立场分组显示各方，
人名可点进对应条目，按 Esc 回到原来的位置；活跃议题全部列出，降温的议题折叠在后。页面宽度不足 660 时排一列，
660 起排两列，并排两张卡片的分隔线同高。首页「近 7 天在谈什么」下方只放议题索引（题目和各方立场，最多 6 个），
点一行进议题交锋页并对准那个议题。没有 `debates.json` 时导航入口不可用，首页不显示索引。示例见
`examples/briefing/debates.json`。

#### AI 总结：summary 与 overview

总结由每天的自动任务（Claude）写进 `debates.json`，看板只读这个文件，不发模型请求。每个议题可带 `summary`，
顶层可带 `overview`：

| 字段 | 含义 |
|---|---|
| `summary.updated` | 写这份总结的日期，`YYYY-MM-DD`。 |
| `summary.signature` | 写总结时各方立场的签名（规则见下）。 |
| `summary.crux` | 分歧的实质，1–2 句：各方在哪个前提、哪个判断、哪个时间尺度上不同。 |
| `summary.stronger` | 哪一方证据更硬、为什么，2–4 句，依据原条目里的数字、案例和一手材料；证据都不够硬就直说。 |
| `summary.next` | 下一步该追的材料，1–3 条字符串，具体到人、公司、数据或事件，并说明它能检验哪个分歧。 |
| `summary.check` | 对照检验节点：到什么时候、看到什么结果算哪一方对，1–2 句。 |
| `overview.updated` | 写总览的日期。 |
| `overview.signature` | 写总览时全部活跃议题的签名（规则见下）。 |
| `overview.text` | 对全部活跃议题的总览，3–6 句：这一周的分歧集中在哪里，几个议题有没有共同的根源，最值得盯的一两个检验节点。 |

**签名与过期。** 议题签名：每条 side 写成 `date|item|who`，按码点字典序排序（Python 的 `sorted` 即是），
再用 `\n` 连接；缺的字段写空串，`stance` 和 `claim` 不进签名。总览签名：取 `status` 不是 `cooling` 的议题，
按 `id` 码点字典序排序，每个写成 `id` + `\n` + 它的 `summary.signature`（没有总结时为空串），议题之间用 `\n\n` 连接。
看板按同样的规则算出当前签名，跟文件里记的不一致，就说明立场变了、总结还没重写。

**看板上怎么显示。** 议题卡片和首页议题索引的每一行都有「总结」，议题交锋标题行和首页议题索引标题行有「总结全部议题」。
单个议题的弹窗依次显示分歧实质、哪方证据更硬、下一步追什么、检验节点，再附各方立场，点人名进对应的简报条目；
页脚写「AI 总结 · 更新于 <updated>」。「总结全部议题」的弹窗先显示 `overview.text`，再逐个列出活跃议题的分歧实质，
点议题名展开它的完整总结。签名对不上时弹窗顶部提示「立场已更新，总结将在下次日更时重写」，没有总结时提示
「还没有总结」，旧总结照常显示。弹窗按 Esc 或点遮罩关闭，焦点回到打开它的按钮；窄屏时正文在弹窗里滚动。

#### 复制提示词（兜底）

弹窗右上角的「复制提示词」保留原来的做法，作为总结缺失或过期时的兜底。点了生成一段中文提示词并复制到剪贴板；
剪贴板不可用时弹窗里放出提示词文本框并全选，按 Ctrl+C（Mac 上 ⌘C）复制。提示词包括议题、问题、
按立场分组的各方（人名、说法、日期）、检验节点和要求（概括分歧实质、判断哪方证据更硬、给出下一步该追的材料）。
每一方都引用原条目：`data/<date>.brief.json` 加条目 id，网页版存在时再给 `site/<date>.html#<id>`，
同时给绝对路径和 `file://` 链接（空格与中文已 URL 编码）。

绝对路径由宿主给出：board 信封的 `paths` 字段是 `{ dataDir, briefingDir, siteDir, siteDates }`，
`siteDates` 是 `site/` 下已渲染的日期。它由数据核心 `board-host.js` 生成，DSH 与 Orca 两个宿主都经它返回，
所以 Mac 上生成 `/Users/...` 路径，虚拟机上生成 `/home/ai/...` 路径。提示词由人粘贴给对话。

### 公司追踪 companies.json

`companies.json` 与 `debates.json` 同目录，读法与缺失容错也相同：缺文件时 board 信封的 `companies` 为 `null`、导航上不出现「公司追踪」；
坏文件或缺 `companies` 数组时同样为 `null`，并在 `warnings` 里写一条。上游每天维护，全量历史保留，不像议题那样按窗口删除。

```json
{
  "schema": 1,
  "updated": "2026-12-10",
  "companies": [
    {
      "id": "anthropic",
      "name": "Anthropic",
      "aliases": ["Anthropic", "Claude"],
      "own": [
        { "date": "2026-12-07", "item": "it-2", "who": "……", "role": "……", "claim": "……", "topic": "model" },
        { "date": "2024-10-11", "kind": "essay", "title": "Machines of Loving Grace", "url": "https://……", "who": "Dario Amodei", "role": "Anthropic CEO", "claim": "……", "topic": "model" }
      ],
      "others": [
        { "date": "2026-11-28", "item": "it-2", "who": "……", "role": "……", "claim": "……", "lean": "bull", "topic": "bizmodel" }
      ],
      "tensions": [
        { "kind": "vs_others", "text": "……", "refs": [{ "date": "2026-11-19", "item": "it-3" }] }
      ],
      "summary": { "updated": "2026-12-10", "signature": "……", "stance": "……", "shifts": "……", "watch": ["……"] }
    }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `id` | `anthropic`、`openai`、`google-deepmind`、`nvidia`；主机按这个顺序排，多出来的公司排在后面，没有 `id` 的丢掉 |
| `own[]` | 「它自己说」：本公司员工与高管的访谈、官方发文。`date` + `item` 指向 `data/<date>.brief.json` 里的条目；没进成稿的官方发文不写 `item`，改写 `title` 与 `url`；`kind: "essay"` 是署名长文 |
| `others[]` | 「别人怎么说它」：投资人、竞争对手、分析师、媒体在成稿里对它的判断；`lean` 为 `bull`（看多）、`bear`（看空）或 `neutral`（中性） |
| `topic` | `model`、`agent`、`infra`、`bizmodel`、`policy`、`safety`、`other` |
| `tensions[]` | `kind` 为 `vs_others`（自己说的与别人说的对不上）或 `shift`（它前后口风变了），`text` 1–2 句，`refs` 是 `{ date, item }`（简报条目）或 `{ date, url }`（没进简报的长文与发文），可以引用别家公司的说法 |
| `date_precision` | 可选，`month` 表示只知道哪个月（`date` 的日是占位），页面只显示到月 |
| `summary` | AI 总结：`stance` 近期整体口径，`shifts` 口风有没有变，`watch` 下一步该盯的 1–3 条 |

**签名与过期。** 与议题同一套做法：`own` 与 `others` 的每一条写成 `date|item-or-url|who`（有 `item` 用 `item`，没有用 `url`），
按码点字典序排序后用 `\n` 连接，规则与 `briefing/companies_sig.py` 的 `company_signature` 相同。看板算出的签名与 `summary.signature`
对不上时，总结卡片提示「有新的说法，总结将在下次日更时重写」，旧总结照常显示。

**看板上怎么显示。** 公司追踪页先给四家公司的切换，每家依次是 AI 总结（整体口径、口风变化、该盯什么）、两栏时间线和
「对不上的地方」。两栏按日期倒序，超过 15 条时先列 12 条；条目跨年份时按年分组，日期写在左边一格，同一人连着的几条只在第一条写人名，
`date_precision` 为 `month` 的条目日期只写到月；能在已读入的简报里找到的条目点开进阅读栏，按 Esc 回到公司追踪页，
只有 `title` 与 `url` 的发文外链原文，署名长文标「长文」并显示标题，「它自己说」一栏有长文时可只看长文或只看访谈与发文。
两栏宽度够时并排，栏头线和栏底同高。首页在「近 7 天在谈什么」下面放一行四格的公司索引，点一格进那家公司。
「对不上的地方」的出处：简报条目点开进阅读栏；`{ date, url }` 或不在已读入简报里的出处，在页面里定位到那一条并短暂高亮，
引用别家公司的说法时先切到那家，出处前标公司名；四家里都找不到才外链原文。示例见 `examples/briefing/companies.json`。

## 信息源

看板本身不抓取，只渲染成稿。成稿由上游采集管线（`briefing/collect.py`）每天按「前一日 15:30 → 当日 15:30」（北京时间）的窗口抓取候选，再按四个主题筛选：商业模式与估值、定位与品牌叙事、资本投资、具身智能与灵巧手。

| 类别 | 数量 | 来源 |
|---|---|---|
| 播客（Apple Podcasts） | 43 | Dwarkesh Podcast、Latent Space、No Priors、BG2 Pod、Training Data (Sequoia)、Lex Fridman Podcast、Lenny's Podcast、The a16z Show、Big Technology Podcast、The Cognitive Revolution、Eye on A.I.、The Twenty Minute VC、Unsupervised Learning (Redpoint)、Cheeky Pint (Stripe)、The MAD Podcast、TBPN、ChinaTalk、Hard Fork、Decoder、All-In Podcast、Invest Like the Best、Business Breakdowns、Odd Lots、Sourcery、Sharp Tech、Interconnects、Machine Learning Street Talk、The Robot Report Podcast、FYI (ARK Invest)、Possible、张小珺｜商业访谈录、晚点聊 LateTalk、42章经、十字路口 Crossing、硅谷101、开始连接 LinkStart、屠龙之术、商业就是这样、What's Next｜科技早知道、乱翻书、疯投圈、卫诗婕｜漫谈、罗永浩的十字路口 |
| 视频频道（YouTube） | 26 | Dwarkesh Patel、Latent Space、No Priors、BG2 Pod、All-In Podcast、Big Technology、20VC、a16z、Sequoia Capital、Y Combinator、Stanford Online、Stanford HAI、Stanford GSB、MIT CSAIL、NVIDIA、CoRL、Unitree 宇树、Figure、Physical Intelligence、Boston Dynamics、硅谷101、AI Engineer、Machine Learning Street Talk、Acquired、IEEE Spectrum；课程播放列表：Stanford CS153 Frontier Systems |
| 文字长文（RSS） | 18 | Latent Space、Stratechery、Dwarkesh、Big Technology、Sequoia Stories、Import AI、Interconnects、SemiAnalysis、Clouded Judgement、Not Boring、ChinaTalk、One Useful Thing、ChinAI、Air Street Press、Lenny's Newsletter、Tomasz Tunguz、The Robot Report、a16z |
| 公司官方源 | 8 | OpenAI 新闻、Google DeepMind 博客、Google AI 博客、英伟达官方博客与新闻稿（RSS）；Anthropic 新闻与工程（官网没有 RSS，解析列表页）；Dario Amodei 个人站 darioamodei.com（解析文章列表，每篇都收），供「公司追踪」使用 |
| 中文科技媒体（RSS，按关键词过滤） | 7 | 钛媒体、爱范儿、极客公园、量子位、界面、IT之家、少数派 |
| 搜索线索 | — | Google News、Bing News、搜狗微信（关键词如「具身智能 专访」「灵巧手」「大模型 创始人 对话」），默认只作线索 |
| 行业研报 | — | 东方财富研报库（标题含机器人、具身、大模型、算力等） |
| 财报电话会 | 11 家 | Motley Fool 文字稿：NVIDIA、Microsoft、Alphabet、Meta、Amazon、Oracle、CoreWeave、Palantir、Tesla、文远知行、小马智行 |

逐字稿按 S1 → S6 依次尝试获取：播客 feed 自带文字稿、官网文字稿、母节目匹配、YouTube 字幕、中文原文检索、本地语音转写。拿不到逐字稿的条目会降低材料等级，观点只标「转述」。

## 开发与测试

```bash
npm test          # 等价于 node --test test/*.test.mjs
```

测试用 `node:test`，无第三方依赖：mock 一个只含四个主机服务的假 context，用临时目录造数据，
覆盖直读模式、工作区扫描、显式 `projectKey`/`sessionId`、三类 404 错误码、坏文件 warnings、
`topics.json` 缺失、`debates.json` 与 `companies.json` 的读取（有、缺失、坏文件，两个宿主各测一遍）、议题与公司总结的签名与过期判断
（含中文与码点排序，示例文件里故意过期的一份）、页面路由的回落（没有数据的页面和已撤掉的口径页落回首页）与卸载注销。另有几条核对两个宿主走同一核心：DSH 的 `index.js`
按 Orca worker 的方式装载 `board-host.js`、自己不读任何简报数据，同一目录下两边给出的信封和错误码一致。
`test/mcp.test.mjs` 覆盖核心的新路由（日期和 id 不进文件路径）、MCP server 的握手与每个工具（含 `get_companies` 的概况、单家、`limit` 与缺文件）、界面能力的协商、
没设置数据目录时的提示、`ui://` 资源的拼装、静态快照与设置命令，以及 Claude Code 和 Codex 的插件清单。

看板界面在 MCP Apps 里的表现可以用模拟宿主在浏览器里看：

```bash
BEYOND_TOKEN_DATA_DIR=<数据> node dev/mcp-app-host.mjs   # 打开 http://127.0.0.1:8765/ ，?theme=dark 看暗色
```

它起一个真实的 MCP server，按 MCP Apps 规范扮演宿主：应答 `ui/initialize`、转发 `tools/call`、处理高度与全屏，往来消息列在页面右侧。

> 注：Node 23 上 `node --test test/`（裸目录位置参数）会被当成模块入口而报 `MODULE_NOT_FOUND`，
> 故测试脚本用 glob 形式 `node --test test/*.test.mjs`；`node --test`（自动发现）同样可跑。

## 隐私

- 主机侧**纯只读**：只 `readdir`/`readFile` 数据目录，不写任何文件、不开 store、不注册 Agent 工具、不注入系统提示。
- **不发模型请求**：打开看板不会触达 LLM，也不打断正在运行的会话。
- MCP server 同样只读。它的工具结果会作为对话内容发给所用的模型服务商，内容只是简报成稿里已有的摘要与观点，不含逐字稿。
  只有两个命令会写文件，都要用户自己运行：`snapshot` 写快照，`config --data` 写设置文件。
- 示例数据已清洗：不含本机路径、代理地址、账户余额等私有信息；不含逐字稿原文（版权原因）。

## 版本

- **未发布**
  - 新增「公司追踪」页，入口在顶部导航「议题交锋」旁边：读 `briefing/companies.json`，每家公司一份 AI 总结、「它自己说」「别人怎么说它」两栏时间线和对不上的地方；首页加一行四格的公司索引。缺文件时入口不出现。
  - 数据核心新增 `companies` 路由（可按 `id` 取一家），board 信封新增 `companies` 字段；DSH 另注册 `GET /api/beyond-token/companies`。MCP server 新增只读工具 `get_companies`。
  - 撤掉「口径」页：观点类型、各区块写法、视角六档和材料等级的定义改成标签与标题旁的「?」说明，当期检索方法与排除项并进简报页每一期末尾的折叠块。旧的 `method` 路由落回首页。
- **0.4.0**（2026-12-10）
  - 数据核心统一：DSH 的 `index.js` 不再自己读简报，只把工作区、直读、`projectKey`、`sessionId` 解析成 `env`，交给与 Orca 共用的 `board-host.js`，返回内容、错误码和 HTTP 状态不变。
  - 新增宿主接口约定 [docs/host-contract.md](docs/host-contract.md)，写明新平台在界面侧和数据侧要提供什么，以及 `api(name, ctx)` 的全部路由和返回形状。
  - 新增零依赖的 stdio MCP server（`bin/beyond-token.mjs serve`）和 7 个只读工具，给模型的工具只返回 Markdown 并带 `limit`，数据目录没有默认值，没设置时提示怎么设置。
  - 新增 Claude Code 插件（MCP server、技能 `beyond-token`、命令 `/token-board`），已在 Claude Code 里实跑。
  - 新增 Codex 插件（同一个 MCP server 和技能），只验证到 Codex 启动 server 并完成握手，模型调用还没有实测。
  - 新增静态快照命令 `snapshot`，把看板和数据打成一个不访问网络的 HTML 文件，用浏览器打开就是完整看板。
  - 新增 MCP Apps 界面 `ui://beyond-token/board.html`，跟随宿主的主题、语言和显示模式，目前只在浏览器模拟宿主里验证过。
- **0.3.0**（2026-12-10）
  - 新增 Orca 插件 `orca-plugin/`：插件本体是稳定加载器，运行时动态加载仓库里的 `client.js` 和新增的共享核心 `board-host.js`，改这两个文件不用重装插件；两个目录在设置里填写，不带默认路径，没填时面板显示设置提示。
  - 新增议题交锋：上游每天维护 `briefing/debates.json`，把近几天不同访谈对同一问题的相反判断汇成议题，DSH 与 Orca 两个宿主都把它原样放进 board 信封的 `debates` 字段。
  - 「议题交锋」升为独立页面，与首页、简报、口径同级，卡片按立场列出各方说法和检验节点，随宽度排一列或两列；首页改放议题索引，点一行跳到对应议题。
  - 议题的 AI 总结由日更任务写进 `debates.json` 的 `summary` 与 `overview`，看板在弹窗里显示分歧实质、哪方证据更硬、下一步追什么和检验节点，看板本身不发模型请求。
  - 看板按各方立场算出签名，与总结里记下的签名不一致时，弹窗顶部提示「立场已更新，总结将在下次日更时重写」；「复制提示词」保留为兜底。
  - 论述逻辑新增 `logic.argument`：一段 120–320 字的论证，按环的顺序把因果写完整，显示在编号链下方；旧稿没有这个键时不显示这一段。
  - `logic.steps` 每环上限从 32 字放宽到 40 字，每环要写出与上一环的因果关系。
  - 成稿新增可选的 `note`（编者说明），`excluded` 也可以写成 `{ title, reason }` 对象数组。
  - README 新增「信息源」一节，列出上游采集的播客、视频频道、文字长文、中文科技媒体、搜索线索、行业研报和财报电话会。
  - 图记换成「词元」（三枚小方块之上立一个大方块），只在 `client.js` 的 `BOARD_MARK` 定义一次；页内刊头、左侧栏入口、`icon.svg` 与 Orca 面板图标画同一条 path，测试核对四处一致。
  - 首页一览表把受访者顶到第一行，标注改为同一行排开，小标题统一用刊头字体。
  - 首页列表没有节目名时，来源一格把「姓名（职务）」拆成姓名一行、职务一行，不再把整串加粗折成三行。
- **0.2.0**（2026-12-06）
  - 视角 `voice` 改用行业通行叫法六档：模型厂商、科技大厂、AI 原生公司、成熟企业、投资机构、研究与媒体，新值 `native` / `incumbent`；
    0.1 版按估值切的 `startup`（创业公司）、`upstart`（AI 新贵）停用，旧稿仍能读，并进 AI 原生公司、按「模糊」显示。口径页新增「视角六档」定义。
  - 阅读栏改版：论述逻辑逐环编号、细线串起，最弱一环标红并把挂钩的风险写在这一环下面；主要观点改成类型列＋判断句，
    证据为「标签｜正文」两列表，出处一行、局限一行；关键展望与风险改成左标签右正文的行表，与摘要、条末行表同一标签列。
  - 修复：论述逻辑的环节与工具栏按钮组同名，被排成一环一行、箭头单独占行；`excluded` 写成 `{ title, reason }` 对象时口径页整页空白。
- **0.1.0**（2026-12-01）首个公开版本。

## 许可

MIT，见 [LICENSE](LICENSE)。Copyright (c) 2026 zhangqin。
