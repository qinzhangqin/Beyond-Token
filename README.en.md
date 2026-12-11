# Beyond-Token (Token之上)

A **read-only daily interview briefing board** for the DeepSeek Harness (DSH) desktop app.

It renders `briefing/data/*.brief.json` issues into a browsable board: one "Token之上" entry in the
left sidebar, and four views in the central pane —

- **Home**: masthead, the lead card of the latest issue, a "today's key judgments" overview, three
  content-signal cards (focus / outlook / voice), a debate index, and a four-cell company index;
- **Briefs**: a date-grouped list pane plus a reader pane that walks through headline, summary,
  reasoning chain, main views, key prospects, risks, and the closing fact table; each issue ends in the
  list pane with a folded "Method & exclusions" block (collection window, generation time, editor's note,
  method, exclusions, through-line, people and institutions, tickers, keywords, topic gaps);
- **Debates**: one card per debate, listing each side by stance with its claim and a checkpoint; the
  cards sit in one or two columns depending on the width;
- **Companies**: Anthropic, OpenAI, Google DeepMind and NVIDIA, each with an AI summary, a two-column
  timeline "In its own words" / "What others say", and the places where the two don't line up or its tone shifted.

Label definitions (point types, how each block is written, the six voices, source levels) sit behind a "?"
next to the label or heading they explain: hover or focus to show, tap to pin on touch screens, tap again or press Esc to close.

The board **dual-reads**: an item with `headline` and `views` follows the schema 2 rules, otherwise it
falls back to the legacy (`thesis`/`chain`/`points`) path. Each item carries `signals` content tags
(`focus`, `outlook`, `voice`); the board renders these literal values and never makes judgments itself.

## Requirements

- DSH desktop `>=0.2.1-rc.4` (see `engines.dsh` in `package.json`).
- Client platform: web. The host half depends only on `connection`, `workspaceRegistry`, `sessions`,
  and `workingDirectory`.
- For the MCP server or the static snapshot: Node `>=18`.
- For the Orca plugin: Orca `>=1.4.274` (see `engines.orca` in `orca-plugin/orca-plugin.json`).

## Install

### Download and install from GitHub

1. On the repository home page, select **Code → Download ZIP**. Extract the archive where you want to keep the plugin. Locate the folder containing both `package.json` and `cordis.patch.yml`.
2. To try the sample issues, follow [Quick start with the example data](#quick-start-with-the-example-data) and set `dataDir` to the extracted `examples/briefing/data` folder. To use existing workspace briefs, keep the default `config: {}`.
3. In the **main session of the DSH desktop app**, run the following call with the absolute path to the folder from step 1.

   ```text
   plugin_manager install_bundle(target: "<absolute path to the plugin folder>")
   ```

4. Restart DSH and open **Token之上** in the sidebar. With the sample data selected, open **Briefs** and check that you can read both the **2026-11-29** and **2026-11-28** issues.

### Install with a manual link

Edit `~/.dsh/profiles/desktop/package.json`:

1. Add a line to `dependencies` (replace the placeholder with this package's absolute path):

   ```json
   "beyond-token": "link:/path/to/beyond-token"
   ```

2. Add `"beyond-token"` to the `dsh.profile.bundles` array.
3. Restart the DSH desktop app.

### Install the Orca plugin

`orca-plugin/` is the Orca version of the same board. The plugin itself is only a loader: at runtime it reads
`client.js` (the board UI) and `board-host.js` (the data core) from this repository folder, so updating the
repository code needs no reinstall.

1. In an Orca terminal, run the command below with the absolute path to the `orca-plugin` folder on your machine:

   ```sh
   orca plugin install <absolute path to orca-plugin>
   ```

2. Open **Settings → Token之上** and fill in both fields:
   - **简报数据目录** (briefing data folder): absolute path to `briefing/data` (the `*.brief.json` files). To try the
     samples, use the absolute path to this repository's `examples/briefing/data`;
   - **共享代码目录** (shared code folder): absolute path to this repository's root (with `client.js` and `board-host.js`).
3. Open the **Token之上** panel in Orca's right sidebar.

The plugin ships no default paths. If either field is empty or not an absolute path, the panel does not load the board
and shows one message saying which field is missing and where to fill it in.

### AI clients (MCP)

The repository ships a stdio MCP server (`bin/beyond-token.mjs serve`). It reads data through the same `board-host.js`
as DSH and Orca, has no third-party dependencies and needs Node 18 or later. Every tool is read-only; parameters only
filter data that has already been read and never become file paths. Tools meant for the model return Markdown only,
and every list takes a `limit`.

| Tool | Purpose |
|---|---|
| `list_briefs` | Recent issues: date, item count, lead headline, theme of the day (`limit` defaults to 14) |
| `get_brief` | One issue's contents (`date` defaults to the latest), or one item in full with `item_id` |
| `get_debates` | Debates and the weekly overview (`status`: active / cooling / all) |
| `get_debate_summary` | One debate's sides and its AI summary; a stale summary comes with the board's Copy prompt text |
| `get_companies` | Company tracking: without `id`, an overview of the four companies; with `id` (e.g. `anthropic`), one company's AI summary, both timelines and the mismatches |
| `search` | Find items by words, optionally by topic and date range |
| `open_board` | Opens the board UI; clients without UI support get the latest issue and the snapshot command |
| `board_data` | For the board UI only (`visibility: ["app"]`); listed only to clients that declare MCP Apps support; `days` defaults to 30, max 90 |

**Set the data folder first.** There is no default path; until it is set, every tool returns instructions. Pick one
(highest priority first):

1. the command-line flag `--data /absolute/path/briefing/data`;
2. the environment variable `BEYOND_TOKEN_DATA_DIR` (put it in the client's MCP config);
3. a settings file: `node bin/beyond-token.mjs config --data /absolute/path/briefing/data` writes `~/.config/beyond-token/config.json`.

Below, replace `<repo>` with this repository's absolute path and `<data>` with the absolute path to `briefing/data`.

#### Claude Code: plugin (recommended)

The plugin bundles the MCP server, the `beyond-token` skill and the `/token-board` command. Install and set the data folder in one go:

```sh
claude plugin marketplace add qinzhangqin/Beyond-Token
claude plugin install beyond-token@beyond-token --config dataDir=<data>
```

Inside Claude Code you can instead run `/plugin marketplace add qinzhangqin/Beyond-Token` and
`/plugin install beyond-token@beyond-token`, then `/plugin configure beyond-token@beyond-token`. To change the folder later:
`echo '{"dataDir":"<data>"}' | claude plugin configure beyond-token@beyond-token --values-stdin`, then restart Claude Code.
To try a local checkout: `claude --plugin-dir <repo>`. `/token-board` with no argument reads the latest issue; a date reads
that issue; 议题 (debates) lists the debates; 快照 (snapshot) writes the static page; anything else is a search.

#### Claude Code: MCP server only

```sh
claude mcp add beyond-token -s user -e BEYOND_TOKEN_DATA_DIR=<data> -- node <repo>/bin/beyond-token.mjs serve
```

#### Codex: the CLI, IDE extension and desktop app share one config

```sh
codex mcp add beyond-token --env BEYOND_TOKEN_DATA_DIR=<data> -- node <repo>/bin/beyond-token.mjs serve
```

The equivalent `~/.codex/config.toml`:

```toml
[mcp_servers.beyond-token]
command = "node"
args = ["<repo>/bin/beyond-token.mjs", "serve"]

[mcp_servers.beyond-token.env]
BEYOND_TOKEN_DATA_DIR = "<data>"
```

It also installs as a Codex plugin with the same skill: `codex plugin marketplace add qinzhangqin/Beyond-Token`, then
`codex plugin add beyond-token@beyond-token`. Codex plugins have no install-time settings, so set the folder with `config --data`.

#### Claude Desktop: the board in the conversation

Claude Desktop supports MCP Apps, so `open_board` shows the full board in the conversation. Edit
`~/Library/Application Support/Claude/claude_desktop_config.json` (on Windows under `%APPDATA%\Claude\`):

```json
{
  "mcpServers": {
    "beyond-token": {
      "command": "<absolute path to node>",
      "args": ["<repo>/bin/beyond-token.mjs", "serve"],
      "env": { "BEYOND_TOKEN_DATA_DIR": "<data>" }
    }
  }
}
```

GUI apps usually do not get your shell's `PATH`, so use the absolute path that `which node` prints. Save, quit Claude
Desktop completely, reopen it, and ask it to open the Token之上 board.

#### Static snapshot: any terminal

```sh
node <repo>/bin/beyond-token.mjs snapshot --data <data> --out ~/beyond-token.html
open ~/beyond-token.html        # xdg-open on Linux
```

The snapshot packs React, the board UI and the data into one HTML file (up to 90 issues, about 1.3 MB). It makes no
network requests and follows the system light or dark theme; `--lang en` writes an English UI.

#### UI support: where the board shows up

| Client | Text tools | Board UI |
|---|---|---|
| Claude Code (terminal) | yes | not shown; use the static snapshot |
| Codex CLI | yes | not shown; use the static snapshot |
| Claude Desktop | yes | in the conversation, per the MCP Apps spec |
| Codex in the ChatGPT desktop app | yes | OpenAI's own plugins show similar widgets; not tested |
| DSH, Orca | — | the existing plugins |

**Verification status (as of 0.4.0).** Claude Code has been run for real: loaded from a local folder and installed from
a marketplace, the plugin's tools were called by the model; after `claude mcp add` the server showed as connected.
Codex is verified only up to the connection handshake: Codex starts the server and the tools and skill appear in the
model prompt, but a model calling the tools has not been tested yet. The Claude Desktop board UI has been verified
only in the browser mock host (`dev/mcp-app-host.mjs`), not in Claude Desktop itself.

What a new platform must provide, and every route of `api(name, ctx)` with its return shape, is in
[docs/host-contract.md](docs/host-contract.md) (Chinese); the platform research is in [docs/platforms-plan.md](docs/platforms-plan.md).

## Configuration

Plugin config lives in the `config` of the insert row in `cordis.patch.yml` (default `{}`). Two
optional keys:

| Key | Meaning |
|---|---|
| `config.dataDir` | Absolute path to a directory of `*.brief.json` (**direct mode**). When set, only this directory is read; workspaces are not scanned. |
| `config.topicsFile` | Optional absolute path to `topics.json` (direct mode only). Defaults to `topics.json` one level above `dataDir`. |

**Default (workspace mode)**: with no `dataDir`, the plugin scans each workspace's
`<workspace>/briefing/data` in `workspaceRegistry.list()` order (most recently registered first) and
picks the first workspace that has briefs. `topics.json` is read from that workspace's
`<workspace>/briefing/topics.json`.

For debugging, pass an explicit `projectKey` (`ws:<id>` or `path:<absolute path>`) or `sessionId` on the
request to override the default resolution.

### Quick start with the example data

The package ships cleaned example data in `examples/briefing/` (two issues plus topic definitions).
Point `config.dataDir` at its absolute path to see the board immediately:

```yaml
# cordis.patch.yml
- insert:
    - id: beyond-token
      name: 'beyond-token'
      config:
        dataDir: '/path/to/beyond-token/examples/briefing/data'
```

`topics.json` is picked up automatically from `examples/briefing/topics.json` (one level above
`dataDir`).

## Data format

An issue is a `brief.json` file with top-level `schema: 2` and keys such as `date`, `window`, `cover`,
`lead`, `items[]`, `news_leads`, `excluded`, `method`, and `run`. Each item carries `headline`,
`summary`, `logic`, `views`, `prospects`, `risks`, `entities`, `keywords`, `research`, `signals`,
`access_level`, and more. `logic` holds `steps` (a 3–7 step causal chain, 4–40 characters per step, numbered in the
reader), `weak` (index of the weakest step, shown in red), and `argument` (one paragraph of 120–320 characters that
writes the argument out in step order, shown as the "Argument" paragraph under the chain; older briefs without it simply
skip the paragraph). The host only validates the top-level `date` (string) and `items` (array); a
single corrupt file goes into `warnings` without sinking the board, and at most the latest 90 files are
read (filename descending).

Full field ranges, `signals` enums, hard rules, and style conventions: [docs/brief-schema.md](docs/brief-schema.md).

### Debates: debates.json

`debates.json` sits beside `topics.json` (one level above `dataDir` in direct mode,
`<workspace>/briefing/debates.json` in workspace mode, `briefingDir` in the Orca plugin). An upstream job
maintains it daily, grouping opposing claims that different interviews made about the same question
within the last `window_days` days.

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
        { "stance": "真机采集", "who": "齐红威", "date": "2026-11-28", "item": "it-1", "claim": "…" },
        { "stance": "合成为主", "who": "李银川", "date": "2026-11-29", "item": "it-3", "claim": "…" }
      ],
      "check": "首代家庭机器人开售时，各家披露的真机数据与合成数据占比",
      "first_seen": "2026-11-28",
      "last_seen": "2026-11-29",
      "status": "active",
      "summary": {
        "updated": "2026-11-29",
        "signature": "2026-11-28|it-1|齐红威\n2026-11-29|it-3|李银川",
        "crux": "the crux, 1–2 sentences",
        "stronger": "whose evidence is harder and why, 2–4 sentences",
        "next": ["material to chase next, and which disagreement it tests"],
        "check": "by when, and which result proves which side right, 1–2 sentences"
      }
    }
  ],
  "overview": {
    "updated": "2026-11-29",
    "signature": "embodied-data-route\n2026-11-28|it-1|齐红威\n2026-11-29|it-3|李银川",
    "text": "an overview of all active debates, 3–6 sentences"
  }
}
```

`sides[].date` + `item` point at the item with that `id` in `data/<date>.brief.json`; `status` is `active`
or `cooling`. The host passes the file through unchanged as the board envelope's `debates` field and only
checks for a top-level `debates` array: a missing file gives `null` silently; a corrupt file or one without
the array also gives `null` and adds a line to `warnings`. The Debates page in the navigation groups each
side by stance; clicking a name opens that item and Esc returns to the same place. All active debates are
listed and cooling ones are folded at the end. Below 660 px the cards sit in one column, from 660 px in two,
and the rules of two cards in a row line up. On the home page, under "What the last 7 days were about",
only a debate index remains (title and stances, at most 6); a click opens the Debates page at that debate.
Without `debates.json` the navigation entry is disabled and the index is hidden. Example:
`examples/briefing/debates.json`.

#### AI summaries: summary and overview

A daily automated job (Claude) writes the summaries into `debates.json`; the board only reads the file and sends no
model request. Each debate may carry `summary`, and the file may carry a top-level `overview`:

| Field | Meaning |
|---|---|
| `summary.updated` | Date the summary was written, `YYYY-MM-DD`. |
| `summary.signature` | Signature of the sides when the summary was written (rule below). |
| `summary.crux` | The crux, 1–2 sentences: which premise, judgment or time scale the sides differ on. |
| `summary.stronger` | Whose evidence is harder and why, 2–4 sentences, based on the numbers, cases and first-hand material in the source items; says so plainly when neither is. |
| `summary.next` | Material to chase next: 1–3 strings naming a person, company, dataset or event and the disagreement it tests. |
| `summary.check` | The test: by when, and which result proves which side right, 1–2 sentences. |
| `overview.updated` | Date the overview was written. |
| `overview.signature` | Signature of all active debates when the overview was written (rule below). |
| `overview.text` | An overview of all active debates, 3–6 sentences: where this week's disagreements cluster, whether they share a root, and the one or two tests most worth watching. |

**Signatures and staleness.** Debate signature: write each side as `date|item|who`, sort by code point (Python's
`sorted` does this), join with `\n`; missing fields become empty strings, and `stance` and `claim` are not part of it.
Overview signature: take the debates whose `status` is not `cooling`, sort them by `id` by code point, write each as
`id` + `\n` + its `summary.signature` (empty when it has no summary), and join the debates with `\n\n`. The board
computes the current signature the same way; when it differs from the stored one, the sides have changed and the
summary has not been rewritten yet.

**On the board.** Every debate card and every row of the home debate index has Summarize; the Debates heading and the
home index heading have Summarize all. The single-debate dialog shows the crux, the stronger evidence, what to chase
next and the test, then the sides; a name opens that brief item. Its footer reads "AI summary · updated <updated>".
The Summarize all dialog shows `overview.text`, then the crux of each active debate; a title expands its full summary.
When the signature does not match, the dialog opens with "The sides have changed; the summary will be rewritten in the
next daily run"; without a summary it says "No summary yet". An older summary is still shown. Esc or a click on the
backdrop closes the dialog and focus returns to the button that opened it; on narrow screens the body scrolls inside
the dialog.

#### Copy prompt (fallback)

Copy prompt in the dialog's top right keeps the earlier behaviour as a fallback for missing or stale summaries. It
builds a Chinese prompt and copies it to the clipboard; when the clipboard is unavailable the dialog shows the prompt
in a text box, selected for Ctrl+C (⌘C on a Mac). The prompt holds the debate, the question, each side grouped by stance (name, claim, date),
the test to watch, and the asks (state what the disagreement really is, judge whose evidence is harder, name the
material to chase next). Every side cites its source item: `data/<date>.brief.json` plus the item id, and
`site/<date>.html#<id>` when the rendered page exists, each as an absolute path and a `file://` link (spaces and
Chinese URL-encoded).

The host supplies the absolute paths: the board envelope's `paths` field is `{ dataDir, briefingDir, siteDir, siteDates }`,
where `siteDates` lists the dates rendered under `site/`. Both the DSH host (`index.js`) and the shared Orca core
(`board-host.js`) return it, so a Mac produces `/Users/...` paths and the VM `/home/ai/...`. A person pastes the prompt
into a chat.

### Companies: companies.json

`companies.json` sits beside `debates.json` and is read the same way: a missing file gives `companies: null` in the board
envelope and hides the "Companies" nav entry; a corrupt file or one without a `companies` array also gives `null` plus a
line in `warnings`. Upstream maintains it daily and keeps the full history (no window, unlike debates).

| Field | Meaning |
|---|---|
| `id` | `anthropic`, `openai`, `google-deepmind`, `nvidia`; the host sorts in this order, extra companies go last, entries without an `id` are dropped |
| `own[]` | "In its own words": interviews with its staff and executives, official posts. `date` + `item` point at an item in `data/<date>.brief.json`; an official post outside the briefing has `title` and `url` instead of `item`; `kind: "essay"` marks a signed essay |
| `others[]` | "What others say": investors, competitors, analysts and media judging it in the briefing; `lean` is `bull`, `bear` or `neutral` |
| `topic` | `model`, `agent`, `infra`, `bizmodel`, `policy`, `safety`, `other` |
| `tensions[]` | `kind` is `vs_others` (what it says clashes with what others say) or `shift` (its tone changed), `text` in 1–2 sentences, `refs` are `{ date, item }` (a briefing item) or `{ date, url }` (an essay or post outside the briefing), possibly another company's |
| `date_precision` | Optional; `month` means only the month is known (the day in `date` is a placeholder) and the page shows the month only |
| `summary` | AI summary: `stance` (its recent overall line), `shifts` (whether and how its tone changed), `watch` (1–3 things to watch) |

**Signature and staleness.** Same approach as debates: each `own` and `others` entry becomes `date|item-or-url|who`
(`item` when present, otherwise `url`), sorted by code point and joined with `\n`, matching `company_signature` in
`briefing/companies_sig.py`. When the board's signature differs from `summary.signature`, the summary card says new
statements arrived and the summary will be rewritten in the next daily run; the old summary still shows.

**On the board.** The page starts with a switch between the four companies; each shows the AI summary, the two timelines
(newest first; past 15 entries a column shows 12 before "Show earlier"; entries spanning years are grouped by year with
the date in a left gutter and the author named once per run; `date_precision: "month"` entries show the month only) and "Where things don't line up". Entries found in the loaded briefs
open in the reader (Esc returns to the page); posts with only `title` and `url` link to the source; essays carry an "Essay"
tag and their title, and the "own" column can filter to essays or to interviews and posts. Side by side, the two columns'
header rules and bottoms line up. Home shows a four-cell company index under "What the last 7 days were about".
Tension sources: briefing items open in the reader; `{ date, url }` refs and items outside the loaded briefs are located on the
page and briefly highlighted, switching to the other company first (its name prefixes the ref) when needed; only refs found
nowhere link to the source. Example: `examples/briefing/companies.json`.

## Sources

The board does not fetch anything; it only renders finished briefs. An upstream pipeline (`briefing/collect.py`) collects candidates each day for the window 15:30 previous day → 15:30 today (Beijing time), then filters them by four topics: business models & valuation, positioning & narrative, capital, and embodied AI & dexterous hands.

| Type | Count | Sources |
|---|---|---|
| Podcasts (Apple Podcasts) | 43 | Dwarkesh Podcast, Latent Space, No Priors, BG2 Pod, Training Data (Sequoia), Lex Fridman Podcast, Lenny's Podcast, The a16z Show, Big Technology Podcast, The Cognitive Revolution, Eye on A.I., The Twenty Minute VC, Unsupervised Learning (Redpoint), Cheeky Pint (Stripe), The MAD Podcast, TBPN, ChinaTalk, Hard Fork, Decoder, All-In Podcast, Invest Like the Best, Business Breakdowns, Odd Lots, Sourcery, Sharp Tech, Interconnects, Machine Learning Street Talk, The Robot Report Podcast, FYI (ARK Invest), Possible, plus 13 Chinese shows (张小珺｜商业访谈录, 晚点聊 LateTalk, 42章经, 十字路口 Crossing, 硅谷101, 开始连接 LinkStart, 屠龙之术, 商业就是这样, What's Next｜科技早知道, 乱翻书, 疯投圈, 卫诗婕｜漫谈, 罗永浩的十字路口) |
| Video channels (YouTube) | 26 | Dwarkesh Patel, Latent Space, No Priors, BG2 Pod, All-In Podcast, Big Technology, 20VC, a16z, Sequoia Capital, Y Combinator, Stanford Online, Stanford HAI, Stanford GSB, MIT CSAIL, NVIDIA, CoRL, Unitree, Figure, Physical Intelligence, Boston Dynamics, 硅谷101, AI Engineer, Machine Learning Street Talk, Acquired, IEEE Spectrum; course playlist: Stanford CS153 Frontier Systems |
| Long-form writing (RSS) | 18 | Latent Space, Stratechery, Dwarkesh, Big Technology, Sequoia Stories, Import AI, Interconnects, SemiAnalysis, Clouded Judgement, Not Boring, ChinaTalk, One Useful Thing, ChinAI, Air Street Press, Lenny's Newsletter, Tomasz Tunguz, The Robot Report, a16z |
| Official company sources | 8 | OpenAI News, Google DeepMind blog, Google AI blog, NVIDIA blog and newsroom (RSS); Anthropic News and Engineering (no official RSS, list pages parsed); Dario Amodei's site darioamodei.com (essay list parsed, every essay kept); feeds the Companies view |
| Chinese tech media (RSS, keyword-filtered) | 7 | 钛媒体 TMTPost, 爱范儿 ifanr, 极客公园 GeekPark, 量子位 QbitAI, 界面 Jiemian, IT之家 ITHome, 少数派 sspai |
| Search leads | — | Google News, Bing News, Sogou WeChat search; leads only by default |
| Industry research | — | Eastmoney research reports (titles mentioning robotics, embodied AI, LLMs, compute) |
| Earnings calls | 11 | Motley Fool transcripts: NVIDIA, Microsoft, Alphabet, Meta, Amazon, Oracle, CoreWeave, Palantir, Tesla, WeRide, Pony.ai |

Transcripts are tried in order S1 → S6: feed transcript tag, official page, parent-episode match, YouTube captions, Chinese source search, local ASR. Items without a transcript are downgraded and their views marked as paraphrase.

## Development & tests

```bash
npm test          # equivalent to node --test test/*.test.mjs
```

Tests use `node:test` with no third-party dependencies: a fake context exposing only the four host
services, temporary directories for fixtures, covering direct mode, workspace scan, explicit
`projectKey`/`sessionId`, the three 404 error codes, corrupt-file warnings, missing `topics.json`,
`debates.json` and `companies.json` reading (present, missing, corrupt; in both hosts), debate- and company-summary signatures and staleness
(Chinese text, code-point order, and the deliberately stale example), page routing fallbacks (pages without data and the retired
method page land on Home), and unload deregistration. Further tests check that both
hosts use the same core: DSH's `index.js` loads `board-host.js` the way the Orca worker does and reads no briefing data
itself, and both return the same envelope and error codes for the same folder. `test/mcp.test.mjs` covers the core's
new routes (dates and ids never reach the file system), the MCP handshake and every tool (including `get_companies`: overview,
one company, `limit`, missing file), UI capability negotiation,
the setup message when no data folder is set, the `ui://` resource, the snapshot and config commands, and the Claude
Code and Codex plugin manifests.

To see the board as an MCP App in a normal browser, run the mock host:

```bash
BEYOND_TOKEN_DATA_DIR=<data> node dev/mcp-app-host.mjs   # open http://127.0.0.1:8765/ , add ?theme=dark for dark
```

It starts a real MCP server and plays the host side of MCP Apps: it answers `ui/initialize`, relays `tools/call`,
handles height and full screen, and lists every message on the right.

> Note: on Node 23, `node --test test/` (a bare directory positional) is treated as a module entry and
> fails with `MODULE_NOT_FOUND`, so the test script uses the glob form `node --test test/*.test.mjs`;
> `node --test` (auto-discovery) also works.

## Privacy

- The host half is **strictly read-only**: it only `readdir`/`readFile`s the data directory. It writes
  no files, opens no store, registers no agent tool, and injects no system prompt.
- **No model requests**: opening the board never reaches an LLM and never interrupts a running session.
- The MCP server is read-only too. Its tool results go to whichever model provider the client uses, as conversation
  content; they hold only summaries and views already in the published briefs, never transcripts. Only two commands
  write files, and only when you run them: `snapshot` writes the page and `config --data` writes the settings file.
- Example data is cleaned: no local paths, proxy addresses, account balances, or other private
  information; no transcript text is included (for copyright reasons).

## Versions

- **Unreleased**
  - New "Companies" page next to "Debates" in the top nav: reads `briefing/companies.json` and shows, per company, an AI summary, the two timelines "In its own words" / "What others say", and the mismatches; Home gains a four-cell company index. Without the file the entry is hidden.
  - The data core gains a `companies` route (optionally one company by `id`) and a `companies` field in the board envelope; DSH also registers `GET /api/beyond-token/companies`. The MCP server gains the read-only tool `get_companies`.
  - The "Method" page is gone: point types, block definitions, the six voices and source levels now sit behind "?" notes next to their labels and headings, and each issue's method and exclusions fold up at the end of that issue in the Briefs list. The old `method` route lands on Home.
- **0.4.0** (2026-12-10)
  - One data core: DSH's `index.js` no longer reads briefs itself; it turns workspaces, direct mode, `projectKey` and `sessionId` into an `env` for `board-host.js`, shared with Orca, with responses, error codes and HTTP statuses unchanged.
  - New host contract [docs/host-contract.md](docs/host-contract.md) (Chinese), stating what a new platform provides on the UI and data sides and every route and return shape of `api(name, ctx)`.
  - New zero-dependency stdio MCP server (`bin/beyond-token.mjs serve`) with 7 read-only tools; model-facing tools return Markdown with a `limit`, and with no data folder set they explain how to set one.
  - New Claude Code plugin (MCP server, the `beyond-token` skill and `/token-board`), run for real in Claude Code.
  - New Codex plugin (the same MCP server and skill), verified only up to Codex starting the server and completing the handshake; model tool calls are untested.
  - New `snapshot` command that packs the board and data into one HTML file with no network access, which opens in any browser as the full board.
  - New MCP Apps UI `ui://beyond-token/board.html`, following the host's theme, language and display mode, verified so far only in the browser mock host.
- **0.3.0** (2026-12-10)
  - New Orca plugin `orca-plugin/`: the plugin is a stable loader that loads the repository's `client.js` and the new
    shared core `board-host.js` at runtime, so changes to these two files need no reinstall; both folders are set in
    Settings with no default paths, and the panel shows a settings hint until they are filled in.
  - New debates: the upstream job maintains `briefing/debates.json` daily, grouping opposite judgments that different
    interviews gave on the same question in recent days; both the DSH and Orca hosts pass it through as the `debates`
    field of the board envelope.
  - Debates is now a page of its own beside Home, Briefs and Method, with one card per debate listing each side's claim
    and the checkpoint in one or two columns by width; the home page keeps a debate index whose rows jump to the debate.
  - The daily job writes AI summaries into `debates.json` (`summary`, `overview`); the board shows the crux, which side
    has stronger evidence, what to chase next and the checkpoint in a dialog, and itself sends no model request.
  - The board computes a signature from each debate's sides and, when it differs from the one stored with the summary,
    the dialog says the stances changed and the summary will be rewritten in the next daily run; Copy prompt stays as a fallback.
  - Reasoning gains `logic.argument`: one 120–320 character paragraph that writes out the causal argument in step order,
    shown under the numbered chain; older briefs without the key skip it.
  - The per-step limit of `logic.steps` is raised from 32 to 40 characters, and each step must state its causal link to the previous one.
  - Briefs may carry an optional `note` (editor's note), and `excluded` may be an array of `{ title, reason }` objects.
  - The README gains a Sources section listing the podcasts, video channels, long-form feeds, Chinese tech media,
    search leads, industry research and earnings calls the upstream pipeline collects from.
  - New mark "Token" (词元): one large square standing on a row of three small squares, defined once as `BOARD_MARK`
    in `client.js`; the masthead, the sidebar entry, `icon.svg` and the Orca panel icon draw the same path, and a test
    checks that the four agree.
  - Home overview table: the guest moves to the first line, the labels sit on one line, and sub-headings share the masthead typeface.
  - Home list: when an item has no show name, the source cell splits "Name (role)" into a name line and a role line
    instead of wrapping the whole bold string over three lines.
- **0.2.0** (2026-12-06)
  - `voice` now uses six industry-standard groups: model labs, Big Tech, AI-native companies, incumbents, investors, research & media
    (new values `native` / `incumbent`). The 0.1 valuation-based `startup` / `upstart` are retired; old briefs still load, folded into
    AI-native and shown as vague. The method page lists the six definitions.
  - Reader redesign: numbered logic steps on a thin line, the weakest step in red with its risk written under it; views as a kind column
    plus judgment, evidence as a label | text table, one source line and one limit line; prospects and risks as label | text rows sharing
    the label column of the summary and end rows.
  - Fixes: logic steps shared a class name with the toolbar button group and rendered one per line with orphan arrows; the method page
    went blank when `excluded` held `{ title, reason }` objects.
- **0.1.0** (2026-12-01) first public release.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 zhangqin.
