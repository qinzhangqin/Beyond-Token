# brief.json 数据格式（schema 2）

Beyond-Token 看板只读 `briefing/data/*.brief.json`。本文档描述成稿文件的数据格式与标注口径，
供生成这些文件的流程参考。看板不参与判断，只按字面值渲染；枚举与键名不得随意改动。

> 本文档只描述数据格式，不涉及任何采集脚本、定时任务或本机路径。成稿文件由外部流程生成后
> 放入数据目录即可被看板读取。

## 双读约定

- 成稿顶层写 `"schema": 2`，走新规则（`headline` / `summary` / `logic` / `views` / `prospects` / `risks`）。
- 缺省 `schema` 的旧稿走旧规则（`thesis` / `chain` / `points`），看板保留旧路径以便迁移期双读。
- 条级判定：一条 item 同时有字符串 `headline` 与数组 `views` 时按 schema 2 渲染，否则按旧稿渲染。
- 主机侧只校验顶层 `date`（字符串）与 `items`（数组）；其余字段由看板按下面的口径读取。

## 顶层键

| 键 | 类型 | 说明 |
|---|---|---|
| `schema` | number | 成稿写 `2`；旧稿缺省 |
| `date` | string | 归档日期，取窗口结束日（北京时间），`YYYY-MM-DD` |
| `window` | object | `{ since, until }`，窗口为「前一日 15:30 → 当日 15:30」 |
| `generated_at` | string | ISO8601+08:00 生成时刻 |
| `cover` | object | 期级封面：`theme`（20–80 字今日主线，须关联 ≥2 条本期条目）、`theme_items`（本期 id 列表）、`gaps`（主题空窗 `[{ topic, text }]`） |
| `lead` | object | 首选条：`{ id, why（≤160 字）, segments[] }` |
| `items` | array | 当期条目，见下 |
| `news_leads` | array | 只收 `embodied` 的新闻线索，每期 ≤5 条，不占条目名额、不进首页统计、不写立场标注 |
| `excluded` | array | 本轮排除项与原因（字符串数组） |
| `method` | string | 当期检索方法与限制；采集过程的状况写在这里，不写进条目的 `access` |
| `run` | object | 运行记录（候选计数、逐字稿与全文获取状况、转写队列），看板不显示，静态归档专用 |

## 条目（items[]）必填字段与字数区间

区间为硬约束。空值规则见文末。

| 字段 | 规则 |
|---|---|
| `id` / `title` / `title_zh` | 条目标识、原标题、中文标题 |
| `guest` / `show` / `published_at` / `form` / `duration` | 受访者（姓名＋身份）、节目、发布时刻、形式、时长 |
| `access` | 只写拿到了什么材料（卡片标签）；采集状况写进当期 `method` |
| `access_level` | 四档枚举：`full` / `outline` / `summary` / `title`，见下 |
| `headline` | 15–50 字判断句，带归属（谁说的）；禁问句；禁把节目设问写成嘉宾结论 |
| `summary.core` | 25–70 字核心判断；数字必须能在 `views` 数字池里找到 |
| `summary.bullets` | full/outline 3–5 条、summary/title 1–5 条；`label` 2–6 字、`text` 15–100 字；有数字写数字、有时间轴写时间点 |
| `logic.steps` | 3–7 环因果链，每环 4–32 字；环内不写箭头与句号，不用「因此/所以/由此」等连接词开头 |
| `logic.weak` | 最弱一环的下标（整数） |
| `views[]` | 按 `group` 分组的观点，见下 |
| `prospects` | 关键展望 1–4 组，full/outline 必须有；`theme` 2–8 字、`judgment` 10–45 字、`details` ≥1（`label` 2–10、`text` 15–90）；材料没有前瞻内容时标 `infer:true` 并写可检验节点 |
| `risks` | 1–3 条；`label` 2–8、`text` 20–100；恰好一条带 `step` 且等于 `logic.weak` |
| `entities` | 人物与公司机构 `name/kind/role/note`；至少一个受访者或作者；相关标的 `role` 写「相关标的」 |
| `keywords` | 3–8 个 |
| `research` | `topic` 必须在本条 `topics` 里；`text` 15–80 字 |
| `stake` | 20–120 字利益相关，必填 |
| `uncertainty` | 12–100 字不确定性，必填 |
| `topics` | 只取 `topics.json` 定义的主题 slug |
| `signals` | 内容标注，必带 `focus` 与 `voice`，`outlook` 视情况，见下 |
| `transcript` | full 必带 `url`；机器转写写 `source:"asr"`；`local` 指向全文文件 |
| `links` | 原始链接 `[{ label, url }]` |
| `reused_from` | 沿用条目写首发日期，内容复制首发那条（含 `signals`，三项一致） |

### views[].claims[]

| 字段 | 规则 |
|---|---|
| `claim` | 12–60 字判断句 |
| `kind` | 五类枚举：`原话` / `数据` / `转述` / `分析` / `议题` |
| `anchor` | 位置（音视频写时间戳，文字写章节）；summary/title 档不许时间戳格式 |
| `basis` | 2–40 字来源位置（如「官方提要正文与 48:59 章节」），必填 |
| `evidence` | 1–3 行二级证据，`label` 2–10、`text` 8–110；材料直说与编者推理分行，推理标 `infer:true`；不得全是 `infer:true` |
| `limit` | 可选，15–80 字；不许写「有待观察」这类空话 |

### access_level 四档

| 取值 | 含义 |
|---|---|
| `full` | 拿到全文或逐字稿（含机器转写） |
| `outline` | 有章节或时间轴，加官方提要 |
| `summary` | 只有官方提要或简介 |
| `title` | 只有标题与选题 |

## 内容标注 signals

每条写一个 `signals` 对象，必带 `focus` 与 `voice`，`outlook` 视情况。每项写成 `{ v, clear, why }`。
看板只读这些字面值，改枚举要先改看板。

| 项 | 取值 | 规则 |
|---|---|---|
| `focus` | `infra` / `model` / `app` | 这一条主要在谈哪一层。基建＝算力、芯片、数据中心、云、机器人本体；模型＝基础模型与做模型的公司；应用＝建在模型之上的产品、Agent 与企业落地。谈到两层取占篇幅多的一层，`clear:false`。必写 |
| `outlook` | `bear` / `cautious` / `constructive` / `bull` | 发言人对所谈对象前景的态度，四档，不设中性。议题类（观点全是「议题」）和没有态度的条目不写这一项 |
| `voice` | `capital` / `startup` / `upstart` / `lab` / `bigtech` / `research` | 这是谁的观点，六档依次是资本市场、创业公司、AI 新贵、头部实验室、大厂、研究与媒体。访谈看受访者现职，主持人与节目不算；未上市估值到独角兽规模（10 亿美元及以上）写 `upstart`、没到写 `startup`、查不到公开估值按声量判断并 `clear:false`；`lab` 是前沿模型实验室在任负责人与研究者，不并进 `bigtech`；离开实验室创业按现公司归类；多方无人占多数写 `research` 并 `clear:false`；无受访者的独白取作者身份。必写 |
| `clear` | `true` / `false` | 材料直说写 `true`，编者从提要推断写 `false`。`access_level` 不是 `full` 时 `outlook` 默认应为 `false`（题目或提要直说除外） |
| `why` | ≤40 字一句话 | 判断依据；`voice` 写受访者是谁、在哪里任职 |

沿用条目（`reused_from`）直接带首发那一条的 `signals`，三项都要一致。

## 硬规则

- **原话只许 full**：没拿到逐字稿时 `kind` 只能是「转述」，不编造原话与时间戳；`kind` 为「原话」的观点只允许出现在 `access_level` 为 `full` 的条目里（含机器转写）。
- **机器转写标注**：机器转写写 `transcript.source:"asr"`，算全文；原话必须带转写时间戳且能在 `transcript.local` 全文里逐字找到，看板标「机器转写」。
- **时间戳/章节**：音视频条目的原话必须带时间戳，文字条目写章节位置；有本地全文时原话必须逐字找得到。
- **数字回查**：摘要与展望里的数字必须能在 `views` 的数字池里找到，摘要层不得引入新数字；访谈里的经营数据要完整写进 `views` 的 `evidence`。
- **空值不写键**：任何层级的空串、空数组、空对象都删键（`duration`、`change`、`anchor` 等没有内容就删键），不写「—」「无」「无。」「未标注」。
- **新闻分流**：新闻事件归研究日报，不占简报条目；具身智能（`topic=embodied`）新闻线索进当期 `news_leads`（≤5 条）；专访不论主题都按访谈入稿。

## 文体规则（逐字段）

- 破折号每字段最多 1 个（`—`/`——`/`–`，连字符 `-` 不算）。
- 中文冒号每字段最多 1 个（西文标题里的冒号与时间戳不计）；`access` 是卡片标签，不计入冒号额度。
- 正文不许以「标签：」开头，标签写进 `label` 字段。
- 禁「先否定再肯定」句式（不是 A 而是 B、并非……而是、而非……是）。
- 禁元叙述：不写「这一集/节目/主持人/章节/提纲 + 把/用/读成/问到/转到」这类叙述节目行为的话，一律改成直接写观点或内容层面的情况。
- 禁空话词：有待观察 / 值得关注 / 仍需观察 / 拭目以待 / 持续跟踪 / 值得期待 / 尚待观察。
- 指 AI 智能体写 **Agent**（复合词写 子Agent / 多Agent），不写「AI 代理」。
- `topics` 只取 `topics.json` 的主题；标题判断句不许问句。

## 示例（节选，schema 2）

```json
{
  "schema": 2,
  "date": "2026-11-23",
  "window": { "since": "2026-11-22T15:30:00+08:00", "until": "2026-11-23T15:30:00+08:00" },
  "generated_at": "2026-11-23T15:30:00+08:00",
  "cover": { "theme": "今日主线，20–80 字", "theme_items": ["it-1", "it-2"],
             "gaps": [{ "topic": "embodied", "text": "窗口内没有合格访谈的原因" }] },
  "lead": { "id": "it-1", "why": "≤160 字", "segments": ["重点听 31 分…"] },
  "items": [{
    "id": "it-1", "title": "原标题", "title_zh": "中文标题",
    "guest": "姓名（身份）", "show": "节目", "published_at": "2026-11-23T08:00:00+08:00",
    "form": "音频播客", "duration": "150 分钟",
    "access": "拿到了什么材料", "access_level": "full",
    "headline": "受访者：量化公司按 ROI 核算算力，护城河排序是基础设施先于数据先于模型",
    "summary": { "core": "更聪明的通用大模型不会自动给量化公司带来更多利润，风险纪律与工程底座才是门槛。",
                 "bullets": [{ "label": "任务性质", "text": "市场是高维、连续…（48:59 一节）。" }] },
    "logic": { "steps": ["市场是高维连续的不可观察系统，缺少清晰监督信号", "…"], "weak": 1 },
    "views": [{ "group": "模型与任务", "claims": [{
      "claim": "通用大模型的突飞猛进没有从根本上改变量化模型。", "kind": "转述", "anchor": "48:59",
      "basis": "官方提要正文与 48:59 章节",
      "evidence": [{ "label": "任务性质", "text": "市场是高维、连续…" },
                   { "label": "迁移障碍", "text": "…", "infer": true }],
      "limit": "「更接近 FSD」是嘉宾的类比，提要没有给出对照。" }] }],
    "prospects": [{ "theme": "模型迁移", "judgment": "通用大模型的下一轮进步，也难以直接变成量化公司的超额收益。",
                    "infer": true, "details": [{ "label": "检验节点", "text": "…", "infer": true }] }],
    "risks": [{ "label": "判断来源", "text": "护城河排序与 FSD 类比都是嘉宾判断，提要没有案例或数据支撑。", "step": 1 }],
    "entities": [{ "name": "Atlas Wang", "kind": "person", "role": "受访者", "note": "XTX Markets 研究总监" },
                 { "name": "XTX Markets", "kind": "company", "role": "任职机构" }],
    "keywords": ["量化交易", "算力 ROI", "护城河排序"],
    "research": [{ "topic": "bizmodel", "text": "算力作为可核算的运营开支…都出自把算力当开支的从业者。" }],
    "signals": { "focus": { "v": "infra", "clear": true, "why": "…" },
                 "voice": { "v": "research", "clear": true, "why": "…" } },
    "topics": ["bizmodel"],
    "transcript": { "url": "https://example.com/transcript", "format": "vtt", "source": "asr",
                    "local": "transcripts/2026-11-23/it-1.txt" },
    "stake": "利益相关，20–120 字", "uncertainty": "不确定性，12–100 字",
    "links": [{ "label": "Apple Podcasts", "url": "https://example.com/show" }]
  }],
  "news_leads": [{ "topic": "embodied", "title": "…", "outlet": "…", "url": "https://example.com/news",
                   "published_at": "…", "fact": "…", "why": "60–160 字", "follow": "可追材料" }],
  "excluded": ["本轮排除与原因"],
  "method": "检索方法与限制"
}
```

## topics.json

主题定义文件，键是主题 slug，值含 `name` / `short` / `desc` / `color`。条目的 `topics` 与 `research[].topic`
只能取这里定义的 slug。工作区模式读 `<workspace>/briefing/topics.json`；直读模式默认读
`config.dataDir` 上一级的 `topics.json`，可用 `config.topicsFile` 指定绝对路径。缺失时看板按空主题集渲染。
