# Beyond-Token (Token之上)

A **read-only daily interview briefing board** for the DeepSeek Harness (DSH) desktop app.

It renders `briefing/data/*.brief.json` issues into a browsable board: one "Token之上" entry in the
left sidebar, and three views in the central pane —

- **Home**: masthead, the lead card of the latest issue, a "today's key judgments" overview, and three
  content-signal cards (focus / outlook / voice);
- **Briefs**: a date-grouped list pane plus a reader pane that walks through headline, summary,
  reasoning chain, main views, key prospects, risks, and the closing fact table;
- **Method**: annotation definitions (summary / reasoning / views / prospects / risks / editor
  inference) plus the selected issue's method note and exclusions.

The board **dual-reads**: an item with `headline` and `views` follows the schema 2 rules, otherwise it
falls back to the legacy (`thesis`/`chain`/`points`) path. Each item carries `signals` content tags
(`focus`, `outlook`, `voice`); the board renders these literal values and never makes judgments itself.

## Requirements

- DSH desktop `>=0.2.1-rc.4` (see `engines.dsh` in `package.json`).
- Client platform: web. The host half depends only on `connection`, `workspaceRegistry`, `sessions`,
  and `workingDirectory`.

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
`access_level`, and more. The host only validates the top-level `date` (string) and `items` (array); a
single corrupt file goes into `warnings` without sinking the board, and at most the latest 90 files are
read (filename descending).

Full field ranges, `signals` enums, hard rules, and style conventions: [docs/brief-schema.md](docs/brief-schema.md).

## Development & tests

```bash
npm test          # equivalent to node --test test/*.test.mjs
```

Tests use `node:test` with no third-party dependencies: a fake context exposing only the four host
services, temporary directories for fixtures, covering direct mode, workspace scan, explicit
`projectKey`/`sessionId`, the three 404 error codes, corrupt-file warnings, missing `topics.json`, and
unload deregistration.

> Note: on Node 23, `node --test test/` (a bare directory positional) is treated as a module entry and
> fails with `MODULE_NOT_FOUND`, so the test script uses the glob form `node --test test/*.test.mjs`;
> `node --test` (auto-discovery) also works.

## Privacy

- The host half is **strictly read-only**: it only `readdir`/`readFile`s the data directory. It writes
  no files, opens no store, registers no agent tool, and injects no system prompt.
- **No model requests**: opening the board never reaches an LLM and never interrupts a running session.
- Example data is cleaned: no local paths, proxy addresses, account balances, or other private
  information; no transcript text is included (for copyright reasons).

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 zhangqin.
