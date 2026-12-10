# Beyond-Token（Token之上）

DeepSeek Harness（DSH）桌面端的**每日访谈简报看板**，只读插件。

它把 `briefing/data/*.brief.json` 成稿渲染成一块可浏览的看板：左侧栏一个「Token之上」入口，
中央 pane 四个视图——

- **首页**：刊头、最新一期的首选卡片、今日核心判断一览、按「焦点／态度／视角」三张内容信号卡片，以及议题索引；
- **简报**：按日期分组的列表栏＋阅读栏，阅读栏依次呈现题头、摘要、论述逻辑、主要观点、关键展望、风险与条末行表；
- **议题交锋**：每个议题一张卡片，按立场列出各方的说法和检验节点；卡片随宽度排成一列或两列；
- **口径**：标注定义（摘要／论述逻辑／主要观点／关键展望／风险／编者推断）＋当期方法与排除项。

看板**双读**：条级有 `headline` 与 `views` 走 schema 2 新规则，否则走旧稿（`thesis`/`chain`/`points`）路径。
每条带 `signals` 内容标注（焦点 `focus`、态度 `outlook`、视角 `voice`），看板只按字面值渲染，不参与判断。

## 要求

- DSH 桌面端 `>=0.2.1-rc.4`（见 `package.json` 的 `engines.dsh`）。
- 客户端平台：web。主机侧只依赖 `connection`、`workspaceRegistry`、`sessions`、`workingDirectory` 四个服务。
- 用 Orca 插件时：Orca `>=1.4.274`（见 `orca-plugin/orca-plugin.json` 的 `engines.orca`）。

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
`siteDates` 是 `site/` 下已渲染的日期。DSH 宿主（`index.js`）与 Orca 共享核心（`board-host.js`）都返回它，
所以 Mac 上生成 `/Users/...` 路径，虚拟机上生成 `/home/ai/...` 路径。提示词由人粘贴给对话。

## 信息源

看板本身不抓取，只渲染成稿。成稿由上游采集管线（`briefing/collect.py`）每天按「前一日 15:30 → 当日 15:30」（北京时间）的窗口抓取候选，再按四个主题筛选：商业模式与估值、定位与品牌叙事、资本投资、具身智能与灵巧手。

| 类别 | 数量 | 来源 |
|---|---|---|
| 播客（Apple Podcasts） | 43 | Dwarkesh Podcast、Latent Space、No Priors、BG2 Pod、Training Data (Sequoia)、Lex Fridman Podcast、Lenny's Podcast、The a16z Show、Big Technology Podcast、The Cognitive Revolution、Eye on A.I.、The Twenty Minute VC、Unsupervised Learning (Redpoint)、Cheeky Pint (Stripe)、The MAD Podcast、TBPN、ChinaTalk、Hard Fork、Decoder、All-In Podcast、Invest Like the Best、Business Breakdowns、Odd Lots、Sourcery、Sharp Tech、Interconnects、Machine Learning Street Talk、The Robot Report Podcast、FYI (ARK Invest)、Possible、张小珺｜商业访谈录、晚点聊 LateTalk、42章经、十字路口 Crossing、硅谷101、开始连接 LinkStart、屠龙之术、商业就是这样、What's Next｜科技早知道、乱翻书、疯投圈、卫诗婕｜漫谈、罗永浩的十字路口 |
| 视频频道（YouTube） | 26 | Dwarkesh Patel、Latent Space、No Priors、BG2 Pod、All-In Podcast、Big Technology、20VC、a16z、Sequoia Capital、Y Combinator、Stanford Online、Stanford HAI、Stanford GSB、MIT CSAIL、NVIDIA、CoRL、Unitree 宇树、Figure、Physical Intelligence、Boston Dynamics、硅谷101、AI Engineer、Machine Learning Street Talk、Acquired、IEEE Spectrum；课程播放列表：Stanford CS153 Frontier Systems |
| 文字长文（RSS） | 18 | Latent Space、Stratechery、Dwarkesh、Big Technology、Sequoia Stories、Import AI、Interconnects、SemiAnalysis、Clouded Judgement、Not Boring、ChinaTalk、One Useful Thing、ChinAI、Air Street Press、Lenny's Newsletter、Tomasz Tunguz、The Robot Report、a16z |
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
`topics.json` 缺失、`debates.json` 的读取（有、缺失、坏文件，两个宿主各测一遍）、议题总结的签名与过期判断
（含中文与码点排序，示例文件里故意过期的一份）与卸载注销。

> 注：Node 23 上 `node --test test/`（裸目录位置参数）会被当成模块入口而报 `MODULE_NOT_FOUND`，
> 故测试脚本用 glob 形式 `node --test test/*.test.mjs`；`node --test`（自动发现）同样可跑。

## 隐私

- 主机侧**纯只读**：只 `readdir`/`readFile` 数据目录，不写任何文件、不开 store、不注册 Agent 工具、不注入系统提示。
- **不发模型请求**：打开看板不会触达 LLM，也不打断正在运行的会话。
- 示例数据已清洗：不含本机路径、代理地址、账户余额等私有信息；不含逐字稿原文（版权原因）。

## 版本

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
