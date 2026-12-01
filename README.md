# Beyond-Token（Token之上）

DeepSeek Harness（DSH）桌面端的**每日访谈简报看板**，只读插件。

它把 `briefing/data/*.brief.json` 成稿渲染成一块可浏览的看板：左侧栏一个「Token之上」入口，
中央 pane 三个视图——

- **首页**：刊头、最新一期的首选卡片、今日核心判断一览，以及按「焦点／态度／视角」三张内容信号卡片；
- **简报**：按日期分组的列表栏＋阅读栏，阅读栏依次呈现题头、摘要、论述逻辑、主要观点、关键展望、风险与条末行表；
- **口径**：标注定义（摘要／论述逻辑／主要观点／关键展望／风险／编者推断）＋当期方法与排除项。

看板**双读**：条级有 `headline` 与 `views` 走 schema 2 新规则，否则走旧稿（`thesis`/`chain`/`points`）路径。
每条带 `signals` 内容标注（焦点 `focus`、态度 `outlook`、视角 `voice`），看板只按字面值渲染，不参与判断。

## 要求

- DSH 桌面端 `>=0.2.1-rc.4`（见 `package.json` 的 `engines.dsh`）。
- 客户端平台：web。主机侧只依赖 `connection`、`workspaceRegistry`、`sessions`、`workingDirectory` 四个服务。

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
主机侧只校验顶层 `date`（字符串）与 `items`（数组），单份坏文件进 `warnings` 不拖垮整块看板，
最多读最近 90 份（按文件名倒序）。

完整字段区间、`signals` 枚举、硬规则与文体口径见 [docs/brief-schema.md](docs/brief-schema.md)。

## 开发与测试

```bash
npm test          # 等价于 node --test test/*.test.mjs
```

测试用 `node:test`，无第三方依赖：mock 一个只含四个主机服务的假 context，用临时目录造数据，
覆盖直读模式、工作区扫描、显式 `projectKey`/`sessionId`、三类 404 错误码、坏文件 warnings、
`topics.json` 缺失与卸载注销。

> 注：Node 23 上 `node --test test/`（裸目录位置参数）会被当成模块入口而报 `MODULE_NOT_FOUND`，
> 故测试脚本用 glob 形式 `node --test test/*.test.mjs`；`node --test`（自动发现）同样可跑。

## 隐私

- 主机侧**纯只读**：只 `readdir`/`readFile` 数据目录，不写任何文件、不开 store、不注册 Agent 工具、不注入系统提示。
- **不发模型请求**：打开看板不会触达 LLM，也不打断正在运行的会话。
- 示例数据已清洗：不含本机路径、代理地址、账户余额等私有信息；不含逐字稿原文（版权原因）。

## 许可

MIT，见 [LICENSE](LICENSE)。Copyright (c) 2026 zhangqin。
