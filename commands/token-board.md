---
description: 查看 Token之上每日访谈简报：最新一期、某一天、搜索、议题交锋或生成看板快照
argument-hint: "[空 | YYYY-MM-DD | 议题 | 快照 | 搜索词]"
---

用 beyond-token MCP server 的只读工具回应下面的参数（可能为空）：

参数：$ARGUMENTS

按参数选一种：

1. **空**：调 `get_brief`（不带 date）读最新一期，列出每条的条目 id、题头和一句摘要，开头写今日主线和首选。最后一行提示：说「展开 it-N」看单条全文。
2. **日期**（YYYY-MM-DD）：调 `get_brief`（date）读那一期，写法同上。
3. **「议题」「交锋」「debate」**：调 `get_debates`，列出活跃议题和本周总览；问用户要不要展开某一个，展开时用 `get_debate_summary`。
4. **「公司」或公司名（Anthropic、OpenAI、DeepMind、英伟达）**：调 `get_companies`；给了公司名就带对应的 `id`（`anthropic`、`openai`、`google-deepmind`、`nvidia`），先写 AI 总结，再列对不上的地方。
5. **「快照」「看板」「snapshot」**：在终端运行 `node "${CLAUDE_PLUGIN_ROOT}/bin/beyond-token.mjs" snapshot --out ~/beyond-token.html`，成功后告诉用户文件位置，并说明用浏览器打开；能直接打开时（macOS 用 `open`，Linux 用 `xdg-open`）顺手打开。
6. **其他文字**：当作搜索词调 `search`（limit 10），列出命中的日期、条目 id、题头和受访者，再问要展开哪一条。

要求：引用条目写「日期 + 条目 id」；只用工具返回的内容，不补充简报里没有的事实；工具返回设置说明时原样转告。
