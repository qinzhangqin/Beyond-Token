---
name: beyond-token
description: 查 Token之上每日访谈简报（播客、视频、长文访谈的成稿）。用户问「最新简报」「最近的访谈」「某人／某公司在访谈里说了什么」「关于某个话题有哪些访谈」「议题交锋」「谁和谁观点相反」「某家公司自己怎么说、别人怎么看它」，或要打开 Token之上看板时用。工具来自 beyond-token MCP server，全部只读。
---

# Token之上简报

数据是每天生成的成稿简报 `briefing/data/<日期>.brief.json`，每期 3–7 条访谈，每条有题头（带归属的判断句）、摘要、论述逻辑、主要观点与证据、关键展望和风险；另有 `debates.json` 汇总不同访谈对同一问题的相反判断，`companies.json` 跟踪四家公司自己说的和别人说的。工具全部只读，不改任何文件。

## 用哪个工具

| 用户想要 | 工具 |
|---|---|
| 最近几期有什么 | `list_briefs`（limit 默认 14） |
| 某一期的目录 | `get_brief`（date，缺省最新一期） |
| 某一条的全文 | `get_brief`（date + item_id，如 it-1） |
| 某人、某公司、某话题 | `search`（query；可加 topic、since、until） |
| 观点交锋、谁和谁相反 | `get_debates`，再 `get_debate_summary`（id） |
| 某家公司（Anthropic、OpenAI、Google DeepMind、英伟达）怎么说、别人怎么看它、口风有没有变 | `get_companies`，看一家时给 `id`（如 `anthropic`） |
| 打开看板界面 | `open_board` |

主题 slug：`bizmodel` 商业模式与估值、`narrative` 定位与品牌叙事、`capital` 资本投资、`embodied` 具身智能与灵巧手（以 topics.json 为准）。

## 回答的写法

- 引用条目时写日期和条目 id，例如「2026-12-10 it-1」，方便用户回查。
- 题头和观点都带归属：是受访者说的，就写「某某称」；简报里标「编者推断」的内容要照样标明。
- 材料等级（全文、时间轴加提要、仅提要、仅标题）影响可信度：只有提要的条目，观点是转述，不要写成原话。
- 议题总结标「已过期」时，说明立场有更新、总结还没重写；需要时可用工具结果里附的提示词重写。
- 先给结论，再按需展开；一次别把整期全文都贴出来，用户要哪条再读哪条。

## 没有界面时

Claude Code、Codex CLI 这类终端客户端不显示看板界面。用户要看完整看板时，告诉他运行（路径换成插件或仓库所在位置）：

```sh
node <仓库>/bin/beyond-token.mjs snapshot --out ~/beyond-token.html
```

再用浏览器打开生成的文件。`open_board` 在这类客户端里也会返回这条命令。

## 数据目录没设置时

工具会返回一段设置说明，原样转告用户即可。三种办法：`node <仓库>/bin/beyond-token.mjs config --data /绝对路径/briefing/data`；在 MCP 配置里设环境变量 `BEYOND_TOKEN_DATA_DIR`；Claude Code 插件用 `/plugin configure beyond-token@beyond-token` 填写。
