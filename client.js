/**
 * Browser half of Beyond-Token (Token之上), V0.2.
 *
 * One entry point: the left sidebar 「Token之上」 item that opens the read-only
 * daily briefing board in the central pane. The page speaks to the Host over
 * one exact Fetch route (GET /api/beyond-token/board); it never sends a model
 * request, never writes a file, and works while a Session is running.
 *
 * Four views: home (masthead + latest issue), briefs (date list + reader, each
 * issue closing with a folded method note), debates (one card per debate, one
 * or two columns by width), and companies (what four companies say about
 * themselves and what others say about them). Label definitions live in hover
 * notes beside the labels they explain.
 */
window.__ModuleLoader__.load({
  id: 'beyond-token',
  factory(require) {
    'use strict';

    const React = require('react');
    const h = React.createElement;

    /** Registration identity of this plugin. */
    const PLUGIN_ID = 'beyond-token';
    /** Locale namespace owned by this plugin. */
    const NS = 'beyond-token';
    /** Host route prefix. */
    const API = '/api/beyond-token';

    /**
     * 本地绝对路径转 file:// 链接：逐段 URL 编码，空格与中文都转义，斜杠保留。
     * @param {string} abs - absolute POSIX path.
     * @returns {string} the file URL.
     */
    function fileUrl(abs) {
      return `file://${String(abs).split('/').map((part) => encodeURIComponent(part)).join('/')}`;
    }

    /** 拼绝对路径：去掉目录尾斜杠再接文件名。 */
    function joinPath(dir, name) {
      return `${String(dir).replace(/\/+$/, '')}/${name}`;
    }

    /**
     * 议题交锋的总结提示词。看板不发模型请求，只把材料和要求整理成一段中文提示词，
     * 由主人粘贴给 Claude 或 Orca 里的对话。每一方都引用原条目：data/<date>.brief.json 加条目 id，
     * 网页版存在时再给 site/<date>.html#<id>；同时给绝对路径与 file:// 链接，路径来自宿主的 paths 字段。
     * @param {Array<object>} debates - debates.json 里要总结的议题。
     * @param {{ paths?: object|null, days?: Array<object>, updated?: string, windowDays?: number }} [context] - 宿主路径、简报与文件元数据。
     * @returns {string} the prompt text.
     */
    function debatePrompt(debates, context = {}) {
      const list = (Array.isArray(debates) ? debates : []).filter((one) => one && Array.isArray(one.sides));
      const paths = context.paths && typeof context.paths === 'object' ? context.paths : null;
      const days = Array.isArray(context.days) ? context.days : [];
      const siteDates = new Set(Array.isArray(paths?.siteDates) ? paths.siteDates : []);
      const blank = (value) => value === undefined || value === null || String(value).trim() === '';
      const many = list.length > 1;
      const lines = [];
      lines.push(many ? `# 议题交锋总结（${list.length} 个议题）` : `# 议题交锋总结：${list[0]?.title ?? ''}`);
      lines.push('');
      const meta = [
        blank(context.updated) ? null : `议题表更新于 ${context.updated}`,
        typeof context.windowDays === 'number' ? `窗口 ${context.windowDays} 天` : null,
      ].filter(Boolean).join('，');
      lines.push(`下面是每日访谈简报里${many ? '近期正在交锋的议题' : '一个正在交锋的议题'}${meta ? `（${meta}）` : ''}。每一方的说法都来自一条简报条目，条目原文在后面列出的本地文件里。`);
      lines.push('');
      lines.push('## 要求');
      const asks = [
        '先读每一方引用的原条目（JSON 文件里 id 相同的那一条，或网页版里同名锚点），不要只凭这里的一句话下结论。',
        '概括分歧的实质：各方在哪个前提、哪个判断或哪个时间尺度上不同，用一两句话说清，不要复述立场。',
        '判断哪一方的证据更硬：看原条目里的数字、案例、一手材料和论证链，说明理由；证据都不够硬时直说。',
        '给出下一步该追的材料：具体到人、公司、数据或事件，说明它能检验哪个分歧。',
        '对照「检验节点」，写明到时候看到什么结果算哪一方对。',
      ];
      if (many) asks.push('最后用一段话说明这些议题之间有没有共同的分歧根源。');
      asks.push('用中文写，每个议题一节，引用时注明人名和日期。');
      asks.forEach((ask, index) => lines.push(`${index + 1}. ${ask}`));
      list.forEach((one, index) => {
        lines.push('');
        lines.push(many ? `## 议题 ${index + 1}：${one.title ?? ''}` : `## 议题：${one.title ?? ''}`);
        if (!blank(one.question)) lines.push(`- 问题：${one.question}`);
        const status = one.status === 'cooling' ? '降温' : '活跃';
        const seen = [blank(one.first_seen) ? null : `首次出现 ${one.first_seen}`, blank(one.last_seen) ? null : `最近 ${one.last_seen}`].filter(Boolean).join('，');
        lines.push(`- 状态：${status}${seen ? `（${seen}）` : ''}`);
        lines.push('- 各方立场：');
        const stances = [];
        for (const side of one.sides) {
          if (!side || typeof side !== 'object') continue;
          const name = blank(side.stance) ? '未标立场' : String(side.stance);
          let group = stances.find((entry) => entry.name === name);
          if (!group) { group = { name, sides: [] }; stances.push(group); }
          group.sides.push(side);
        }
        for (const group of stances) {
          lines.push(`  - 立场「${group.name}」`);
          for (const side of group.sides) {
            lines.push(`    - ${side.who ?? ''}${blank(side.date) ? '' : `（${side.date}）`}：${side.claim ?? ''}`);
            if (blank(side.date) || blank(side.item)) continue;
            const item = days.find((day) => day.date === side.date)?.items?.find((entry) => entry.id === side.item);
            const title = item ? (item.headline || item.title_zh || item.title) : null;
            if (title) lines.push(`      原条目：${title}`);
            const rel = `data/${side.date}.brief.json`;
            lines.push(`      引用：${rel} 条目 ${side.item}`);
            if (paths && !blank(paths.dataDir)) {
              const abs = joinPath(paths.dataDir, `${side.date}.brief.json`);
              lines.push(`      路径：${abs}`);
              lines.push(`      链接：${fileUrl(abs)}`);
            }
            if (paths && !blank(paths.siteDir) && siteDates.has(side.date)) {
              const page = joinPath(paths.siteDir, `${side.date}.html`);
              lines.push(`      网页：${page}#${side.item}`);
              lines.push(`      网页链接：${fileUrl(page)}#${encodeURIComponent(side.item)}`);
            }
          }
        }
        if (!blank(one.check)) lines.push(`- 检验节点：${one.check}`);
      });
      if (paths) {
        lines.push('');
        lines.push('## 本地文件位置');
        if (!blank(paths.dataDir)) lines.push(`- 简报数据（*.brief.json）：${paths.dataDir}`);
        if (!blank(paths.briefingDir)) lines.push(`- 议题表：${joinPath(paths.briefingDir, 'debates.json')}`);
        if (!blank(paths.siteDir) && siteDates.size > 0) lines.push(`- 网页版：${paths.siteDir}`);
      }
      return lines.join('\n');
    }

    /** 按码点比较两个字符串：与 Python 的 sorted 一致，含中文和扩展区字符时也不随 UTF-16 代理对错位。 */
    function codePointCompare(a, b) {
      const x = Array.from(a);
      const y = Array.from(b);
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i += 1) {
        const d = x[i].codePointAt(0) - y[i].codePointAt(0);
        if (d !== 0) return d;
      }
      return x.length - y.length;
    }

    /**
     * 一个议题当前立场的签名：每条 side 写成 "date|item|who"，按码点字典序排序后用 "\n" 连接。
     * 日更任务写总结时把同样算出的签名记进 summary.signature；两者对不上，说明立场变了、总结还没重写。
     * @param {object} debate - debates.json 里的一个议题。
     * @returns {string} the signature.
     */
    function debateSignature(debate) {
      const sides = Array.isArray(debate?.sides) ? debate.sides : [];
      const text = (value) => (value === undefined || value === null ? '' : String(value));
      return sides
        .filter((side) => side && typeof side === 'object')
        .map((side) => `${text(side.date)}|${text(side.item)}|${text(side.who)}`)
        .sort(codePointCompare)
        .join('\n');
    }

    /**
     * 总览的签名：取 status 不是 cooling 的议题，按 id 码点字典序排序，每个写成 id + "\n" + summary.signature
     * （没有总结时为空串），议题之间用 "\n\n" 连接。任何一个活跃议题的总结重写、增删活跃议题，签名都会变。
     * @param {Array<object>} debates - debates.json 的 debates 数组。
     * @returns {string} the signature.
     */
    function overviewSignature(debates) {
      const list = (Array.isArray(debates) ? debates : []).filter((one) => one && typeof one === 'object' && one.status !== 'cooling');
      const text = (value) => (value === undefined || value === null ? '' : String(value));
      return list
        .map((one) => ({ id: text(one.id), sig: typeof one.summary?.signature === 'string' ? one.summary.signature : '' }))
        .sort((a, b) => codePointCompare(a.id, b.id))
        .map((one) => `${one.id}\n${one.sig}`)
        .join('\n\n');
    }

    /**
     * 整理一个议题的 AI 总结：只认字符串字段，next 收成字符串数组；四个正文字段都空时视为没有总结。
     * @param {object} debate - 一个议题。
     * @returns {{ summary: object|null, state: 'fresh'|'stale'|'missing' }} 总结与它的状态。
     */
    function debateSummary(debate) {
      const raw = debate?.summary;
      const str = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : '');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { summary: null, state: 'missing' };
      const next = (Array.isArray(raw.next) ? raw.next : [raw.next]).map(str).filter(Boolean);
      const summary = {
        updated: str(raw.updated), signature: typeof raw.signature === 'string' ? raw.signature : null,
        crux: str(raw.crux), stronger: str(raw.stronger), next, check: str(raw.check),
      };
      if (!summary.crux && !summary.stronger && next.length === 0 && !summary.check) return { summary: null, state: 'missing' };
      return { summary, state: summary.signature === debateSignature(debate) ? 'fresh' : 'stale' };
    }

    /**
     * 整理总览：text 为空视为没有；签名与当前活跃议题的总结对不上时为 stale。
     * @param {object|null} file - debates.json 的内容。
     * @returns {{ overview: object|null, state: 'fresh'|'stale'|'missing' }} 总览与它的状态。
     */
    function debateOverview(file) {
      const raw = file?.overview;
      if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string' || raw.text.trim() === '') return { overview: null, state: 'missing' };
      const overview = { updated: typeof raw.updated === 'string' ? raw.updated.trim() : '', text: raw.text.trim(), signature: typeof raw.signature === 'string' ? raw.signature : null };
      return { overview, state: overview.signature === overviewSignature(file?.debates) ? 'fresh' : 'stale' };
    }

    /**
     * 一家公司当前说法的签名：own 与 others 的每一条写成 "date|item-or-url|who"（有条目 id 用 id，没有用 url），
     * 按码点字典序排序后用 "\n" 连接。与 briefing/companies_sig.py 的 company_signature 同一规则；
     * 日更任务写总结时把签名记进 summary.signature，两者对不上说明有新说法、总结还没重写。
     * @param {object} company - companies.json 里的一家公司。
     * @returns {string} the signature.
     */
    function companySignature(company) {
      const text = (value) => (value === undefined || value === null ? '' : String(value));
      const rows = [
        ...(Array.isArray(company?.own) ? company.own : []),
        ...(Array.isArray(company?.others) ? company.others : []),
      ];
      return rows
        .filter((row) => row && typeof row === 'object')
        .map((row) => `${text(row.date)}|${text(row.item) !== '' ? text(row.item) : text(row.url)}|${text(row.who)}`)
        .sort(codePointCompare)
        .join('\n');
    }

    /**
     * 整理一家公司的 AI 总结：stance、shifts 只认非空字符串，watch 收成字符串数组；三项都空时视为没有总结。
     * @param {object} company - 一家公司。
     * @returns {{ summary: object|null, state: 'fresh'|'stale'|'missing' }} 总结与它的状态。
     */
    function companySummary(company) {
      const raw = company?.summary;
      const str = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : '');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { summary: null, state: 'missing' };
      const watch = (Array.isArray(raw.watch) ? raw.watch : [raw.watch]).map(str).filter(Boolean);
      const summary = {
        updated: str(raw.updated), signature: typeof raw.signature === 'string' ? raw.signature : null,
        stance: str(raw.stance), shifts: str(raw.shifts), watch,
      };
      if (!summary.stance && !summary.shifts && watch.length === 0) return { summary: null, state: 'missing' };
      return { summary, state: summary.signature === companySignature(company) ? 'fresh' : 'stale' };
    }

    /**
     * 实际显示哪一页。看板有四页：首页 home、简报 brief、议题交锋 debate、公司追踪 company；
     * 没有数据的页面无从显示，一律落回首页；已撤掉的口径页 method 和不认识的名字也落回首页。
     * @param {string} view - 请求的页面。
     * @param {{ days?: number, debates?: number, companies?: number }} counts - 简报期数、议题数、公司数。
     * @returns {'home'|'brief'|'debate'|'company'} the page to render.
     */
    function boardView(view, counts = {}) {
      const has = (n) => typeof n === 'number' && n > 0;
      if (view === 'brief') return has(counts.days) ? 'brief' : 'home';
      if (view === 'debate') return has(counts.debates) ? 'debate' : 'home';
      if (view === 'company') return has(counts.companies) ? 'company' : 'home';
      return 'home';
    }

    /**
     * Token之上 图记「词元」，全套只有这一个定义：底下一排三枚小方块是词元（Token），上面的大方块是建在它们之上的东西。
     * 图形排在 8×8 的模数上（一格 2.5）：大方块占 5 格，正好压住两枚词元，第三枚留在线外；词元占 2 格，间隔占 1 格。
     * 24×24 的单条 path，按填充画，颜色取 currentColor。页内刊头、DSH 左侧栏入口、
     * icon.svg 和 Orca 插件 orca-plugin.json 的面板图标都用这一条；改图形时四处一起改，
     * test/board.test.mjs 会核对四处是否一致。
     */
    const BOARD_MARK = 'M2 2h12.5v12.5H2z M2 17h5v5H2z M9.5 17h5v5h-5z M17 17h5v5h-5z';

    /**
     * 左侧栏入口的图标，与页内刊名前面的图形是同一条 path。
     * @param {{ size?: number }} props - icon props from the sidebar slot.
     * @returns {object} the svg element.
     */
    function BoardGlyph(props) {
      const size = typeof props?.size === 'number' ? props.size : 22;
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('path', { d: BOARD_MARK }),
      );
    }

    /* ---------- board page ---------- */

    const BOARD_CSS = `
.ib-root{
  --ib-fg:var(--dsw-alias-label-primary,CanvasText);
  --ib-fg2:var(--dsw-alias-label-secondary,color-mix(in srgb,CanvasText 68%,Canvas));
  --ib-bg:var(--dsw-alias-bg-base,Canvas);
  --ib-layer:var(--dsw-alias-bg-layer-1,color-mix(in srgb,CanvasText 4%,Canvas));
  --ib-layer2:var(--dsw-alias-bg-layer-2,color-mix(in srgb,CanvasText 9%,Canvas));
  --ib-line:var(--dsw-alias-border-l1,color-mix(in srgb,CanvasText 14%,Canvas));
  --ib-line2:var(--dsw-alias-border-l2,color-mix(in srgb,CanvasText 30%,Canvas));
  --ib-brand:var(--dsw-alias-brand-primary,Highlight);
  --ib-err:var(--dsw-alias-state-error-primary,#c0392b);
  --ib-tone:var(--ib-fg2);
  --ib-hover:color-mix(in srgb,var(--ib-fg) 5%,transparent);
  --ib-thumb:color-mix(in srgb,var(--ib-fg) 46%,transparent);
  --ib-serif:Georgia,"Songti SC","STSong","Source Han Serif SC","Noto Serif CJK SC",serif;
  container-type:inline-size;container-name:ib;
  display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;position:relative;
  color:var(--ib-fg);font-size:14px;line-height:1.6;text-align:left;
}
.ib-root *,.ib-root *::before,.ib-root *::after{box-sizing:border-box}
.ib-root button{font:inherit;color:inherit;background:transparent;border:0;margin:0;padding:0;cursor:pointer;text-align:inherit}
.ib-root a{color:inherit}
.ib-root :focus-visible{outline:2px solid var(--ib-brand);outline-offset:2px}
.ib-root .ib-shell{display:flex;flex-direction:column;flex:1;min-height:0;width:100%;max-width:1360px;margin:0 auto;
  padding-inline:clamp(14px,3cqi,48px);padding-block:clamp(12px,1.6cqi,22px) 0}

/* 标题行与工具行：合计两行，把高度留给内容 */
.ib-root .ib-top{display:flex;align-items:center;justify-content:space-between;gap:6px 16px}
.ib-root .ib-actions{display:flex;align-items:center;gap:10px;flex:none}
.ib-root .ib-loaded{display:none;font-size:12.5px;color:var(--ib-fg2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root .ib-btn{border:1px solid var(--ib-line2);border-radius:7px;padding:4px 12px;font-size:12.5px;line-height:1.6;white-space:nowrap}
.ib-root .ib-btn:hover{border-color:var(--ib-fg)}
.ib-root .ib-btn[disabled]{opacity:.5;cursor:default;border-color:var(--ib-line2)}

.ib-root .ib-bar{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;margin-top:10px;min-width:0}
.ib-root .ib-datenav{display:flex;align-items:center;gap:4px;flex:none}
.ib-root .ib-stepbtn{width:28px;height:28px;border:1px solid var(--ib-line2);border-radius:7px;text-align:center;font-size:15.5px;line-height:1}
.ib-root .ib-stepbtn:hover{border-color:var(--ib-fg)}
.ib-root .ib-stepbtn[disabled]{opacity:.35;cursor:default;border-color:var(--ib-line2)}
.ib-root .ib-datebtn{display:inline-flex;align-items:baseline;gap:7px;font-variant-numeric:tabular-nums}
.ib-root .ib-datebtn b{font-weight:600}
.ib-root .ib-datebtn span{color:var(--ib-fg2)}
.ib-root .ib-datetext{padding:5px 2px;font-size:12.5px;line-height:1.6}
.ib-root .ib-stat{font-size:12.5px;color:var(--ib-fg2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root .ib-chips{display:flex;gap:6px;min-width:0;overflow-x:auto;scrollbar-width:none;padding:2px}
.ib-root .ib-chips::-webkit-scrollbar{display:none}
.ib-root .ib-chip{display:inline-flex;align-items:center;gap:6px;flex:none;border:1px solid var(--ib-line2);border-radius:999px;padding:3px 11px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-chip:hover{color:var(--ib-fg);border-color:var(--ib-fg2)}
.ib-root .ib-chip[aria-pressed="true"]{background:var(--ib-fg);border-color:transparent;color:var(--ib-bg);font-weight:600}
.ib-root .ib-chip[data-tone="true"][aria-pressed="true"]{background:var(--ib-tone);color:#fff}
.ib-root .ib-chip[disabled]{opacity:.5;cursor:default}
.ib-root .ib-dot{flex:none;width:7px;height:7px;border-radius:50%;background:color-mix(in srgb,var(--ib-tone) 70%,var(--ib-fg))}
.ib-root .ib-chip[aria-pressed="true"] .ib-dot{background:currentColor}
.ib-root .ib-chip-n{font-weight:400;font-variant-numeric:tabular-nums;opacity:.8}

/* 日期面板：就地展开在工具行下方，不盖住内容 */
.ib-root .ib-daypanel{margin-top:10px;border:1px solid var(--ib-line);border-radius:10px;padding:6px 12px 12px;max-height:268px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-days{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:6px}
.ib-root .ib-month{grid-column:1 / -1;padding:6px 2px 0;font-size:11.5px;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-day{display:grid;grid-template-columns:auto 1fr auto;column-gap:7px;align-items:baseline;border:1px solid var(--ib-line);border-radius:7px;padding:6px 10px;font-size:13px;line-height:1.5;color:var(--ib-fg2)}
.ib-root .ib-day:hover{border-color:var(--ib-fg2);color:var(--ib-fg)}
.ib-root .ib-day[aria-current="date"]{border-color:var(--ib-fg);color:var(--ib-fg)}
.ib-root .ib-day-date{font-weight:600;color:var(--ib-fg);font-variant-numeric:tabular-nums}
.ib-root .ib-day-wd,.ib-root .ib-day-n{font-size:12.5px;font-variant-numeric:tabular-nums}
.ib-root .ib-day-lead{grid-column:1 / -1;margin-top:2px;font-size:12.5px;line-height:1.5;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}

.ib-root .ib-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:10px;border:1px solid var(--ib-err);border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.7;color:var(--ib-err)}
.ib-root .ib-notice{display:flex;gap:4px 14px;flex-wrap:wrap;margin-top:10px;border:1px solid var(--ib-line2);border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-notice b{font-weight:600;color:var(--ib-fg)}
.ib-root .ib-empty{padding:40px 4px;font-size:14px;line-height:1.9;color:var(--ib-fg2)}
.ib-root .ib-empty-msg{max-width:36em}
.ib-root .ib-empty .ib-btn{margin-top:12px;color:var(--ib-fg)}
.ib-root .ib-list .ib-empty{padding:20px 10px 20px 14px}

/*
 * 两栏共用一张网格：两个栏头是同一行轨上的两格，栏头下的横线天然同高；
 * 两个栏体在第二行，各自滚动，底边同为容器底。不依赖 subgrid。
 * 窄屏只有一列，data-pane 决定显示列表栏还是阅读栏。
 */
.ib-root .ib-panes{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);margin-top:10px;border-top:1px solid var(--ib-line2)}
.ib-root .ib-lhead,.ib-root .ib-rhead{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:42px;padding:6px 0;border-bottom:1px solid var(--ib-line);font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-list,.ib-root .ib-read{min-height:0;min-width:0;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-panes[data-pane="list"] > .ib-rhead,.ib-root .ib-panes[data-pane="list"] > .ib-read{display:none}
.ib-root .ib-panes[data-pane="read"] > .ib-lhead,.ib-root .ib-panes[data-pane="read"] > .ib-list{display:none}
.ib-root .ib-label{margin:0;font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-lhead .ib-label{display:flex;align-items:center;gap:7px;color:var(--ib-fg)}
.ib-root .ib-lhead-r{font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root .ib-pos{font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root .ib-pos b{font-weight:600;color:var(--ib-fg)}
.ib-root .ib-hint{display:none}
.ib-root .ib-step{display:flex;gap:6px;flex:none}
.ib-root .ib-step .ib-btn{padding:2px 10px}
.ib-root .ib-textbtn{font-size:12.5px;line-height:1.6;color:var(--ib-fg2);text-decoration:underline;text-decoration-color:var(--ib-line2);text-underline-offset:3px}
.ib-root .ib-textbtn:hover{color:var(--ib-fg);text-decoration-color:currentColor}
.ib-root .ib-back{color:var(--ib-fg);font-weight:600;text-decoration:none;white-space:nowrap}

/* 列表栏：行内不画横线，选中用左侧竖条，避免与阅读栏的行线出现「差一点」 */
.ib-root .ib-list{padding:8px 0 28px}
.ib-root .ib-row{display:grid;grid-template-columns:20px minmax(0,1fr);column-gap:8px;align-items:baseline;width:100%;padding:11px 10px 12px 11px;border-left:3px solid transparent;border-radius:0 8px 8px 0}
.ib-root .ib-row[data-ord="false"]{grid-template-columns:minmax(0,1fr)}
.ib-root .ib-row:hover{background:var(--ib-hover)}
.ib-root .ib-row[aria-current="true"]{border-left-color:var(--ib-fg)}
.ib-root .ib-ord{font-size:13px;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-row[aria-current="true"] .ib-ord{color:var(--ib-fg);font-weight:600}
.ib-root .ib-row-main{display:block;min-width:0}
.ib-root .ib-row-main > span{display:block}
.ib-root .ib-badge{display:inline-block;border:1px solid var(--ib-fg);border-radius:3px;padding:0 6px;font-size:11.5px;line-height:1.6;font-weight:600;letter-spacing:.04em}
.ib-root .ib-row-main > .ib-badge{display:inline-block;margin-bottom:5px}
.ib-root .ib-row-title{font-size:15.5px;line-height:1.5;font-weight:600;text-wrap:pretty;overflow-wrap:anywhere}
.ib-root .ib-row[aria-current="true"] .ib-row-title{font-weight:650}
.ib-root .ib-row-who{margin-top:2px;font-size:13px;line-height:1.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-root .ib-row-show{margin-top:3px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-root .ib-row-main > .ib-row-meta{display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;margin-top:7px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-tally{display:inline-flex;align-items:center;gap:4px;font-size:12.5px;color:var(--ib-fg2);font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root .ib-reused{border-bottom:1px dotted var(--ib-fg2);font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root .ib-level{font-weight:600;color:var(--ib-fg);white-space:nowrap}
.ib-root .ib-level[data-level="summary"],.ib-root .ib-level[data-level="title"]{font-weight:400;color:var(--ib-fg2)}
.ib-root .ib-rowtag{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap}
.ib-root .ib-leadnote{margin:4px 0 10px;padding:0 10px 0 14px;font-size:14px;line-height:1.8}
.ib-root .ib-leadnote .ib-label{margin-bottom:4px}
.ib-root .ib-leadnote p{margin:0 0 8px}

.ib-root .ib-thead{padding:8px 10px 10px 14px}
.ib-root .ib-thead p{margin:0;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
/* 日期组头：跨日滚动时吸在列表顶部，底色盖住从下面滚过的条目；不画横线，避免与阅读栏的行线出现「差一点」 */
.ib-root .ib-gdate{position:sticky;top:0;z-index:1;background:var(--ib-bg);display:flex;align-items:baseline;gap:4px 10px;padding:12px 10px 6px 14px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-gdate button{font-size:13px;font-weight:600;color:var(--ib-fg);font-variant-numeric:tabular-nums}
.ib-root .ib-gdate button:hover{text-decoration:underline;text-underline-offset:3px}
.ib-root .ib-gdate button[aria-current="date"]{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}

.ib-root .ib-legend{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 10px;align-items:baseline;margin:0}
.ib-root .ib-legend dd{margin:0}

/* 阅读栏。正文行长由 ib-read-in 限定：15.5px 字号下每行不超过 40 个汉字 */
.ib-root .ib-read{container-type:inline-size;container-name:ibd;padding:16px 0 44px;outline:0}
.ib-root .ib-read-in{max-width:43.5em}
.ib-root .ib-kicker{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-kdate{font-variant-numeric:tabular-nums}
.ib-root .ib-tag{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-tag:hover{color:var(--ib-fg);text-decoration:underline;text-underline-offset:3px}
.ib-root .ib-ititle{margin:8px 0 0;font-size:21px;line-height:1.42;font-weight:650;letter-spacing:.005em;text-wrap:pretty;overflow-wrap:anywhere}
.ib-root .ib-orig{margin-top:4px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);overflow-wrap:anywhere}
.ib-root .ib-thesis{margin:10px 0 0;font-size:15.5px;line-height:1.75;font-weight:600}
.ib-root .ib-thesis b,.ib-root .ib-item-sum b{font-weight:600;color:var(--ib-fg);margin-right:6px}
.ib-root .ib-who{margin-top:10px;font-size:14px;line-height:1.65;font-weight:600}
.ib-root .ib-show{font-size:13px;line-height:1.65;color:var(--ib-fg2)}
.ib-root .ib-act{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin-top:12px}
.ib-root .ib-links{display:flex;gap:8px;flex-wrap:wrap}
.ib-root .ib-link{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--ib-line2);border-radius:7px;padding:4px 12px;font-size:13px;line-height:1.6;text-decoration:none;white-space:nowrap}
.ib-root .ib-link:hover{border-color:var(--ib-fg)}
.ib-root .ib-link:first-child{background:var(--ib-fg);border-color:var(--ib-fg);color:var(--ib-bg);font-weight:600}
.ib-root .ib-facts{font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}

/* 标签在左、内容在右的行式表。标签与内容是同一行轨上的两格，行线同高 */
.ib-root .ib-ledger{display:grid;grid-template-columns:minmax(0,1fr);margin:0}
.ib-root .ib-ledger dt{padding-top:11px;border-top:1px solid var(--ib-line);font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-ledger dd{margin:0;padding:2px 0 12px;font-size:15.5px;line-height:1.85;overflow-wrap:anywhere}
.ib-root .ib-summary{margin-top:16px}
.ib-root .ib-summary dt:first-of-type,.ib-root .ib-summary dt:first-of-type + dd{border-top-color:var(--ib-line2)}
.ib-root .ib-access{display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;margin-bottom:2px}
.ib-root .ib-segs{list-style:none;margin:0;padding:0}
.ib-root .ib-segs li + li{margin-top:4px}
.ib-root .ib-seg-t{font-weight:600;margin-right:8px}
.ib-root .ib-seg-d{margin-right:10px;font-size:12.5px;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-time{font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root a.ib-time{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;text-decoration-color:var(--ib-line2)}
.ib-root a.ib-time:hover{text-decoration-color:currentColor}

.ib-root .ib-sec{margin-top:22px;padding-top:15px;border-top:1px solid var(--ib-line2)}
.ib-root .ib-sec-h{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin-bottom:8px}
.ib-root .ib-sec-h h3{margin:0;font-size:15.5px;line-height:1.6;font-weight:650;letter-spacing:.02em}
.ib-root .ib-sec-h .ib-textbtn{margin-left:auto}

/* 论证链：chain 整段原样显示，左对齐 */
.ib-root .ib-chain-p{margin:0;font-size:15.5px;line-height:1.85;overflow-wrap:anywhere}

.ib-root .ib-points{list-style:none;margin:0;padding:0}
.ib-root .ib-points > li{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:10px;align-items:baseline;padding:6px 0}
.ib-root .ib-pt{font-size:15.5px;line-height:1.8;overflow-wrap:anywhere}
.ib-root .ib-kind{display:inline-block;min-width:2.9em;border:1px solid var(--ib-fg);border-radius:3px;padding:0 5px;font-size:11.5px;line-height:1.55;font-weight:500;letter-spacing:.04em;text-align:center;white-space:nowrap;color:var(--ib-fg)}
.ib-root .ib-kind[data-w="solid"]{background:var(--ib-fg);color:var(--ib-bg);font-weight:600}
.ib-root .ib-kind[data-w="light"]{border-color:var(--ib-line2);color:var(--ib-fg2)}
.ib-root .ib-kind[data-w="dashed"]{border-style:dashed;border-color:var(--ib-fg2);color:var(--ib-fg2)}
.ib-root .ib-anchor{margin-left:8px;font-size:12.5px;color:var(--ib-fg2)}
.ib-root .ib-argbtn{grid-column:2;justify-self:start;display:inline-flex;align-items:center;gap:6px;margin-top:2px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-argbtn:hover{color:var(--ib-fg)}
.ib-root .ib-args{grid-column:2;display:grid;grid-template-columns:max-content minmax(0,1fr);gap:5px 12px;align-items:baseline;margin:6px 0 6px;padding:2px 0 2px 12px;border-left:2px solid var(--ib-line2)}
.ib-root .ib-args dt{font-size:12.5px;line-height:1.6;font-weight:600;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-args dd{margin:0;font-size:14px;line-height:1.8;overflow-wrap:anywhere}
.ib-root .ib-args dt[data-role="limit"]{color:var(--ib-fg)}
.ib-root .ib-chain-limit{margin:12px 0 0}
.ib-root .ib-chain-limit dd{font-size:15.5px;line-height:1.85}
.ib-root .ib-args dt[data-role="limit"]::before{content:"";display:inline-block;width:6px;height:6px;margin-right:5px;border:1.5px solid var(--ib-err);border-radius:50%;vertical-align:.08em}


/*
 * —— 第二轮新增：品牌区、全局导航、首页、公司追踪页 ——
 * 宿主浅色下 bg-base、bg-layer-1、bg-layer-2 同为 #fff，brand-primary 与 label-primary 同值，
 * 所以分区只靠线，品牌只靠字号、衬线刊头与一条粗线，不靠底色和强调色。
 */
.ib-root .ib-brandline{margin:0;display:flex;min-width:0;font:inherit}
.ib-root .ib-brand{display:inline-flex;align-items:center;gap:.36em;font-family:var(--ib-serif);font-size:17px;line-height:1.5;font-weight:700;letter-spacing:.01em;white-space:nowrap}
.ib-root button.ib-brand:hover .ib-wordmark{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-mark{flex:none;width:.78em;height:.78em}
.ib-root .ib-wordmark i{font-style:normal;margin-left:.06em}
.ib-root .ib-topl{display:flex;align-items:center;gap:4px 18px;flex-wrap:wrap;min-width:0}
.ib-root .ib-nav{display:flex;align-items:center;gap:2px}
.ib-root .ib-navbtn{padding:3px 9px 2px;border-bottom:2px solid transparent;font-size:13.5px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-navbtn:hover{color:var(--ib-fg)}
.ib-root .ib-navbtn[aria-current="page"]{border-bottom-color:var(--ib-fg);color:var(--ib-fg);font-weight:600}
.ib-root .ib-navbtn[disabled]{opacity:.5;cursor:default}
.ib-root .ib-nb{white-space:nowrap}

/* 首页：整页一个滚动区，刊名区随内容滚走，不占内页的高度 */
.ib-root .ib-home,.ib-root .ib-copage,.ib-root .ib-debpage{flex:1;min-height:0;overflow-y:auto;outline:0;padding-bottom:40px;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-copage,.ib-root .ib-debpage{margin-top:10px;border-top:1px solid var(--ib-line2)}
.ib-root .ib-debpage,.ib-root .ib-copage{padding-top:clamp(14px,1.8cqi,22px)}
.ib-root .ib-mast{padding:clamp(4px,1cqi,14px) 0 clamp(20px,2.6cqi,32px)}
.ib-root .ib-mast .ib-topl{align-items:baseline;column-gap:26px}
.ib-root .ib-mast .ib-brand{font-size:clamp(28px,3.4cqi,38px);line-height:1.25}
.ib-root .ib-claim{margin:10px 0 0;font-size:clamp(14.5px,1.5cqi,16.5px);line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-home > .ib-empty{padding:28px 0}

/* 概览：一张首选卡片；下面一节是近 7 天的内容卡片。卡片只用线框，宿主浅色下三档底色相同，不靠底色 */
.ib-root .ib-sech{display:flex;align-items:baseline;justify-content:space-between;gap:6px 20px;flex-wrap:wrap;margin-bottom:14px}
.ib-root .ib-sech h2{margin:0;font-family:var(--ib-serif);font-size:clamp(20px,2.2cqi,25px);line-height:1.4;font-weight:600;letter-spacing:.01em}
.ib-root .ib-sech p{display:flex;align-items:center;gap:4px 20px;flex-wrap:wrap;margin:0;font-size:13px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-legendline{display:inline-flex;gap:14px}
.ib-root .ib-legendline span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ib-root .ib-card{position:relative;display:flex;flex-direction:column;min-width:0;border:1px solid var(--ib-line2);border-radius:14px;padding:20px 24px 14px}
.ib-root .ib-card-q{display:flex;align-items:center;gap:9px;margin:0;font-family:var(--ib-serif);font-size:15.5px;line-height:1.6;font-weight:600}
.ib-root .ib-card-q::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--ib-fg)}
.ib-root .ib-card-h{display:flex;align-items:baseline;gap:2px 12px;flex-wrap:wrap;margin:2px 0 0;font-size:13px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-card-h b{font-family:var(--ib-serif);font-size:21px;line-height:1.45;font-weight:600;color:var(--ib-fg)}
.ib-root .ib-cards{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.ib-root .ib-leadcard{padding-bottom:22px}
.ib-root .ib-lead2{display:grid;grid-template-columns:minmax(0,1fr);gap:16px 48px;margin-top:8px}
.ib-root .ib-lead2-b .ib-summary{margin-top:0}
.ib-root .ib-lead2-b .ib-ledger dt:first-of-type{padding-top:2px;border-top:0}
.ib-root .ib-lead2-b .ib-ledger dd{padding-bottom:10px;font-size:14.5px;line-height:1.8}
/* 首选卡片右栏的主线：比推荐理由更重，读到这里就知道这一场主张什么 */
.ib-root .ib-lead2-b .ib-lead-thesis dd{padding-bottom:4px;font-size:15.5px;line-height:1.85;font-weight:600}
.ib-root .ib-leadcard .ib-leadnote{margin:8px 0 0;padding:0}

/* 轴线：分档的轴压在卡片底部，档名一行定高，并排卡片的轴线同高。每个方格是一条访谈，可点 */
.ib-root .ib-axis{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));flex:1;padding-top:18px}
.ib-root .ib-slot{display:flex;flex-direction:column;align-items:center;min-width:0}
.ib-root .ib-slot-marks{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px;width:100%;min-height:78px}
.ib-root .ib-sqs{display:flex;flex-wrap:wrap-reverse;justify-content:center;gap:4px;max-width:min(92px,calc(100% - 14px))}
.ib-root .ib-sq{flex:none;display:inline-block;width:15px;height:15px;border:1.5px solid transparent;border-radius:3px;background:color-mix(in srgb,var(--ib-fg) 50%,transparent)}
.ib-root .ib-sq[data-w="new"]{background:var(--ib-fg)}
.ib-root .ib-sq[data-clear="false"]{background:transparent;border-color:color-mix(in srgb,var(--ib-fg) 50%,transparent)}
.ib-root .ib-sq[data-w="new"][data-clear="false"]{border-color:var(--ib-fg)}
.ib-root button.ib-sq:hover,.ib-root button.ib-sq:focus-visible{outline:2px solid var(--ib-fg);outline-offset:2px}
.ib-root .ib-legendline .ib-sq{width:12px;height:12px}
.ib-root .ib-slot-tick{position:relative;width:100%;height:1px;margin-top:9px;background:var(--ib-line2)}
.ib-root .ib-slot:first-child .ib-slot-tick{background:linear-gradient(to right,transparent 50%,var(--ib-line2) 50%)}
.ib-root .ib-slot:last-child .ib-slot-tick{background:linear-gradient(to left,transparent 50%,var(--ib-line2) 50%)}
.ib-root .ib-slot-tick::after{content:"";position:absolute;left:50%;top:-2px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:color-mix(in srgb,var(--ib-fg) 28%,var(--ib-bg))}
.ib-root .ib-slot-label{height:34px;padding-top:9px;font-size:13px;line-height:1.5;color:var(--ib-fg2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root .ib-slot-label b{font-weight:inherit}
.ib-root .ib-slot[data-top="true"] .ib-slot-label{color:var(--ib-fg);font-weight:650}
/* 方格的浮层：在卡片之内，位置由脚本夹在卡片宽度里，不会被滚动区裁掉 */
.ib-root .ib-tip{position:absolute;z-index:2;display:grid;gap:3px;border:1px solid var(--ib-line2);border-radius:9px;padding:9px 12px 10px;background:var(--ib-layer2);color:var(--ib-fg2);font-size:12.5px;line-height:1.6;pointer-events:none;box-shadow:0 0 0 1px var(--ib-bg)}
.ib-root .ib-tip b{font-size:13.5px;line-height:1.5;font-weight:650;color:var(--ib-fg);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.ib-root .ib-tip i{font-style:normal;font-weight:600;color:var(--ib-fg)}
.ib-root .ib-week{margin-top:clamp(26px,3.2cqi,40px)}
/*
 * 议题交锋。首页只放议题索引（ib-dbidx）：一个议题一行，两列时同一行的两格等高，行线同高。
 * 议题交锋页（ib-debpage）放卡片：与首页三张内容卡片同一套细线框；每张四行用 subgrid 共用行轨，
 * 并排两张的问题线、立场线和检验节点线同高。列数随宽度变，见文末的容器查询。
 */
.ib-root .ib-dbidx{margin-top:clamp(22px,2.6cqi,32px)}
.ib-root .ib-cards + .ib-dbidx{padding-top:clamp(18px,2.2cqi,26px);border-top:1px solid var(--ib-line)}
.ib-root .ib-dbh{display:flex;align-items:baseline;justify-content:space-between;gap:4px 20px;flex-wrap:wrap;margin-bottom:12px}
.ib-root .ib-dbh h3,.ib-root .ib-ov-h{margin:0;font-family:var(--ib-serif);font-size:17.5px;line-height:1.5;font-weight:600;letter-spacing:0}
.ib-root .ib-dbh p{display:flex;align-items:baseline;gap:4px 16px;flex-wrap:wrap;margin:0;font-size:13px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-dbil{display:grid;grid-template-columns:minmax(0,1fr);column-gap:36px}
.ib-root .ib-dbi{display:flex;align-items:flex-start;gap:12px;min-width:0;padding:10px 0 11px;border-top:1px solid var(--ib-line)}
.ib-root .ib-dbi-go{display:block;flex:1;min-width:0;text-align:left}
.ib-root .ib-dbi .ib-db-sum{margin-top:1px}
.ib-root .ib-dbi-go b{display:block;font-size:15px;line-height:1.6;font-weight:650;overflow-wrap:anywhere}
.ib-root .ib-dbi-go span{display:block;margin-top:1px;font-size:13px;line-height:1.65;color:var(--ib-fg2);overflow-wrap:anywhere}
.ib-root .ib-dbi-go:hover b,.ib-root .ib-dbi-go:focus-visible b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-dbs{display:grid;grid-template-columns:minmax(0,1fr);column-gap:16px;row-gap:16px}
.ib-root .ib-dbs + .ib-dbs,.ib-root .ib-dbmore + .ib-dbs{margin-top:16px}
.ib-root .ib-db{display:grid;grid-row:span 4;grid-template-rows:subgrid;row-gap:0;min-width:0;border:1px solid var(--ib-line2);border-radius:14px;padding:16px 18px 0;outline-offset:3px}
.ib-root .ib-db[data-cool="true"]{border-style:dashed;opacity:.62}
.ib-root .ib-db[data-cool="true"]:hover,.ib-root .ib-db[data-cool="true"]:focus-within{opacity:1}
/* 题目折成两行时，圆点对着第一行，不落在两行中间 */
.ib-root .ib-db .ib-card-q{align-items:flex-start}
.ib-root .ib-db .ib-card-q::before{margin-top:.58em}
.ib-root .ib-db-q{margin:2px 0 0;padding-bottom:10px;font-size:13.5px;line-height:1.65;color:var(--ib-fg2)}
/* 各方：立场名与说法是同一张网格的两列，立场组用 display:contents，一张卡片里的立场名同宽。窄卡片只有一列，立场名在说法上面 */
.ib-root .ib-db-sides{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;padding:10px 0 12px;border-top:1px solid var(--ib-line)}
.ib-root .ib-db-st{display:contents}
.ib-root .ib-db-sn{font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-db-st + .ib-db-st > .ib-db-sn{margin-top:8px}
.ib-root .ib-db-st ul{display:grid;gap:2px;margin:2px 0 0;padding:0;list-style:none;min-width:0}
.ib-root .ib-db-side{display:block;width:100%;padding:1px 0;font-size:13.5px;line-height:1.65;text-align:left;color:var(--ib-fg)}
.ib-root .ib-db-side b{margin-right:8px;font-weight:600}
.ib-root .ib-db-side .ib-db-d{margin-left:8px;font-size:12.5px;color:var(--ib-fg2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root button.ib-db-side:hover b,.ib-root button.ib-db-side:focus-visible b{text-decoration:underline;text-underline-offset:3px}
.ib-root .ib-db-ck{margin:0;padding:9px 0 13px;border-top:1px solid var(--ib-line);font-size:13px;line-height:1.65;color:var(--ib-fg2)}
.ib-root .ib-db-ck b{margin-right:8px;font-weight:600;color:var(--ib-fg)}
.ib-root .ib-dbmore{display:flex;align-items:baseline;gap:8px 20px;flex-wrap:wrap;margin-top:14px}
.ib-root .ib-db-sumall{color:var(--ib-fg)}
.ib-root .ib-db-hd{display:flex;align-items:baseline;gap:4px 12px;min-width:0}
.ib-root .ib-db-hd .ib-card-q{flex:1;min-width:0}
.ib-root .ib-db-sum{flex:none;border:1px solid var(--ib-line2);border-radius:7px;padding:1px 10px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-db-sum:hover{border-color:var(--ib-fg);color:var(--ib-fg)}
/*
 * 总结弹窗：盖在看板之上，显示日更任务写进 debates.json 的 AI 总结；看板不发模型请求。
 * 题头一条线，正文一张标签网格（标签列同宽，标签与正文同一行轨，行线贯通），页脚一条线。
 * 弹窗自身是容器：够宽时标签在左，窄时标签在正文上面。
 */
.ib-root .ib-sum-mask{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:clamp(10px,3cqi,40px);background:color-mix(in srgb,var(--ib-bg) 72%,transparent)}
.ib-root .ib-sum{container-type:inline-size;container-name:ibsum;display:flex;flex-direction:column;width:min(820px,100%);max-height:100%;border:1px solid var(--ib-line2);border-radius:14px;padding:18px clamp(16px,3cqi,24px) 0;background:var(--ib-bg);outline:0;box-shadow:0 10px 40px color-mix(in srgb,var(--ib-fg) 14%,transparent)}
.ib-root .ib-sum-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px 20px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--ib-line2)}
.ib-root .ib-sum-ht{min-width:0;flex:1 1 18em}
.ib-root .ib-sum-kicker{display:block;font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-sum-top h3{margin:2px 0 0;font-family:var(--ib-serif);font-size:19px;line-height:1.5;font-weight:600;font-variant-numeric:lining-nums;overflow-wrap:anywhere;text-wrap:balance}
.ib-root .ib-sum-acts{display:flex;align-items:center;gap:16px;flex:none;padding-top:2px}
.ib-root .ib-sum-flag{display:flex;align-items:baseline;gap:8px;margin:12px 0 0;border:1px solid var(--ib-line2);border-radius:8px;padding:6px 12px;font-size:13px;line-height:1.6;color:var(--ib-fg)}
.ib-root .ib-sum-flag::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--ib-fg);transform:translateY(-1px)}
.ib-root .ib-sum-flag[data-state="missing"]::before{background:transparent;border:1.5px solid var(--ib-fg2)}
.ib-root .ib-sum-state{margin:10px 0 0;font-size:13px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-sum-state[data-state="copied"]{color:var(--ib-fg);font-weight:600}
.ib-root .ib-sum-text{flex:none;height:min(180px,24vh);width:100%;margin-top:8px;resize:vertical;border:1px solid var(--ib-line);border-radius:9px;padding:10px 12px;background:transparent;color:var(--ib-fg);font:12.5px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,"Noto Sans Mono CJK SC",monospace;white-space:pre-wrap;overflow-wrap:anywhere;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-sum-text:focus{outline:0;border-color:var(--ib-line2)}
/* 滚动条落在弹窗的右内边距里：右外边距伸出 --ib-sum-ext，右内边距扣掉实测的滚动条宽度 --ib-sbw，正文行线与题头、页脚的线右端对齐 */
.ib-root .ib-sum-body{--ib-sum-ext:clamp(12px,2.4cqi,18px);flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin-right:calc(-1 * var(--ib-sum-ext));padding:0 max(0px,calc(var(--ib-sum-ext) - var(--ib-sbw,0px))) 6px 0;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-sum-q{margin:0;padding:12px 0;font-size:13.5px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-sum-dl{display:grid;grid-template-columns:minmax(0,1fr);margin:0}
.ib-root .ib-sum-dl dt{padding-top:10px;border-top:1px solid var(--ib-line);font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-sum-dl dd{min-width:0;margin:0;padding:2px 0 11px;font-size:14.5px;line-height:1.8;overflow-wrap:anywhere;text-wrap:pretty}
.ib-root .ib-sum-body > .ib-sum-dl:first-child > :nth-child(-n+2){border-top:0}
.ib-root .ib-sum-dl p{margin:0}
.ib-root .ib-sum-dl .ib-sum-lead{font-weight:600}
.ib-root .ib-sum-next{margin:0;padding:0 0 0 1.3em}
.ib-root .ib-sum-next li{padding-left:2px}
.ib-root .ib-sum-next li + li{margin-top:4px}
.ib-root .ib-sum-next li::marker{color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-sum-sides{display:grid;gap:8px}
.ib-root .ib-sum-sn{font-size:12.5px;line-height:1.8;font-weight:600;color:var(--ib-fg2)}
.ib-root .ib-sum-st ul{margin:0;padding:0;list-style:none}
.ib-root .ib-sum-side{display:block;width:100%;font-size:14px;line-height:1.75;text-align:left;color:var(--ib-fg)}
.ib-root .ib-sum-side b{margin-right:8px;font-weight:600}
.ib-root .ib-sum-side .ib-db-d{margin-left:8px;font-size:12.5px;color:var(--ib-fg2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root button.ib-sum-side:hover b,.ib-root button.ib-sum-side:focus-visible b{text-decoration:underline;text-underline-offset:3px}
.ib-root .ib-sum-ov{margin:0;padding:14px 0 15px;font-size:15px;line-height:1.85;text-wrap:pretty}
.ib-root .ib-sum-sh{margin:0;padding:9px 0 2px;border-top:1px solid var(--ib-line2);font-size:12.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg2)}
.ib-root .ib-sum-ov + .ib-sum-sh{margin-top:0}
.ib-root .ib-sum-body > .ib-sum-sh:first-child{border-top:0;padding-top:12px}
.ib-root .ib-sum-list{margin:0;padding:0;list-style:none}
.ib-root .ib-sum-li{padding:11px 0 12px}
.ib-root .ib-sum-li + .ib-sum-li{border-top:1px solid var(--ib-line)}
.ib-root .ib-sum-lt{display:flex;align-items:baseline;gap:4px 8px;flex-wrap:wrap;width:100%;text-align:left}
.ib-root .ib-sum-lt i{flex:none;width:14px;font-style:normal;font-size:14px;line-height:1.6;color:var(--ib-fg2);text-align:center;font-variant-numeric:tabular-nums}
.ib-root .ib-sum-lt b{min-width:0;font-size:15px;line-height:1.6;font-weight:650;overflow-wrap:anywhere}
.ib-root .ib-sum-lt:hover b,.ib-root .ib-sum-lt:focus-visible b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-sum-tag{flex:none;border:1px solid var(--ib-line2);border-radius:5px;padding:0 6px;font-size:12px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-sum-tag[data-state="stale"]{border-color:var(--ib-fg2);color:var(--ib-fg)}
.ib-root .ib-sum-crux{margin:3px 0 0;padding-left:22px;font-size:14px;line-height:1.75;text-wrap:pretty}
.ib-root .ib-sum-x{margin-top:8px;padding-left:22px}
.ib-root .ib-sum-note{margin:0;padding:9px 0 12px;border-top:1px solid var(--ib-line2);font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
@container ibsum (min-width:560px){
  .ib-root .ib-sum-dl{grid-template-columns:7.5em minmax(0,1fr)}
  .ib-root .ib-sum-dl dt{padding:10px 16px 11px 0;line-height:calc(14.5px * 1.8)}
  .ib-root .ib-sum-dl dd{padding:10px 0 11px;border-top:1px solid var(--ib-line)}
  .ib-root .ib-sum-sides{grid-template-columns:fit-content(8em) minmax(0,1fr);column-gap:14px;row-gap:6px}
  .ib-root .ib-sum-st{display:contents}
  .ib-root .ib-sum-sn{line-height:calc(14px * 1.75)}
}
.ib-root .ib-overfoot{display:flex;align-items:baseline;gap:4px 24px;flex-wrap:wrap;margin:14px 0 0;font-size:13px;line-height:1.75;color:var(--ib-fg2)}
.ib-root .ib-overfoot b{margin-right:8px;font-weight:600;color:var(--ib-fg)}

/* 筛选与列表；右栏是近 7 天的研究线。右栏不画行线，避免与列表的日期线出现「差一点」 */
.ib-root .ib-below{display:grid;grid-template-columns:minmax(0,1fr);gap:36px 56px;margin-top:clamp(16px,2.6cqi,34px);padding-bottom:26px}
.ib-root .ib-filters{display:grid;gap:10px;padding:12px 0 16px;border-bottom:1px solid var(--ib-line2)}
.ib-root .ib-frow{display:flex;align-items:center;gap:8px 14px;min-width:0}
.ib-root .ib-flabel{flex:none;min-width:2.6em;font-size:13px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-seg,.ib-root .ib-fchips{display:flex;min-width:0;overflow-x:auto;scrollbar-width:none}
.ib-root .ib-seg::-webkit-scrollbar,.ib-root .ib-fchips::-webkit-scrollbar{display:none}
.ib-root .ib-seg{flex:none;align-items:center;gap:2px;height:36px;padding:0 3px;border-radius:999px;background:color-mix(in srgb,var(--ib-fg) 6%,transparent)}
.ib-root .ib-fchips{gap:6px;padding:2px}
.ib-root .ib-filters .ib-chip{padding:4px 14px;font-size:13.5px}
.ib-root .ib-seg .ib-chip{border-color:transparent;padding-block:3px;color:var(--ib-fg)}
.ib-root .ib-seg .ib-chip[aria-pressed="true"]{background:var(--ib-bg);border-color:var(--ib-line2);color:var(--ib-fg);font-weight:650}
.ib-root .ib-select{flex:none;max-width:44%;margin-left:auto;border:1px solid var(--ib-line2);border-radius:999px;height:36px;padding:0 12px;background:transparent;color:inherit;font:inherit;font-size:13.5px;line-height:1.6}
.ib-root .ib-select:hover{border-color:var(--ib-fg2)}
.ib-root .ib-fdate{display:flex;align-items:baseline;gap:12px;padding:24px 0 11px;border-bottom:1px solid var(--ib-line2);font-size:13px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-fdate h3{margin:0;font-family:var(--ib-serif);font-size:20px;line-height:1.4;font-weight:600;color:var(--ib-fg);font-variant-numeric:tabular-nums}
.ib-root .ib-fdate .ib-textbtn{margin-left:auto;font-size:13px;white-space:nowrap}
.ib-root .ib-item{display:grid;grid-template-columns:minmax(0,1fr);gap:2px 22px;width:100%;padding:17px 0 3px}
.ib-root .ib-item:hover .ib-item-title{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-item-src{font-size:14px;line-height:1.75;font-weight:650;overflow-wrap:anywhere}
.ib-root .ib-item-role{margin-left:8px;font-size:12.5px;line-height:1.6;font-weight:400;color:var(--ib-fg2)}
.ib-root .ib-item-main{display:block;min-width:0}
.ib-root .ib-item-main > span{display:block}
.ib-root .ib-item-title{font-size:16.5px;line-height:1.55;font-weight:650;overflow-wrap:anywhere}
.ib-root .ib-item-main > .ib-item-meta{display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;margin-top:6px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-item-meta .ib-badge{color:var(--ib-fg)}
.ib-root .ib-item-meta .ib-voice{font-weight:600;color:var(--ib-fg)}
.ib-root .ib-item-meta .ib-level{border:1px solid var(--ib-line2);border-radius:5px;padding:0 6px}
.ib-root .ib-item-sum{margin-top:6px;font-size:14px;line-height:1.7;color:var(--ib-fg2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.ib-root .ib-more{margin-top:24px}
.ib-root .ib-rail{padding-top:12px}
.ib-root .ib-rail-h{margin:0;font-size:15.5px;line-height:1.6;font-weight:650}
.ib-root .ib-rail-sub{margin:5px 0 0;font-size:13px;line-height:1.7;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-rail-list{display:grid;gap:10px;margin:16px 0 0;padding:0;list-style:none}
.ib-root .ib-rail-row{display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:0 12px;align-items:baseline;width:100%;padding:6px 0}
.ib-root .ib-rail-name{display:flex;align-items:center;gap:8px;font-size:14.5px;line-height:1.6}
.ib-root .ib-rail-n{display:flex;align-items:baseline;gap:10px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-rail-n b{font-size:16px;font-weight:650;color:var(--ib-fg)}
.ib-root .ib-rail-bar{grid-column:1 / -1;position:relative;height:3px;margin:8px 0;border-radius:2px;background:var(--ib-line2)}
.ib-root .ib-rail-bar i{position:absolute;left:0;top:0;height:3px;border-radius:2px;background:var(--ib-fg)}
.ib-root .ib-rail-bar u{position:absolute;top:-4px;width:2px;height:11px;margin-left:-1px;background:var(--ib-fg)}
.ib-root .ib-rail-src{grid-column:1 / -1;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root button.ib-rail-row:hover .ib-rail-name{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-rail-row[aria-pressed="true"] .ib-rail-name{font-weight:650}
.ib-root .ib-rail-row[aria-pressed="true"] .ib-rail-bar i{background:color-mix(in srgb,var(--ib-tone) 70%,var(--ib-fg))}
.ib-root .ib-rail-row[data-zero="true"] .ib-rail-name,.ib-root .ib-rail-row[data-zero="true"] .ib-rail-n b{font-weight:400;color:var(--ib-fg2)}

/*
 * 分栏的版面：左右两栏的每个分组都是同一张网格的直接子项（section 用 display:contents），
 * 组头落在同一条行轨上，组头的上线天然同高。窄屏只有一列，按文档顺序排。
 */
/* 首选：与阅读栏题头同一个组件，题目换成刊头字体 */
.ib-root .ib-ihead[data-home="true"] .ib-ititle{margin-top:6px;font-family:var(--ib-serif);font-size:clamp(21px,2.4cqi,26px);line-height:1.42;font-weight:700}
.ib-root .ib-ihead[data-home="true"] .ib-thesis{font-size:16px}
.ib-root .ib-ihead[data-home="true"] .ib-link:first-child{background:transparent;border-color:var(--ib-line2);color:inherit;font-weight:400}
.ib-root .ib-ihead[data-home="true"] .ib-link:first-child:hover{border-color:var(--ib-fg)}
.ib-root .ib-go{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--ib-fg);border-radius:7px;padding:4px 14px;background:var(--ib-fg);color:var(--ib-bg);font-size:13px;line-height:1.6;font-weight:600;white-space:nowrap}
.ib-root .ib-go:hover{opacity:.86}

/* 材料等级的图例（标签旁的说明浮层用） */
.ib-root .ib-cell{display:inline-flex;align-items:center;justify-content:center;width:30px;height:24px;border:1.5px solid var(--ib-fg);border-radius:3px;font-size:12px;line-height:1;font-weight:600;font-variant-numeric:tabular-nums}
.ib-root .ib-cell[data-level="full"]{background:var(--ib-fg);color:var(--ib-bg)}
.ib-root .ib-cell[data-level="summary"]{border-width:1px;border-color:var(--ib-fg2);color:var(--ib-fg2);font-weight:400}
.ib-root .ib-cell[data-level="title"],.ib-root .ib-cell[data-level="none"]{border:1px dashed var(--ib-fg2);color:var(--ib-fg2);font-weight:400}
.ib-root .ib-cell.ib-sw{width:12px;height:12px;border-radius:2px}
.ib-root .ib-levels{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:4px 28px;margin:10px 0 0;font-size:13.5px;line-height:1.6}
.ib-root .ib-levels > div{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.ib-root .ib-levels dt{display:flex;align-items:center;gap:8px;min-width:0;white-space:nowrap}
.ib-root .ib-levels dd{margin:0;font-variant-numeric:tabular-nums;white-space:nowrap}

.ib-root .ib-homefoot{display:flex;justify-content:space-between;gap:2px 18px;flex-wrap:wrap;padding-top:11px;border-top:1px solid var(--ib-line2);font-size:12.5px;line-height:1.7;color:var(--ib-fg2);overflow-wrap:anywhere}

.ib-root .ib-zero{max-width:38em;padding:20px 10px 20px 14px}

@media (prefers-reduced-motion:reduce){
  .ib-root *,.ib-root *::before,.ib-root *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}

@container ib (min-width:600px){
  .ib-root .ib-loaded{display:inline}
}
@container ib (max-width:599px){
  .ib-root .ib-bar{flex-wrap:wrap}
  .ib-root .ib-chips{flex-basis:100%}
}
/* 宽屏：两栏并排，列表栏约占三分之一 */
@container ib (min-width:900px){
  .ib-root .ib-panes{grid-template-columns:minmax(300px,.5fr) minmax(0,1fr)}
  .ib-root .ib-panes[data-pane] > .ib-lhead{display:flex;grid-column:1;grid-row:1;padding-right:16px}
  .ib-root .ib-panes[data-pane] > .ib-list{display:block;grid-column:1;grid-row:2;padding-right:10px}
  .ib-root .ib-panes[data-pane] > .ib-rhead{display:flex;grid-column:2;grid-row:1;padding-left:28px;border-left:1px solid var(--ib-line)}
  .ib-root .ib-panes[data-pane] > .ib-read{display:block;grid-column:2;grid-row:2;padding-left:28px;padding-right:10px;border-left:1px solid var(--ib-line)}
  .ib-root .ib-panes[data-solo="true"] > .ib-lhead,.ib-root .ib-panes[data-solo="true"] > .ib-list{grid-column:1 / -1}
  .ib-root .ib-back{display:none}
  .ib-root .ib-hint{display:inline}
}
@container ib (max-width:899px){
  .ib-root .ib-row-title{font-size:15.5px}
  .ib-root .ib-read{padding-top:12px}
}
@container ibd (min-width:540px){
  .ib-root .ib-ledger{grid-template-columns:132px minmax(0,1fr)}
  .ib-root .ib-ledger dt{padding:14px 18px 12px 0;line-height:1.85}
  .ib-root .ib-ledger dd{padding:11px 0 12px;border-top:1px solid var(--ib-line)}
}
/* 首页的概览卡片、列表与右栏 */
@container ib (min-width:600px){
  .ib-root .ib-item{grid-template-columns:148px minmax(0,1fr)}
  .ib-root .ib-item-role{display:block;margin:1px 0 0}
  /* 滚过筛选条之后，三行筛选留在列表上方；底色用页面底色，盖住从下面滚过的条目 */
  .ib-root .ib-filters{position:sticky;top:0;z-index:3;background:var(--ib-bg)}
  .ib-root .ib-home{scroll-padding-top:176px}
}
@container ib (min-width:600px) and (max-width:1079px){
  .ib-root .ib-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ib-root .ib-cards[data-n="3"] > .ib-card:last-child{grid-column:1 / -1}
}
/*
 * 议题交锋随宽度变的四档：
 *   不足 520：一列，立场名在说法上面；
 *   520 起：一列，卡片够宽，立场名与说法左右并排；
 *   660 起：两列并排，卡片变窄，立场名回到说法上面；首页的议题索引也排成两列；
 *   940 起：两列并排，立场名与说法左右并排。
 */
@container ib (min-width:520px){
  .ib-root .ib-db-sides{grid-template-columns:fit-content(9em) minmax(0,1fr);column-gap:14px;row-gap:8px}
  .ib-root .ib-db-st + .ib-db-st > .ib-db-sn{margin-top:0}
  .ib-root .ib-db-sn{padding-top:1px;line-height:1.75}
  .ib-root .ib-db-st ul{margin-top:0}
}
@container ib (min-width:660px){
  .ib-root .ib-dbil{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ib-root .ib-dbs{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px;row-gap:12px}
  .ib-root .ib-db{padding-inline:16px}
  .ib-root .ib-db-sides{grid-template-columns:minmax(0,1fr);row-gap:0}
  .ib-root .ib-db-st + .ib-db-st > .ib-db-sn{margin-top:8px}
  .ib-root .ib-db-sn{padding-top:0;line-height:1.6}
  .ib-root .ib-db-st ul{margin-top:2px}
}
@container ib (min-width:940px){
  .ib-root .ib-dbs{column-gap:16px;row-gap:16px}
  .ib-root .ib-db{padding-inline:22px}
  .ib-root .ib-db-sides{grid-template-columns:fit-content(9em) minmax(0,1fr);column-gap:14px;row-gap:8px}
  .ib-root .ib-db-st + .ib-db-st > .ib-db-sn{margin-top:0}
  .ib-root .ib-db-sn{padding-top:1px;line-height:1.75}
  .ib-root .ib-db-st ul{margin-top:0}
}
@container ib (min-width:900px){
  .ib-root .ib-lead2{grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)}
  .ib-root .ib-lead2[data-solo="true"]{grid-template-columns:minmax(0,1fr)}
}
@container ib (min-width:1080px){
  .ib-root .ib-cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.45fr)}
  .ib-root .ib-cards[data-n="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ib-root .ib-cards[data-n="1"]{grid-template-columns:minmax(0,1fr)}
  .ib-root .ib-below{grid-template-columns:minmax(0,1fr) minmax(250px,300px)}
  /* 右栏与筛选条一起留住：并排时才固定，排到列表下面时不固定 */
  .ib-root .ib-rail{position:sticky;top:0;align-self:start}
}
@container ib (max-width:899px){
  .ib-root .ib-mast .ib-topl{row-gap:2px}
  .ib-root .ib-card{padding-inline:18px}
}
@container ib (max-width:599px){
  .ib-root .ib-topl{column-gap:8px}
  .ib-root .ib-navbtn{padding-inline:7px}
  .ib-root .ib-mast{position:relative}
  .ib-root .ib-mast .ib-topl{flex-direction:column;align-items:flex-start}
  .ib-root .ib-mast .ib-nav{margin-left:-7px}
  .ib-root .ib-mast .ib-actions{position:absolute;right:0;top:4px}
  .ib-root .ib-frow{flex-wrap:wrap}
  .ib-root .ib-seg{flex:0 1 auto}
  .ib-root .ib-select{max-width:100%;margin-left:0}
  .ib-root .ib-fdate{flex-wrap:wrap}
}

/* —— schema 2 新区块 —— */
.ib-root .ib-muted{color:var(--ib-fg2)}
.ib-root .ib-sum2 .ib-core{margin:0;font-size:15.5px;line-height:1.8}
.ib-root .ib-sum2 .ib-core b{font-weight:650}
.ib-root .ib-bullets{list-style:none;margin:8px 0 0;padding:0}
.ib-root .ib-bullets li{position:relative;padding-left:14px;font-size:14px;line-height:1.8;color:var(--ib-fg2)}
.ib-root .ib-bullets li::before{content:"";position:absolute;left:2px;top:.8em;width:5px;height:5px;border-radius:50%;background:var(--ib-fg)}
.ib-root .ib-bullets b{color:var(--ib-fg);font-weight:600}
/* 只给读屏用的文字 */
.ib-root .ib-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ib-root .ib-sec-note{font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
/* 论述逻辑：编号竖排，编号之间一条细线；最弱一环编号与标签用红色，挂钩的风险写在这一环下面 */
.ib-root .ib-lchain{list-style:none;margin:4px 0 0;padding:0}
.ib-root .ib-lstep{position:relative;display:grid;grid-template-columns:22px minmax(0,1fr);column-gap:12px;padding-bottom:12px;outline-offset:4px}
.ib-root .ib-lstep:last-child{padding-bottom:0}
.ib-root .ib-lstep:not(:last-child)::before{content:"";position:absolute;left:10.5px;top:27px;bottom:3px;width:1px;background:var(--ib-line2)}
.ib-root .ib-lnum{width:22px;height:22px;margin-top:3px;border:1px solid var(--ib-line2);border-radius:50%;font-size:12px;line-height:20px;font-weight:600;text-align:center;font-variant-numeric:tabular-nums;color:var(--ib-fg2)}
.ib-root .ib-lstep[data-weak] .ib-lnum{border-color:var(--ib-err);color:var(--ib-err)}
.ib-root .ib-ltext{margin:0;font-size:15.5px;line-height:1.8;overflow-wrap:anywhere}
.ib-root .ib-wtag{display:inline-block;margin-left:8px;padding:0 5px;border:1px solid var(--ib-err);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-err);white-space:nowrap;vertical-align:.12em}
.ib-root .ib-lwhy{margin:3px 0 0;font-size:13.5px;line-height:1.8;color:var(--ib-fg2);overflow-wrap:anywhere}
.ib-root .ib-lwhy b{margin-right:8px;font-weight:600;color:var(--ib-fg)}
/* 论证：链下方一段话，按环的顺序把因果写完整；与链之间一条细线 */
.ib-root .ib-larg{margin:14px 0 0;padding-top:11px;border-top:1px solid var(--ib-line)}
.ib-root .ib-lchain + .ib-larg{margin-top:14px}
.ib-root .ib-sec-h + .ib-larg{margin-top:0;padding-top:0;border-top:0}
.ib-root .ib-larg-h{margin:0 0 4px;font-size:13px;line-height:1.6;font-weight:650;color:var(--ib-fg2);letter-spacing:.03em}
.ib-root .ib-larg-p{margin:0;font-size:15.5px;line-height:1.85;overflow-wrap:anywhere;text-align:justify;text-justify:inter-character}
/* 主要观点：类型标签一列，判断句与证据一列；条与条之间一条细线 */
.ib-root .ib-vgrid{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:14px}
.ib-root .ib-vgroup-h{grid-column:1 / -1;margin:14px 0 0;padding:2px 0 4px;font-size:13px;line-height:1.6;font-weight:650;color:var(--ib-fg2);letter-spacing:.03em}
.ib-root .ib-vgroup-h[data-first]{margin-top:0}
.ib-root .ib-vrow{grid-column:1 / -1;display:grid;grid-template-columns:subgrid;padding:10px 0 11px;border-top:1px solid var(--ib-line)}
.ib-root .ib-vkind{padding-top:4px;line-height:1}
.ib-root .ib-vclaim{margin:0;font-size:15.5px;line-height:1.75;overflow-wrap:anywhere}
.ib-root .ib-vclaim b{font-weight:650}
.ib-root .ib-asr{display:inline-block;margin-left:8px;padding:0 5px;border:1px solid var(--ib-line2);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap;vertical-align:.1em}
.ib-root .ib-ev{display:grid;grid-template-columns:5.5em minmax(0,1fr);gap:3px 12px;margin:6px 0 0;font-size:13.5px;line-height:1.75}
.ib-root .ib-ev dt{font-weight:600;color:var(--ib-fg);overflow-wrap:anywhere}
.ib-root .ib-ev dd{margin:0;color:var(--ib-fg2);overflow-wrap:anywhere}
.ib-root .ib-vsrc,.ib-root .ib-vlimit{margin:6px 0 0;font-size:12.5px;line-height:1.7;color:var(--ib-fg2);overflow-wrap:anywhere}
.ib-root .ib-vlimit{font-size:13.5px;color:var(--ib-fg)}
.ib-root .ib-vsrc i,.ib-root .ib-vlimit i{font-style:normal;font-weight:600;margin-right:8px;color:var(--ib-fg2)}
.ib-root .ib-infer{display:inline-block;margin-left:7px;padding:0 5px;border:1px dashed var(--ib-fg2);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap;vertical-align:.1em}
/* 关键展望与风险：左列标签、右列正文，行间细线；标签列与摘要、条末行表同宽 */
.ib-root .ib-pair{display:grid;grid-template-columns:minmax(0,1fr);margin:0}
.ib-root .ib-pair > dt{padding-top:10px;border-top:1px solid var(--ib-line);font-size:14px;line-height:1.75;font-weight:650}
.ib-root .ib-pair > dd{margin:0;padding:2px 0 11px}
.ib-root .ib-pj{margin:0;font-size:15.5px;line-height:1.8;overflow-wrap:anywhere}
.ib-root .ib-pair .ib-ev{margin-top:4px}
.ib-root .ib-tie{display:inline-block;padding:0 6px;border:1px solid var(--ib-err);border-radius:3px;font-size:12px;line-height:1.7;color:var(--ib-err);white-space:nowrap}
.ib-root .ib-tojump{font-size:14px;line-height:1.8;color:var(--ib-fg2)}
.ib-root .ib-tojump .ib-wtag{margin:0 8px 0 0}
.ib-root .ib-tojump:hover{color:var(--ib-fg);text-decoration:underline;text-underline-offset:3px}
.ib-root .ib-tie-s{margin-left:8px;font-size:11px;line-height:1.6;vertical-align:.1em}
@container ibd (min-width:540px){
  .ib-root .ib-pair{grid-template-columns:132px minmax(0,1fr)}
  .ib-root .ib-pair > dt{padding:11px 18px 11px 0}
  .ib-root .ib-pair > dd{padding:10px 0 11px;border-top:1px solid var(--ib-line)}
}
/* 条末行表 */
.ib-root .ib-ents{display:flex;flex-wrap:wrap;gap:4px 14px}
.ib-root .ib-ent i{font-style:normal;color:var(--ib-fg2);font-size:12.5px;margin-left:4px}
.ib-root .ib-research p{margin:0 0 4px}
.ib-root .ib-mat-text{margin-left:8px}
/* 今日核心判断一览：窄屏每条一块堆叠 */
.ib-root .ib-ovsec{margin-top:18px}
.ib-root .ib-ov-h{margin-bottom:10px}
.ib-root .ib-ov{border-top:1px solid var(--ib-line2)}
.ib-root .ib-ov-r{border-bottom:1px solid var(--ib-line);padding:12px 0}
.ib-root .ib-ov-head{display:none}
.ib-root .ib-ov-r > div{min-width:0}
.ib-root .ib-ov-no{float:left;margin-right:8px;font-weight:650}
.ib-root .ib-ov-link{color:var(--ib-brand);font-weight:650}
.ib-root .ib-ov-src b{margin-right:8px}
.ib-root .ib-ov-src span{color:var(--ib-fg2);font-size:12.5px;margin-right:8px}
.ib-root .ib-ov-src .ib-badge{display:inline-block;margin-right:0;color:var(--ib-fg)}
.ib-root .ib-ov-j{margin-top:4px}
.ib-root .ib-ov-jbtn{display:block;width:100%;text-align:left}
.ib-root .ib-ov-jbtn:hover b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-ov-jbtn b{display:block;font-size:15px;line-height:1.6;font-weight:650}
.ib-root .ib-ov-jbtn span{display:block;margin-top:2px;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-ov-p{margin-top:6px;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-ov-p b{color:var(--ib-fg);font-weight:600}
.ib-root .ib-ov-m{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin-top:6px}
.ib-root .ib-ov-m .ib-level{margin-right:4px}
.ib-root .ib-sigtag{display:inline-block;padding:0 6px;border:1px solid var(--ib-line);border-radius:3px;font-size:11.5px;line-height:1.7;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-sig-infer{border-style:dashed}
/* 900 以上：一览表五栏同一张网格，行 display:contents 共用行轨，行线贯通（不嵌套 subgrid） */
@container ib (min-width:900px){
  .ib-root .ib-ov{display:grid;grid-template-columns:2.6em minmax(8em,.7fr) minmax(0,2fr) minmax(0,1.35fr) 10.5em;column-gap:0}
  .ib-root .ib-ov-r{display:contents}
  .ib-root .ib-ov-r > div{border-bottom:1px solid var(--ib-line);padding:12px 20px 12px 0;margin:0}
  .ib-root .ib-ov-r > div:last-child{padding-right:0}
  .ib-root .ib-ov-head{display:contents}
  .ib-root .ib-ov-head > div{padding:8px 20px 8px 0;font-size:12px;font-weight:650;color:var(--ib-fg2);letter-spacing:.04em;border-bottom:1px solid var(--ib-line2)}
  .ib-root .ib-ov-no{float:none;margin:0}
  .ib-root .ib-ov-src span{display:block;margin-top:2px}
  .ib-root .ib-ov-src .ib-badge{display:inline-block;margin-top:5px}
  .ib-root .ib-ov-j{margin-top:0}
  .ib-root .ib-ov-m{align-content:start;margin-top:0}
  .ib-root .ib-ov-m .ib-level{flex-basis:100%;margin-right:0}
}
@container ib (min-width:1080px){
  .ib-root .ib-ov-r > div,.ib-root .ib-ov-head > div{padding-right:26px}
  .ib-root .ib-ov-r > div:last-child,.ib-root .ib-ov-head > div:last-child{padding-right:0}
  .ib-root .ib-ov{grid-template-columns:2.6em minmax(8em,.7fr) minmax(0,2fr) minmax(0,1.35fr) 14.5em}
}
/* 具身智能线索：当日分组末尾，默认收起 */
.ib-root .ib-leads{margin:10px 0 4px;border:1px solid var(--ib-line);border-radius:8px;padding:8px 14px}
.ib-root .ib-leads summary{cursor:pointer;font-size:13px;font-weight:650;color:var(--ib-fg2)}
.ib-root .ib-leads-sub{margin:8px 0 6px;font-size:12.5px;color:var(--ib-fg2)}
.ib-root .ib-leadlist{list-style:none;margin:0;padding:0}
.ib-root .ib-leadlist li{padding:8px 0;border-top:1px solid var(--ib-line)}
.ib-root .ib-lead-h{display:flex;align-items:baseline;gap:10px;font-size:12.5px;color:var(--ib-fg2)}
.ib-root .ib-lead-h b{color:var(--ib-fg);font-weight:600}
.ib-root .ib-lead-title{display:block;margin-top:2px;font-size:14px;font-weight:600}
.ib-root .ib-leadlist p{margin:2px 0 0;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-lead-fol{font-size:12.5px}

/*
 * 标签和标题旁的「?」与它的说明浮层。浮层挂在 .ib-root 下、绝对定位，位置由脚本夹在看板宽度之内，
 * 不被列表栏、阅读栏的滚动区裁掉；只悬停时不接指针，钉住后可以滚动、选字。
 */
.ib-root .ib-help{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;margin-left:6px;padding:0;border:1px solid var(--ib-line2);border-radius:50%;font-size:10.5px;line-height:1;font-weight:650;letter-spacing:0;color:var(--ib-fg2);vertical-align:.12em;cursor:help}
.ib-root .ib-help:hover,.ib-root .ib-help[aria-expanded="true"]{border-color:var(--ib-fg);color:var(--ib-fg)}
.ib-root .ib-sec-h .ib-help{margin-left:-4px}
.ib-root .ib-help-pop{position:absolute;z-index:8;display:grid;gap:7px;box-sizing:border-box;max-height:min(62vh,460px);overflow-y:auto;border:1px solid var(--ib-line2);border-radius:10px;padding:11px 14px 12px;background:var(--ib-layer2);color:var(--ib-fg2);font-size:12.5px;line-height:1.7;pointer-events:none;box-shadow:0 0 0 1px var(--ib-bg);scrollbar-width:thin;overflow-wrap:anywhere}
.ib-root .ib-help-pop[data-pinned="true"]{pointer-events:auto}
.ib-root .ib-help-pop > b{font-size:13.5px;line-height:1.5;font-weight:650;color:var(--ib-fg)}
.ib-root .ib-help-pop p{margin:0}
.ib-root .ib-help-pop h5{margin:3px 0 0;font-size:12.5px;line-height:1.6;font-weight:650;color:var(--ib-fg)}
.ib-root .ib-help-pop .ib-legend{gap:5px 10px;font-size:12.5px;line-height:1.65}
.ib-root .ib-help-pop .ib-legend dt{font-weight:600;color:var(--ib-fg);white-space:nowrap}
.ib-root .ib-help-pop .ib-levels{grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 18px;margin:0;font-size:12.5px;color:var(--ib-fg)}
.ib-root .ib-help-foot{font-size:12px}

/* 每期末尾的「检索方法与排除项」：与具身智能线索同一种折叠框；标签与正文同一行轨，两边的行线同高 */
.ib-root .ib-mfold{margin-top:6px}
.ib-root .ib-mfold summary{font-variant-numeric:tabular-nums}
.ib-root .ib-mf{display:grid;grid-template-columns:5.6em minmax(0,1fr);column-gap:12px;margin:8px 0 2px;font-size:13px;line-height:1.7}
.ib-root .ib-mf dt,.ib-root .ib-mf dd{margin:0;padding:6px 0;border-top:1px solid var(--ib-line)}
.ib-root .ib-mf dt{font-weight:600;color:var(--ib-fg)}
.ib-root .ib-mf dd{min-width:0;color:var(--ib-fg2);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.ib-root .ib-mf-list{margin:0;padding:0;list-style:none}
.ib-root .ib-mf-list li + li{margin-top:4px}
.ib-root .ib-mf-list b{font-weight:600;color:var(--ib-fg)}

/*
 * 公司追踪页：公司切换 → AI 总结卡片 → 两栏时间线 → 对不上的地方。
 * 两栏在同一张网格里，每栏占两条行轨（栏头、栏体）并用 subgrid 共用，栏头下线与栏底同高；
 * 时间线本身不逐行对应。窄时一栏，栏头仍在栏体上面。
 */
.ib-root .ib-co-pick{width:max-content;max-width:100%;margin-bottom:16px}
.ib-root .ib-co-pick .ib-chip{padding:4px 14px;font-size:13.5px}
.ib-root .ib-co-sum{padding:16px 22px 8px}
.ib-root .ib-co-sumh{display:flex;align-items:baseline;justify-content:space-between;gap:2px 16px;flex-wrap:wrap;padding-bottom:6px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-co-sum .ib-sum-flag{margin:4px 0 8px}
.ib-root .ib-co-sum .ib-sum-dl dd{font-size:14.5px}
.ib-root .ib-co-stance{font-size:15.5px;line-height:1.8;font-weight:600}
.ib-root .ib-co-cols{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(4,auto);column-gap:16px;margin-top:16px}
.ib-root .ib-co-col{display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:0;min-width:0;border:1px solid var(--ib-line2);border-radius:14px;padding:14px 18px 0}
.ib-root .ib-co-col + .ib-co-col{margin-top:16px}
.ib-root .ib-co-colh{display:grid;align-content:start;gap:6px;padding-bottom:12px}
.ib-root .ib-co-colt{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.ib-root .ib-co-colt span{font-size:12.5px;color:var(--ib-fg2);font-variant-numeric:tabular-nums;white-space:nowrap}
.ib-root .ib-co-colh > p{margin:0;font-size:13px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-co-seg{width:max-content;max-width:100%;height:32px}
.ib-root .ib-co-seg .ib-chip{font-size:12.5px}
.ib-root .ib-co-colb{min-width:0;border-top:1px solid var(--ib-line);padding-bottom:12px}
.ib-root .ib-co-list{margin:0;padding:0;list-style:none}
.ib-root .ib-co-list li + li{border-top:1px solid var(--ib-line)}
.ib-root .ib-co-item{display:grid;grid-template-columns:5.4em minmax(0,1fr);column-gap:14px;width:100%;padding:11px 0 12px;text-align:left;color:inherit;text-decoration:none}
/* 左边的日期格：日期、标签、主题竖排，整栏同宽，右边的人名、标题和说法左边齐 */
.ib-root .ib-co-when{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-co-d{font-weight:600;color:var(--ib-fg);white-space:nowrap}
.ib-root .ib-co-topic{font-size:12px;line-height:1.5;overflow-wrap:anywhere}
.ib-root .ib-co-main{display:grid;align-content:start;gap:2px;min-width:0}
.ib-root .ib-co-essay{border:1px solid var(--ib-fg);border-radius:3px;padding:0 6px;font-size:11.5px;line-height:1.6;font-weight:600;letter-spacing:.04em;color:var(--ib-fg)}
.ib-root .ib-co-lean{border:1px solid var(--ib-line2);border-radius:3px;padding:0 6px;font-size:11.5px;line-height:1.6;color:var(--ib-fg)}
.ib-root .ib-co-lean[data-lean="bull"]{border-color:var(--ib-fg)}
.ib-root .ib-co-lean[data-lean="bear"]{border-color:var(--ib-err);color:var(--ib-err)}
.ib-root .ib-co-who{font-size:13px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-co-who b{margin-right:8px;font-size:14px;font-weight:650;color:var(--ib-fg)}
.ib-root .ib-co-who + .ib-co-title{margin-top:1px}
.ib-root .ib-co-title{font-family:var(--ib-serif);font-size:15px;line-height:1.5;font-weight:600;overflow-wrap:anywhere}
.ib-root .ib-co-out{font-weight:400;color:var(--ib-fg2)}
/* 按年分组：组头写年份，下面一条细线接第一条；第一组紧贴栏头线 */
.ib-root .ib-co-list li.ib-co-year{padding:16px 0 5px;border-top:0;font-family:var(--ib-serif);font-size:14px;line-height:1.5;font-weight:600;letter-spacing:.02em;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-co-list li.ib-co-year:first-child{padding-top:10px}
/* 从「对不上的地方」定位过来的那一条：底色闪一下 */
.ib-root .ib-co-list li[data-flash="true"]{background:color-mix(in srgb,var(--ib-fg) 8%,transparent);transition:background .3s}
.ib-root .ib-co-claim{font-size:14px;line-height:1.75;overflow-wrap:anywhere}
.ib-root li[data-kind="essay"] .ib-co-claim{color:var(--ib-fg2)}
.ib-root button.ib-co-item:hover .ib-co-who b,.ib-root a.ib-co-item:hover .ib-co-who b,.ib-root .ib-co-item:focus-visible .ib-co-who b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.ib-root a.ib-co-item:hover .ib-co-title{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-co-empty{margin:0;padding:12px 0;font-size:13.5px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-co-more{margin-top:4px}
.ib-root .ib-co-ten{margin-top:clamp(22px,2.6cqi,32px)}
.ib-root .ib-co-tens{margin:0;padding:0;list-style:none}
.ib-root .ib-co-tens > li{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;align-items:baseline;padding:10px 0 11px;border-top:1px solid var(--ib-line)}
.ib-root .ib-co-tens p{margin:0;font-size:14.5px;line-height:1.8;overflow-wrap:anywhere}
.ib-root .ib-co-tag{display:inline-block;border:1px solid var(--ib-err);border-radius:3px;padding:0 6px;font-size:11.5px;line-height:1.6;color:var(--ib-err);white-space:nowrap}
.ib-root .ib-co-tag[data-kind="shift"]{border-style:dashed;border-color:var(--ib-fg);color:var(--ib-fg)}
.ib-root .ib-co-tens .ib-co-refs{display:flex;align-items:baseline;gap:2px 12px;flex-wrap:wrap;margin-top:2px;font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-co-refs i{font-style:normal}
.ib-root button.ib-co-ref{color:var(--ib-fg2);text-decoration:underline;text-decoration-color:var(--ib-line2);text-underline-offset:3px}
.ib-root button.ib-co-ref:hover{color:var(--ib-fg)}
/* 首页的公司索引：四格共用三条行轨（公司名、条数、最近一条），并排时各行同高 */
.ib-root .ib-coidx{margin-top:clamp(26px,3.2cqi,40px)}
.ib-root .ib-coil{display:grid;grid-template-columns:minmax(0,1fr);column-gap:24px}
.ib-root .ib-coi{display:grid;grid-template-rows:subgrid;grid-row:span 3;row-gap:2px;min-width:0;padding:10px 0 12px;border-top:1px solid var(--ib-line);text-align:left}
.ib-root .ib-coi b{font-size:15px;line-height:1.6;font-weight:650}
.ib-root .ib-coi > span{display:flex;align-items:baseline;gap:4px 10px;flex-wrap:wrap;font-size:12.5px;line-height:1.6;color:var(--ib-fg2);font-variant-numeric:tabular-nums}
.ib-root .ib-coi .ib-coi-last{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:13px;line-height:1.65}
.ib-root .ib-coi:hover b,.ib-root .ib-coi:focus-visible b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
@container ib (min-width:520px){
  .ib-root .ib-coil{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container ib (min-width:760px){
  .ib-root .ib-co-cols{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto auto}
  .ib-root .ib-co-col + .ib-co-col{margin-top:0}
}
@container ib (min-width:1000px){
  .ib-root .ib-coil{grid-template-columns:repeat(4,minmax(0,1fr))}
  .ib-root .ib-co-sum .ib-sum-dl{grid-template-columns:7.5em minmax(0,1fr)}
  .ib-root .ib-co-sum .ib-sum-dl dt{padding:10px 16px 11px 0;line-height:calc(14.5px * 1.8)}
  .ib-root .ib-co-sum .ib-sum-dl dd{padding:10px 0 11px;border-top:1px solid var(--ib-line)}
}
`;

    /**
     * 观点类型的证据强度：原话最实、议题最虚。
     * 用标签的轻重表达（实底 / 实线 / 浅线 / 虚线），色相留给四个研究主题，两套语义不撞色。
     * id 对应词条 board.kind.<id> 与 board.kindDesc.<id>；数据里出现未登记的类型时原样显示。
     */
    const BOARD_KIND = {
      原话: { id: 'quote', weight: 'solid' },
      数据: { id: 'data', weight: 'solid' },
      转述: { id: 'paraphrase', weight: 'outline' },
      分析: { id: 'analysis', weight: 'light' },
      议题: { id: 'agenda', weight: 'dashed' },
    };

    /** 「研判」段的四项。relevance 上移到摘要总览，回答「这条和我的研究有什么关系」。 */
    const BOARD_NOTES = ['evidence', 'change', 'stake', 'uncertainty'];

    /**
     * 材料等级 access_level：从拿到全文到只有标题，四档。词条键为 board.level.<值>。
     * 数据里出现未登记的值时不显示，获取状态的原文仍照登。
     */
    const BOARD_LEVEL = ['full', 'outline', 'summary', 'title'];

    /** 论证子块：因为 / 依据 / 局限，词条键依次为 board.ptWhy / board.basis / board.limit。旧稿专用，双读期保留。 */
    const BOARD_ARGS = [['why', 'board.ptWhy'], ['basis', 'board.basis'], ['limit', 'board.limit']];

    /**
     * schema 2 双读判定：新稿条级有 headline 与 views，旧稿没有。
     * 旧稿（schema 缺省）走原渲染路径，迁移完成后删除旧路径。
     */
    const isV2 = (item) => Boolean(item && typeof item.headline === 'string' && Array.isArray(item.views));
    const isV2Day = (entry) => entry?.schema === 2 || (entry?.items ?? []).some(isV2);

    /** 条末行表（schema 2）里按纯文字渲染的字段；entities/research/access/keywords 单独渲染。 */
    const BOARD_NOTES_V2 = ['stake', 'uncertainty', 'change'];

    /** 一览表与封面用的圈码序号，与静态页 render.py 同一组。 */
    const BOARD_CIRCLED = '①②③④⑤⑥⑦⑧⑨';

    /** 时间戳：mm:ss 或 hh:mm:ss。章节名一类的文字锚点不匹配，按原文显示。 */
    const BOARD_STAMP = '(?:\\d{1,2}:)?\\d{1,2}:\\d{2}';

    /**
     * Convert a mm:ss or hh:mm:ss stamp to seconds.
     * @param {string} stamp - Time stamp.
     * @returns {number} seconds from the start.
     */
    function boardSeconds(stamp) {
      return stamp.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
    }

    /**
     * 给时间锚点配上可直接跳转的地址。只认 YouTube：它的 t 参数是公开约定；
     * 其余平台没有统一的时间参数，保持纯文本，不猜。
     * @param {Array<{label?: string, url?: string}>|undefined} links - Item links.
     * @param {string} stamp - Time stamp.
     * @returns {string|null} the timed URL, or null when no link supports it.
     */
    function boardTimedUrl(links, stamp) {
      const hit = (links ?? []).find((link) => /^https?:\/\/((www|m)\.)?(youtube\.com\/watch|youtu\.be\/)/.test(link?.url ?? ''));
      if (!hit) return null;
      try {
        const url = new URL(hit.url);
        url.searchParams.set('t', `${boardSeconds(stamp)}s`);
        return url.toString();
      } catch {
        return null;
      }
    }

    /**
     * 拆开「08:50–22:04 说明」这样的片段：起止时间、时长（分钟）、说明文字。
     * @param {string} text - Segment text from lead.segments.
     * @returns {{range: string|null, start: string|null, minutes: number|null, label: string}} parsed segment.
     */
    function boardSegment(text) {
      const source = String(text ?? '');
      const match = new RegExp(`^\\s*(${BOARD_STAMP})(?:\\s*[–—~－-]\\s*(${BOARD_STAMP}))?\\s*(.*)$`).exec(source);
      if (!match) return { range: null, start: null, minutes: null, label: source };
      const label = match[3];
      const range = source.slice(0, source.length - label.length).trim();
      const span = match[2] ? boardSeconds(match[2]) - boardSeconds(match[1]) : 0;
      return { range, start: match[1], minutes: span > 0 ? Math.max(1, Math.round(span / 60)) : null, label };
    }

    /**
     * 字段是否等于没写。简报里「没有」有几种写法（— / 无 / 无。/ 未标注），都按空处理，对应的段不显示。
     * @param {unknown} value - Field value.
     * @returns {boolean} true when the field carries no content.
     */
    function boardBlank(value) {
      return typeof value !== 'string' || /^(|—|-|无。?|未标注)$/.test(value.trim());
    }

    /**
     * 题目的末尾几个字不拆行：把最后约四个汉字宽的文字包进不换行的 span，末行不会只剩一两个字。
     * 西文单词和数字不从中间切开。text-wrap:pretty 在宿主里对中文窄栏不起作用，所以自己做。
     * @param {string} text - Title text.
     * @returns {Array<string|object>|string} head text plus a no-wrap tail, or the text itself when short.
     */
    function boardTail(text) {
      const chars = Array.from(String(text ?? ''));
      if (chars.length < 12) return chars.join('');
      const wide = (char) => (/[\x20-\x7e]/.test(char) ? 0.5 : 1);
      let cut = chars.length;
      let width = 0;
      while (cut > 0 && width < 4) { cut -= 1; width += wide(chars[cut]); }
      while (cut > 0 && /[A-Za-z0-9]/.test(chars[cut]) && /[A-Za-z0-9.\-]/.test(chars[cut - 1])) cut -= 1;
      if (cut <= 0 || chars.length - cut > 16) return chars.join('');
      return [chars.slice(0, cut).join(''), h('span', { key: 'tail', className: 'ib-nb' }, chars.slice(cut).join(''))];
    }

    /**
     * 把一句话切成「前段 + 末尾约三个汉字宽」两段。末段和后面跟着的日期包进同一个不换行的 span，
     * 日期就不会单独落到下一行。西文单词和数字不从中间切开；末段过长（整句是一个长单词）时不切。
     * @param {string} text - The sentence.
     * @returns {[string, string]} head and tail; tail is '' when the sentence should not be split.
     */
    function boardSplitTail(text) {
      const chars = Array.from(String(text ?? ''));
      let cut = chars.length;
      let width = 0;
      while (cut > 0 && width < 3) { cut -= 1; width += /[\x20-\x7e]/.test(chars[cut]) ? 0.5 : 1; }
      while (cut > 0 && /[A-Za-z0-9]/.test(chars[cut]) && /[A-Za-z0-9.\-]/.test(chars[cut - 1])) cut -= 1;
      if (chars.length - cut > 14) return [chars.join(''), ''];
      return [chars.slice(0, cut).join(''), chars.slice(cut).join('')];
    }

    /**
     * 这一期距今天几天。首页据此决定写「今日简报」还是「最新一期」，旧稿不冒充今天。
     * @param {string} date - Issue date, YYYY-MM-DD.
     * @returns {number|null} whole days since the issue date, or null when the date is unreadable.
     */
    function boardAge(date) {
      const issue = new Date(`${date}T00:00:00`);
      if (Number.isNaN(issue.getTime())) return null;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return Math.max(0, Math.round((today.getTime() - issue.getTime()) / 86400000));
    }

    /**
     * 节目的短名：去掉括号里的主持人、栏目说明。「硅谷101（主持：陈茜、Richard）」取「硅谷101」。
     * @param {unknown} text - Show text.
     * @returns {string} the short show name.
     */
    function boardShow(text) {
      return (typeof text === 'string' ? text : '').split(/[（(｜|·]/)[0].trim();
    }

    /**
     * 内容标注 signals：简报成稿时给每条写的三项内容判断，看板只读不改。
     *   focus   注意力落在哪一层：AI 基建、AI 模型、AI 应用
     *   outlook 对 AI 前景的态度，从悲观到乐观四档；议题类没有态度的不写
     *   voice   这是谁的观点，按发言人所在机构分六档，名称取行业通行叫法：模型厂商、科技大厂、AI 原生公司、
     *           成熟企业、投资机构、研究与媒体。访谈看受访者，不看主持人和节目
     * 每项写成 { v, clear, why }：v 取下面登记的值；clear 为 false 表示材料里没有直说、是编者推断；why 是一句依据。
     * 也接受只写一个字符串。词条键为 board.sig.<项>.<值>。
     */
    const BOARD_SIGNALS = {
      focus: ['infra', 'model', 'app'],
      outlook: ['bear', 'cautious', 'constructive', 'bull'],
      voice: ['lab', 'bigtech', 'native', 'incumbent', 'capital', 'research'],
    };

    /**
     * 0.1 版视角的两档旧值：startup（创业公司）与 upstart（AI 新贵）是按估值切的，0.2 版并成「AI 原生公司」。
     * 旧稿照样能读，但并档是看板替编者做的，所以一律按「模糊」显示。
     */
    const BOARD_LEGACY = { voice: { startup: 'native', upstart: 'native' } };

    /**
     * 读出一条里的某项内容标注。没写、或写了未登记的值，返回 null，对应的方格和筛选都不出现。
     * @param {object} item - Briefing item.
     * @param {'focus'|'outlook'|'voice'} field - Which signal.
     * @returns {{v: string, clear: boolean, why: string}|null} the signal.
     */
    function boardSignal(item, field) {
      const raw = item?.signals?.[field];
      const written = typeof raw === 'string' ? raw : raw?.v;
      const legacy = BOARD_LEGACY[field]?.[written];
      const value = legacy ?? written;
      if (!BOARD_SIGNALS[field].includes(value)) return null;
      return {
        v: value,
        clear: !legacy && (typeof raw === 'string' || raw.clear !== false),
        why: typeof raw === 'string' ? '' : String(raw.why ?? ''),
      };
    }

    /** 形式归成三类，按 form 文字里的关键词判断；一条可以同时属于两类（音频＋视频）。词条键为 board.form.<id>。 */
    const BOARD_FORMS = [['audio', /音频|播客/], ['video', /视频/], ['text', /文章|博客|讲稿/]];

    /**
     * Build the read-only briefing board.
     *
     * 这个页面只读：数据来自工作区的 briefing/data/*.brief.json，
     * 数据是外部生成的成稿文件；这里不做编辑，只读呈现。
     *
     * 四种页面：首页（刊头 + 最新一期的版面）、简报（列表栏 + 阅读栏，每期末尾一块折叠的检索方法与排除项）、
     * 议题交锋（各方立场并排的议题卡片）、公司追踪（四家公司自己怎么说、别人怎么说它）。
     * 标注的定义（观点类型、各区块、视角六档、材料等级）写在标签和标题旁的说明里，悬停或点开看。
     * 简报页：列表栏按日期分组、跨日滚动，阅读栏读选中的一条，默认选中最新一期的首选。
     * 阅读栏的顺序：题头与原始链接 → 摘要总览（推荐理由、片段、与研究的关系、获取状态）
     * → 论证链 → 观点（论证默认展开）→ 研判。切到主题后列表栏按主题过滤，阅读栏不变。
     * @param {import('@deepseek-ai/cordis').Context} ctx - Client context.
     * @returns {object} the page component.
     */
    function createBoardPage(ctx) {
      const t = ctx.locale.bind(NS);

      /** 带占位符的词条。宿主的 t 不保证支持插值，这里自己替换 {name}。 */
      const tf = (key, vars) => String(t(key)).replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole));

      /** 星期几：词条 board.weekdays 是从周日起、逗号分隔的七个名字。 */
      const weekday = (date) => {
        const parsed = new Date(`${date}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return '';
        return String(t('board.weekdays')).split(',')[parsed.getDay()] ?? '';
      };

      /** ISO 时间取到分钟，保持简报里写的时区，不做换算。 */
      const minute = (iso) => (typeof iso === 'string' ? iso.slice(0, 16).replace('T', ' ') : '');

      return function BoardPage() {
        const [data, setData] = React.useState(null);
        const [phase, setPhase] = React.useState('loading');
        const [error, setError] = React.useState(null);
        const [activeDate, setActiveDate] = React.useState(null);
        const [topic, setTopic] = React.useState('all');
        const [loadedAt, setLoadedAt] = React.useState(null);
        /** 选中的条目；null 时取当前列表的第一行（当日视图即首选）。 */
        const [sel, setSel] = React.useState(null);
        /** 窄屏一次只显示一栏：list 为列表栏，read 为阅读栏。宽屏两栏都在，此值不影响显示。 */
        const [pane, setPane] = React.useState('list');
        /** 逐条观点的论证开合；未点过的跟随 deepArgs。 */
        const [openArgs, setOpenArgs] = React.useState({});
        /** 论证默认展开；「收起全部论证」是阅读方式的选择，切换条目后保持。 */
        const [deepArgs, setDeepArgs] = React.useState(true);
        const [datesOpen, setDatesOpen] = React.useState(false);
        /** 当前页面：home 首页，brief 简报（当日或主题），debate 议题交锋，company 公司追踪。每次打开都从首页落地。 */
        const [view, setView] = React.useState('home');
        const rootRef = React.useRef(null);
        const homeRef = React.useRef(null);
        /** 公司追踪页：选中的公司（null 取第一家）、每栏是否展开全部、「它自己说」一栏只看长文还是只看访谈与发文。 */
        const [coId, setCoId] = React.useState(null);
        const [coAll, setCoAll] = React.useState({});
        const [coKind, setCoKind] = React.useState('all');
        /** 「对不上的地方」里点出处要定位的那一条（date|item-or-url），定位后短暂高亮。 */
        const [coFlash, setCoFlash] = React.useState(null);
        const coRef = React.useRef(null);
        const coKey = React.useRef(null);
        const coScroll = React.useRef(0);
        /** 标签旁的说明浮层：{ id, left, top, width, pinned }。悬停或聚焦时打开，点按钮钉住（触屏用），null 表示关着。 */
        const [help, setHelp] = React.useState(null);
        /** 简报页每期末尾的「检索方法与排除项」：展开了哪几期。默认全部折叠。 */
        const [folds, setFolds] = React.useState({});
        /** 从首页点「检索方法与排除项」进来时，列表要滚到的那一期的折叠块。 */
        const foldTarget = React.useRef(null);
        /* 定位出处：切到那家公司、展开两栏之后，把那一条滚到视野中间并把焦点给它；高亮两秒后撤掉。 */
        React.useEffect(() => {
          if (coFlash === null) return undefined;
          const page = coRef.current;
          const target = page ? [...page.querySelectorAll('[data-co-key]')].find((one) => one.getAttribute('data-co-key') === coFlash) : null;
          if (target) {
            page.scrollTop += target.getBoundingClientRect().top - page.getBoundingClientRect().top - page.clientHeight / 3;
            target.querySelector('a,button')?.focus({ preventScroll: true });
          }
          const timer = setTimeout(() => setCoFlash(null), 2000);
          return () => clearTimeout(timer);
        }, [coFlash, coId]);
        /** 换页之后焦点与滚动怎么落：jump 落到论证链，top 落到阅读栏顶，nav 只换页。null 表示没有换页。 */
        const entered = React.useRef(null);
        /** 从首页的哪个入口离开的；回到首页时焦点还给它，滚动位置也还原。 */
        const homeKey = React.useRef(null);
        const homeScroll = React.useRef(0);
        /** 首页列表的筛选：形式、视角（没有视角标注时是材料等级）、主题、节目，互相叠加。 */
        const [hf, setHf] = React.useState({ form: 'all', level: 'all', voice: 'all', topic: 'all', show: 'all' });
        /** 内容卡片上方格的浮层：哪张卡片、哪个方格、放在哪。 */
        const [tip, setTip] = React.useState(null);
        /** 首页列表多显示几批更早的期次，每批 7 期。 */
        const [homeMore, setHomeMore] = React.useState(0);
        /** 议题交锋页：降温的议题默认折叠。 */
        const [debCool, setDebCool] = React.useState(false);
        const debRef = React.useRef(null);
        /** 议题交锋页的滚动位置与出发的入口，回来时还原；debTarget 是从首页的议题索引点进来时要对准的议题。 */
        const debKey = React.useRef(null);
        const debScroll = React.useRef(0);
        const debTarget = React.useRef(null);
        /** 从哪一页进的「简报」：Esc 回到那一页（首页或议题交锋）。 */
        const briefFrom = React.useRef('home');
        /**
         * 总结弹窗：{ mode, id, open, copy, text, box }。mode 为 one（单个议题，id 是它）或 all（全部活跃议题）；
         * open 是全部议题里展开了哪几个；copy 是兜底「复制提示词」的结果（null / copied / manual），text 是提示词，
         * box 为真时放出提示词文本框供手动复制。null 表示关着。
         */
        const [sum, setSum] = React.useState(null);
        const sumBox = React.useRef(null);
        const sumText = React.useRef(null);
        const sumFrom = React.useRef(null);
        const listRef = React.useRef(null);
        const readRef = React.useRef(null);
        const backRef = React.useRef(null);
        /** 选中变化后要把焦点送到哪一行；null 表示不动焦点。 */
        const focusRow = React.useRef(null);
        /** 跨日列表要滚到的日期；null 表示不需要滚动。 */
        const scrollDate = React.useRef(null);

        const load = React.useCallback(async () => {
          setPhase((current) => (current === 'ready' ? 'refreshing' : 'loading'));
          try {
            /* 看板是独立应用：不传 sessionId，服务端按「有简报的工作区」解析。 */
            const response = await fetch(`${API}/board`, { headers: { accept: 'application/json' } });
            const payload = await response.json();
            if (!payload || payload.ok !== true) {
              throw new Error(payload?.error?.message ?? t('board.loadFailed'));
            }
            setData(payload.value);
            setError(null);
            setPhase('ready');
            setLoadedAt(new Date());
            setActiveDate((current) => {
              const days = payload.value.days ?? [];
              if (current && days.some((day) => day.date === current)) return current;
              return days[0]?.date ?? null;
            });
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
            setPhase('error');
          }
        }, []);

        React.useEffect(() => { load(); }, [load]);

        const days = data?.days ?? [];
        const topics = data?.topics ?? {};
        const totalItems = days.reduce((sum, day) => sum + (day.items?.length ?? 0), 0);
        const dayIndex = days.findIndex((entry) => entry.date === activeDate);
        const busy = phase === 'loading' || phase === 'refreshing';
        /** 议题交锋的议题：debates.json 里结构完整的那些。缺文件或一个都没有时是空数组，导航上的入口不可用。 */
        const debateList = (Array.isArray(data?.debates?.debates) ? data.debates.debates : [])
          .filter((one) => one && typeof one.title === 'string' && Array.isArray(one.sides) && one.sides.length > 0);
        /** 公司追踪的公司：companies.json 里有 id 的那些，宿主已按 Anthropic、OpenAI、Google DeepMind、英伟达排好。缺文件时是空数组，导航上不出现入口。 */
        const companyList = (Array.isArray(data?.companies?.companies) ? data.companies.companies : [])
          .filter((one) => one && typeof one.id === 'string');
        /** 没有数据的页面无从显示，落回首页；口径页已撤掉，旧的 method 也落回首页。规则见 boardView。 */
        const shown = boardView(view, { days: days.length, debates: debateList.length, companies: companyList.length });

        /** 每个主题跨日的条目数，写在筛选按钮上，点之前就知道有没有内容。 */
        const topicCount = (slug) => days.reduce(
          (sum, entry) => sum + (entry.items ?? []).filter((item) => (item.topics ?? []).includes(slug)).length,
          0,
        );

        const itemKey = (date, item) => `${date}-${item.id}`;
        const toneStyle = (slug) => (topics[slug]?.color ? { '--ib-tone': topics[slug].color } : null);

        /**
         * 列表栏的行。全部视图：所有期次按时间拍平，每期首选在前，序号仍是简报里的位置；
         * 主题视图：所有日期的条目拍平后过滤。日期只作分组标签，列表跨日滚动。
         */
        const dayRows = (entry) => {
          const items = entry?.items ?? [];
          const leadItem = entry?.lead ? items.find((item) => item.id === entry.lead.id) ?? null : null;
          const ordered = leadItem ? [leadItem, ...items.filter((item) => item !== leadItem)] : items;
          return ordered.map((item) => ({
            date: entry.date, item, lead: item === leadItem ? entry.lead : null, ordinal: items.indexOf(item) + 1,
          }));
        };
        const rows = topic !== 'all'
          ? days.flatMap((entry) => (entry.items ?? [])
              .filter((item) => (item.topics ?? []).includes(topic))
              .map((item) => ({ date: entry.date, item, lead: entry.lead?.id === item.id ? entry.lead : null, ordinal: null })))
          : days.flatMap((entry) => dayRows(entry));
        const curIndex = Math.max(0, rows.findIndex((row) => sel && row.date === sel.date && row.item.id === sel.id));
        const cur = rows[curIndex] ?? null;
        const curKey = cur ? itemKey(cur.date, cur.item) : '';

        /** 换条目后阅读栏回到顶部；需要时把焦点送回列表里的对应行。 */
        React.useEffect(() => {
          if (readRef.current) readRef.current.scrollTop = 0;
        }, [curKey]);
        /* 跨日阅读时当前日期跟着选中条目走：日期导航与组头标记都指向正在读的那一期。 */
        React.useEffect(() => {
          if (cur && cur.date !== activeDate) setActiveDate(cur.date);
        }, [curKey]);
        React.useEffect(() => {
          if (focusRow.current === null) return;
          listRef.current?.querySelector(`[data-idx="${focusRow.current}"]`)?.focus();
          focusRow.current = null;
        }, [curKey, pane]);
        /* 跨日列表：点日期或从首页进入时滚到那一期的组头；其余时候让选中行保持在视野里。 */
        React.useEffect(() => {
          const list = listRef.current;
          if (!list) return;
          /* 从首页点「检索方法与排除项」进来：先于组头滚动，直接对准那一期展开的折叠块。 */
          if (foldTarget.current !== null) {
            const fold = [...list.querySelectorAll('[data-mfold]')].find((one) => one.getAttribute('data-mfold') === foldTarget.current);
            foldTarget.current = null;
            if (fold) {
              scrollDate.current = null;
              /* 组头是吸顶的，让出它的高度，折叠块的标题行不被盖住。 */
              const head = fold.closest('.ib-group')?.querySelector('.ib-gdate')?.offsetHeight ?? 0;
              list.scrollTop += fold.getBoundingClientRect().top - list.getBoundingClientRect().top - head - 8;
              fold.querySelector('summary')?.focus({ preventScroll: true });
              return;
            }
          }
          if (scrollDate.current !== null) {
            const target = list.querySelector(`[data-gdate="${scrollDate.current}"]`);
            scrollDate.current = null;
            if (target) {
              list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top;
              return;
            }
          }
          list.querySelector('.ib-row[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
        }, [shown, topic, activeDate, curKey, folds]);
        /* 窄屏进入阅读栏时，焦点落在「返回列表」上；宽屏这个按钮不显示，不动焦点。 */
        React.useEffect(() => {
          if (pane === 'read' && backRef.current && backRef.current.offsetParent !== null) backRef.current.focus();
        }, [pane, curKey]);

        const select = (index, { focus = false, read = false } = {}) => {
          const row = rows[index];
          if (!row) return;
          focusRow.current = focus ? index : null;
          setSel({ date: row.date, id: row.item.id });
          if (read) setPane('read');
        };
        const backToList = () => { focusRow.current = curIndex; setPane('list'); };
        /** 选一个日期：列表滚到那一期的组头，阅读栏选中当期首选。 */
        const pickDate = (date) => {
          const first = dayRows(days.find((entry) => entry.date === date))[0] ?? null;
          setActiveDate(date);
          setSel(first ? { date, id: first.item.id } : null);
          setPane('list'); setDatesOpen(false);
          scrollDate.current = date;
        };
        const backVisible = () => Boolean(backRef.current && backRef.current.offsetParent !== null);

        /** 换页。离开首页、议题交锋页或公司追踪页时记下滚动位置和出发的入口，回来时还原。 */
        const go = (next, from) => {
          if (next === shown) return;
          if (shown === 'home') { homeScroll.current = homeRef.current?.scrollTop ?? 0; homeKey.current = from ?? null; }
          if (shown === 'debate') { debScroll.current = debRef.current?.scrollTop ?? 0; debKey.current = from ?? null; }
          if (shown === 'company') { coScroll.current = coRef.current?.scrollTop ?? 0; coKey.current = from ?? null; }
          if (next === 'brief') briefFrom.current = shown === 'debate' || shown === 'company' ? shown : 'home';
          entered.current = 'nav';
          setDatesOpen(false);
          setHelp(null);
          setView(next);
        };
        const pickTopic = (slug) => {
          if (shown !== 'brief') go('brief', homeKey.current);
          setTopic(slug); setSel(null); setPane('list'); setDatesOpen(false);
        };
        /** 从首页打开某一条：直接进阅读栏，列表滚到所在日期。jump 为真时落到论证链，题头与摘要在首页已经读过。 */
        const openItem = (row, jump, from) => {
          go('brief', from);
          entered.current = jump ? 'jump' : 'top';
          scrollDate.current = row.date;
          setTopic('all'); setActiveDate(row.date); setSel({ date: row.date, id: row.item.id }); setPane('read');
        };
        /** 从首页打开某一天：进列表栏，宽屏右侧同时是当日首选。 */
        const openDay = (date, from) => { go('brief', from); setTopic('all'); pickDate(date); };
        /** 从首页的议题索引进议题交锋页：给了 id 就对准那个议题，没给就从页首看起。 */
        const openDebate = (id, from) => {
          debTarget.current = id ?? null; debScroll.current = 0; debKey.current = null;
          go('debate', from);
        };
        /** 从首页的公司索引进公司追踪页：给了 id 就切到那家公司，从页首看起。 */
        const openCompany = (id, from) => {
          if (id) { setCoId(id); setCoAll({}); setCoKind('all'); }
          coScroll.current = 0; coKey.current = null;
          go('company', from);
        };
        /** 从首页打开某一期的「检索方法与排除项」：进简报页那一期，展开折叠块并滚到它。 */
        const openFold = (date, from) => {
          openDay(date, from);
          setFolds((current) => ({ ...current, [date]: true }));
          foldTarget.current = date;
        };
        /** 按 data-hk 找回出发的入口。键里可能有引号或空格，不拼选择器，逐个比对属性值。 */
        const findKey = (root, key) => (key === null || key === undefined ? null
          : [...root.querySelectorAll('[data-hk]')].find((one) => one.getAttribute('data-hk') === key) ?? null);

        React.useEffect(() => {
          if (entered.current === null) return;
          const mode = entered.current;
          entered.current = null;
          if (shown === 'home') {
            const home = homeRef.current;
            if (!home) return;
            home.scrollTop = homeScroll.current;
            (findKey(home, homeKey.current) ?? home).focus({ preventScroll: true });
            return;
          }
          if (shown === 'debate') {
            const page = debRef.current;
            if (!page) return;
            const target = debTarget.current;
            debTarget.current = null;
            const card = target === null ? null
              : [...page.querySelectorAll('[data-deb]')].find((one) => one.getAttribute('data-deb') === target) ?? null;
            if (card) {
              page.scrollTop += card.getBoundingClientRect().top - page.getBoundingClientRect().top - 12;
              card.focus({ preventScroll: true });
              return;
            }
            page.scrollTop = debScroll.current;
            (findKey(page, debKey.current) ?? page).focus({ preventScroll: true });
            return;
          }
          if (shown === 'company') {
            const page = coRef.current;
            if (!page) return;
            page.scrollTop = coScroll.current;
            (findKey(page, coKey.current) ?? page).focus({ preventScroll: true });
            return;
          }
          const read = readRef.current;
          if (mode === 'jump' && read) {
            const section = read.querySelector('.ib-chain,.ib-pts,.ib-logic,.ib-views');
            if (section) read.scrollTop += section.getBoundingClientRect().top - read.getBoundingClientRect().top - 4;
          }
          if (backVisible()) backRef.current.focus({ preventScroll: true });
          else if (mode !== 'nav') read?.focus({ preventScroll: true });
        }, [shown, curKey]);

        /**
         * ↑ / ↓ 在列表里移动，← / → 在两栏里都能换上一条、下一条。
         * Esc 逐级向上：日期面板 → 窄屏的阅读栏回列表 → 回到进来的那一页（首页或议题交锋）；其余页回首页。
         */
        const onKeys = (event) => {
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
          const target = event.target;
          if (target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
          if (event.key === 'Escape') {
            if (help) { event.preventDefault(); setHelp(null); return; }
            if (shown === 'home') return;
            event.preventDefault();
            if (datesOpen) setDatesOpen(false);
            else if (shown === 'brief' && pane === 'read' && backVisible()) backToList();
            else go(shown === 'brief' ? briefFrom.current : 'home');
            return;
          }
          if (shown !== 'brief') return;
          const inList = Boolean(target?.closest?.('.ib-list'));
          let step = 0;
          if (inList && event.key === 'ArrowDown') step = 1;
          else if (inList && event.key === 'ArrowUp') step = -1;
          else if (event.key === 'ArrowRight') step = 1;
          else if (event.key === 'ArrowLeft') step = -1;
          if (step === 0) return;
          const next = curIndex + step;
          if (next < 0 || next >= rows.length) return;
          event.preventDefault();
          select(next, { focus: inList });
        };

        const kindTag = (kind, key) => {
          const name = kind ?? '转述';
          const meta = BOARD_KIND[name];
          return h('span', {
            key,
            className: 'ib-kind',
            'data-w': meta?.weight ?? 'outline',
            title: meta ? t(`board.kindDesc.${meta.id}`) : undefined,
          }, meta ? t(`board.kind.${meta.id}`) : name);
        };

        /** 材料等级的文字标签；没写或写了未登记的值时返回 null。悬停看等级规则。 */
        const renderLevel = (item) => (BOARD_LEVEL.includes(item.access_level)
          ? h('span', { key: 'level', className: 'ib-level', 'data-level': item.access_level, title: t('board.levelRule') }, t(`board.level.${item.access_level}`))
          : null);

        /**
         * 标签和标题旁的说明：原先口径页里的几套定义。文字都取现有词条。
         * 返回 [标题, 正文]；正文是一组段落与「名称｜说明」两列表。
         */
        const helpContent = (id) => {
          const legend = (rows) => h('dl', { className: 'ib-legend' }, rows.map(([key, name, desc]) => [
            h('dt', { key: `${key}-t` }, name),
            h('dd', { key: `${key}-d` }, desc),
          ]));
          const kinds = () => [
            h('p', { key: 'kr' }, t('board.kindRule')),
            h('div', { key: 'kl' }, legend(Object.entries(BOARD_KIND).map(([name, meta]) => [meta.id, kindTag(name), t(`board.kindDesc.${meta.id}`)]))),
          ];
          const block = (key) => h('p', { key }, t(`board.blockDesc.${key}`));
          switch (id) {
            case 'views':
              return [t('board.views'), [block('views'), h('h5', { key: 'kh' }, t('board.legend')), ...kinds()]];
            case 'points':
              return [t('board.legend'), [
                ...kinds(),
                h('h5', { key: 'ah' }, t('board.argsTitle')),
                h('div', { key: 'al' }, legend([...BOARD_ARGS, ['chain_limit', 'board.chainLimit']].map(([field, label]) => [field, t(label), t(`board.argDesc.${field}`)]))),
              ]];
            case 'chain':
              return [t('board.argsTitle'), [legend([...BOARD_ARGS, ['chain_limit', 'board.chainLimit']].map(([field, label]) => [field, t(label), t(`board.argDesc.${field}`)]))]];
            case 'summary':
            case 'logic':
            case 'risks':
              return [t(`board.${id}`), [block(id)]];
            case 'prospects':
              return [t('board.prospects'), [block('prospects'), block('infer')]];
            case 'voices':
              return [t('board.voicesTitle'), [
                h('p', { key: 'vr' }, t('board.voiceRule')),
                h('div', { key: 'vl' }, legend(BOARD_SIGNALS.voice.map((value) => [value, t(`board.sig.voice.${value}`), t(`board.sigDesc.voice.${value}`)]))),
              ]];
            case 'levels': {
              const all = days.flatMap((entry) => entry.items ?? []);
              return [t('board.levels'), [
                h('p', { key: 'lr' }, t('board.levelRule')),
                h('dl', { key: 'll', className: 'ib-levels' }, BOARD_LEVEL.map((level) => h('div', { key: level },
                  h('dt', null, h('span', { className: 'ib-cell ib-sw', 'data-level': level, 'aria-hidden': 'true' }), t(`board.level.${level}`)),
                  all.length > 0 ? h('dd', null, tf('board.countItems', { n: all.filter((item) => item.access_level === level).length })) : null))),
                all.length > 0 ? h('p', { key: 'ls', className: 'ib-help-foot' }, tf('board.levelsScope', { d: days.length, n: all.length })) : null,
              ]];
            }
            default:
              return [id, []];
          }
        };

        /** 打开一条说明：浮层放在 .ib-root 里（它是容器，也是绝对定位的参照），左右夹在看板宽度之内，不被滚动区裁掉。 */
        const showHelp = (event, id, pinned) => {
          const root = rootRef.current;
          if (!root) return;
          const outer = root.getBoundingClientRect();
          const inner = event.currentTarget.getBoundingClientRect();
          const width = Math.min(360, outer.width - 24);
          const below = inner.bottom - outer.top + 8;
          const room = outer.bottom - inner.bottom;
          setHelp({
            id, pinned, width,
            left: Math.max(12, Math.min(outer.width - width - 12, inner.left - outer.left - 10)),
            /* 下方不到 260 像素时放到按钮上方。 */
            top: room < 260 && inner.top - outer.top > room ? null : below,
            bottom: room < 260 && inner.top - outer.top > room ? outer.bottom - inner.top + 8 : null,
          });
        };

        /**
         * 标签或标题旁的「?」：悬停、聚焦时显示说明，点一下钉住（触屏只能点），再点或按 Esc 关上。
         * @param {string} id - 说明的编号，见 helpContent。
         * @returns {object} the button element.
         */
        const renderHelp = (id) => h('button', {
          key: `help-${id}`, type: 'button', className: 'ib-help',
          'aria-label': `${t('board.help')}：${helpContent(id)[0]}`,
          'aria-expanded': help?.id === id ? 'true' : 'false',
          'aria-controls': help?.id === id ? 'ib-help-pop' : undefined,
          'data-help': id,
          onClick: (event) => {
            event.stopPropagation();
            if (help?.id === id && help.pinned) setHelp(null);
            else showHelp(event, id, true);
          },
          onMouseEnter: (event) => { if (!help?.pinned) showHelp(event, id, false); },
          onMouseLeave: () => setHelp((current) => (current && !current.pinned ? null : current)),
          onFocus: (event) => { if (!help?.pinned) showHelp(event, id, false); },
          onBlur: () => setHelp((current) => (current && !current.pinned ? null : current)),
        }, '?');

        /** 说明浮层本身。钉住时点浮层外面关上。 */
        const renderHelpPop = () => {
          if (!help) return null;
          const [title, body] = helpContent(help.id);
          return h('div', {
            id: 'ib-help-pop', role: 'tooltip', className: 'ib-help-pop', 'data-pinned': help.pinned ? 'true' : undefined,
            style: {
              left: `${help.left}px`, width: `${help.width}px`,
              top: help.top === null ? undefined : `${help.top}px`,
              bottom: help.bottom === null ? undefined : `${help.bottom}px`,
            },
          }, h('b', null, title), body);
        };
        /* 钉住的说明：点外面、滚动或改变窗口大小时关上。 */
        React.useEffect(() => {
          if (!help?.pinned) return undefined;
          const close = (event) => {
            if (event.type === 'pointerdown' && (event.target.closest?.('.ib-help-pop') || event.target.closest?.('.ib-help'))) return;
            setHelp(null);
          };
          document.addEventListener('pointerdown', close, true);
          window.addEventListener('resize', close);
          rootRef.current?.addEventListener('scroll', close, true);
          const root = rootRef.current;
          return () => {
            document.removeEventListener('pointerdown', close, true);
            window.removeEventListener('resize', close);
            root?.removeEventListener('scroll', close, true);
          };
        }, [help?.pinned, help?.id]);

        /** 各类型的条数：不展开也能看出这条的证据性质（例如五条全是转述）。 */
        const renderTally = (item) => {
          const tally = [];
          /* 双读：新稿观点在 views[].claims，旧稿在 points。 */
          const claims = isV2(item) ? (item.views ?? []).flatMap((g) => g.claims ?? []) : (item.points ?? []);
          for (const point of claims) {
            const name = point.kind ?? '转述';
            const hit = tally.find((entry) => entry.name === name);
            if (hit) hit.count += 1;
            else tally.push({ name, count: 1 });
          }
          return tally.map((entry) => h('span', { key: entry.name, className: 'ib-tally' }, kindTag(entry.name), `× ${entry.count}`));
        };

        /** 把文字里的时间戳渲染成等宽数字；条目有 YouTube 链接时可点开到对应时刻。 */
        const renderStamps = (text, links) => {
          const source = String(text);
          const pattern = new RegExp(BOARD_STAMP, 'g');
          const parts = [];
          let last = 0;
          let match = pattern.exec(source);
          while (match !== null) {
            if (match.index > last) parts.push(source.slice(last, match.index));
            const href = boardTimedUrl(links, match[0]);
            parts.push(href
              ? h('a', {
                  key: match.index,
                  className: 'ib-time',
                  href,
                  target: '_blank',
                  rel: 'noreferrer',
                  title: tf('board.openAt', { t: match[0] }),
                }, match[0])
              : h('span', { key: match.index, className: 'ib-time' }, match[0]));
            last = match.index + match[0].length;
            match = pattern.exec(source);
          }
          if (last < source.length) parts.push(source.slice(last));
          return parts;
        };

        const renderSegments = (lead, item) => (Array.isArray(lead?.segments) && lead.segments.length > 0
          ? h(
              'ol',
              { className: 'ib-segs' },
              lead.segments.map((text, index) => {
                const segment = boardSegment(text);
                return h(
                  'li',
                  { key: index },
                  segment.range
                    ? h('span', { className: 'ib-seg-t' },
                        /* 只把起点做成链接：读者要的是从哪里开始听。 */
                        renderStamps(segment.start, item?.links),
                        h('span', { className: 'ib-time' }, segment.range.slice(segment.start.length)))
                    : null,
                  segment.minutes
                    ? h('span', { className: 'ib-seg-d' }, tf('board.aboutMinutes', { n: segment.minutes }))
                    : null,
                  segment.label,
                );
              }),
            )
          : null);

        /** 题头：首选标记、日期与主题 → 题目 → 原题 → 嘉宾与节目 → 原始链接与形式、时长、发布时间。 */
        const renderHead = (row, home = false) => {
          const { item, lead, date } = row;
          const v2 = isV2(item);
          /* 新稿题目用 headline 判断句；原题行先放 title_zh 再放 title。旧稿照旧。 */
          const original = v2
            ? [item.title_zh, item.title].filter((x) => x && x !== item.headline).join(' · ') || null
            : item.title_zh && item.title && item.title !== item.title_zh ? item.title : null;
          const slugs = (item.topics ?? []).filter((slug) => typeof slug === 'string');
          const published = minute(item.published_at);
          const facts = [item.form, boardBlank(item.duration) ? null : item.duration, published ? `${t('board.published')} ${published}` : null]
            .filter(Boolean).join(' · ');
          return h(
            'header',
            { className: 'ib-ihead', 'data-home': home ? 'true' : undefined },
            h(
              'div',
              { className: 'ib-kicker' },
              /* 首页的组头已经写了「首选」和日期，这里不重复。 */
              lead && !home ? h('span', { className: 'ib-badge' }, t('board.leadBadge')) : null,
              home ? null : h('span', { className: 'ib-kdate' }, [date, weekday(date)].filter(Boolean).join(' ')),
              boardBlank(item.reused_from) ? null : h('span', { className: 'ib-reused' }, tf('board.reused', { d: item.reused_from })),
              slugs.map((slug) => h(
                'button',
                {
                  key: slug, type: 'button', className: 'ib-tag', style: toneStyle(slug), title: topics[slug]?.desc,
                  onClick: () => pickTopic(slug),
                },
                h('span', { className: 'ib-dot', 'aria-hidden': 'true' }),
                topics[slug]?.short ?? topics[slug]?.name ?? slug,
              )),
            ),
            h(home ? 'h3' : 'h2', { className: 'ib-ititle', id: 'ib-read-title' }, boardTail(v2 ? item.headline : (item.title_zh || item.title))),
            original ? h('div', { className: 'ib-orig' }, `${t('board.origTitle')}：${original}`) : null,
            /* 主线：旧稿的观点摘要；新稿由摘要区承担，题头里不重复。首页首选卡片把它放在右栏。 */
            home || v2 || boardBlank(item.thesis) ? null : h('p', { className: 'ib-thesis' }, h('b', null, t('board.thesis')), item.thesis),
            item.guest ? h('div', { className: 'ib-who' }, item.guest) : null,
            item.show ? h('div', { className: 'ib-show' }, item.show) : null,
            h(
              'div',
              { className: 'ib-act' },
              home
                ? h('button', { type: 'button', className: 'ib-go', 'data-hk': 'lead', onClick: () => openItem(row, true, 'lead') }, `${t('board.continue')} →`)
                : null,
              Array.isArray(item.links) && item.links.length > 0
                ? h('div', { className: 'ib-links' }, item.links.map((link) => h(
                    'a',
                    { key: link.url, className: 'ib-link', href: link.url, target: '_blank', rel: 'noreferrer' },
                    `${link.label} ↗`,
                  )))
                : null,
              facts ? h('span', { className: 'ib-facts' }, facts) : null,
            ),
          );
        };

        /** 摘要总览：读到这里就能决定听不听、从哪听、能信几分。每行有内容才出现。 */
        const renderSummary = (row, brief = false) => {
          const { item, lead } = row;
          const v2 = isV2(item);
          const segments = renderSegments(lead, item);
          const tally = renderTally(item);
          const level = renderLevel(item);
          /* 新稿摘要区：核心判断加粗，bullets 两级。旧稿没有。 */
          const summaryCell = v2 && item.summary
            ? ['summary', t('board.summary'), h('div', { className: 'ib-sum2' },
                boardBlank(item.summary.core) ? null : h('p', { className: 'ib-core' }, h('b', null, item.summary.core)),
                (item.summary.bullets ?? []).length > 0
                  ? h('ul', { className: 'ib-bullets' }, item.summary.bullets.map((b, i) =>
                      h('li', { key: i }, h('b', null, `${b.label}：`), b.text)))
                  : null)]
            : null;
          const cells = [
            boardBlank(lead?.why) ? null : ['why', t('board.why'), lead.why],
            segments ? ['segments', t('board.segments'), segments] : null,
            summaryCell,
            /* 新稿的「与研究的关系」由 research 承担、获取状态进条末行表，这里不再重复。 */
            !v2 && !boardBlank(item.relevance) ? ['relevance', t('board.relevance'), item.relevance] : null,
            !v2 && (level || tally.length > 0 || !boardBlank(item.access))
              ? ['access', t('board.access'), [
                  level || tally.length > 0 ? h('div', { key: 'tally', className: 'ib-access' }, level, tally) : null,
                  boardBlank(item.access) ? null : item.access,
                ]]
              : null,
          ].filter(Boolean).filter(([id]) => !brief || id === 'why' || id === 'segments' || id === 'summary');
          if (cells.length === 0) return null;
          /* 摘要与获取状态两格的标签旁有说明：摘要的写法、材料等级的规则。 */
          const helpOf = { summary: 'summary', access: 'levels' };
          return h('dl', { className: 'ib-ledger ib-summary' }, cells.map(([id, label, content]) => [
            h('dt', { key: `${id}-t` }, label, helpOf[id] ? renderHelp(helpOf[id]) : null),
            h('dd', { key: `${id}-d` }, content),
          ]));
        };

        /** 论证链：把 3–5 个观点串起来的论证段，整段原样显示；chain_limit 有内容时在段落下面单独标出。 */
        const renderChain = (item) => {
          if (boardBlank(item.chain) && boardBlank(item.chain_limit)) return null;
          return h(
            'section',
            { className: 'ib-sec ib-chain' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.chain')), renderHelp('chain')),
            boardBlank(item.chain) ? null : h('p', { className: 'ib-chain-p' }, item.chain),
            boardBlank(item.chain_limit)
              ? null
              : h('dl', { className: 'ib-args ib-chain-limit' },
                  h('dt', { 'data-role': 'limit' }, t('board.chainLimit')),
                  h('dd', null, item.chain_limit)),
          );
        };

        const renderPoints = (item, key) => {
          const points = item.points ?? [];
          if (points.length === 0) return null;
          const argsOf = (point) => BOARD_ARGS.filter(([field]) => !boardBlank(point[field]));
          const hasArgs = points.some((point) => argsOf(point).length > 0);
          const isOpen = (index) => openArgs[`${key}#${index}`] ?? deepArgs;
          const allOpen = hasArgs && points.every((point, index) => argsOf(point).length === 0 || isOpen(index));
          return h(
            'section',
            { className: 'ib-sec ib-pts' },
            h(
              'div',
              { className: 'ib-sec-h' },
              h('h3', null, t('board.points')),
              renderHelp('points'),
              renderTally(item),
              hasArgs
                ? h('button', {
                    type: 'button',
                    className: 'ib-textbtn',
                    'aria-pressed': allOpen ? 'true' : 'false',
                    onClick: () => {
                      setDeepArgs(!allOpen);
                      /* 清掉这一条里逐点的开合记录，让全部观点跟随新的选择。 */
                      setOpenArgs((current) => Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith(`${key}#`))));
                    },
                  }, allOpen ? t('board.hideArgs') : t('board.showArgs'))
                : null,
            ),
            h(
              'ul',
              { className: 'ib-points' },
              points.map((point, index) => {
                const args = argsOf(point);
                const open = args.length > 0 && isOpen(index);
                return h(
                  'li',
                  { key: `${index}-${point.anchor ?? ''}` },
                  kindTag(point.kind),
                  h(
                    'span',
                    { className: 'ib-pt' },
                    point.text,
                    point.anchor && !boardBlank(point.anchor)
                      ? h('span', { className: 'ib-anchor' }, renderStamps(point.anchor, item.links))
                      : null,
                  ),
                  args.length > 0
                    ? h('button', {
                        type: 'button',
                        className: 'ib-argbtn',
                        'aria-expanded': open ? 'true' : 'false',
                        onClick: () => setOpenArgs((current) => ({ ...current, [`${key}#${index}`]: !open })),
                      },
                      h('span', { className: 'ib-caret', 'aria-hidden': 'true' }),
                      args.map(([, label]) => t(label)).join(' · '))
                    : null,
                  open
                    ? h('dl', { className: 'ib-args' }, args.map(([field, label]) => [
                        h('dt', { key: `${field}-t`, 'data-role': field }, t(label)),
                        h('dd', { key: `${field}-d` }, point[field]),
                      ]))
                    : null,
                );
              }),
            ),
          );
        };

        /** 研判：对这条材料本身的审读，四项直接展开，不再折叠。 */
        const renderNotes = (item) => {
          const notes = BOARD_NOTES.filter((field) => !boardBlank(item[field]));
          if (notes.length === 0) return null;
          return h(
            'section',
            { className: 'ib-sec ib-notes' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.notes'))),
            h('dl', { className: 'ib-ledger' }, notes.map((field) => [
              h('dt', { key: `${field}-t` }, t(`board.${field}`)),
              h('dd', { key: `${field}-d` }, item[field].trim()),
            ])),
          );
        };

        /** 风险里与最弱一环挂钩的那一条：step 等于 logic.weak。没有就返回 null。 */
        const weakRisk = (item) => {
          const weak = item.logic?.weak;
          return Number.isInteger(weak) ? (item.risks ?? []).find((r) => r && r.step === weak) ?? null : null;
        };

        /** 滚到阅读栏里的某个元素并把焦点给它：论述逻辑的最弱一环与风险之间互相跳。 */
        const jumpTo = (selector) => {
          const target = readRef.current?.querySelector(selector);
          if (!target) return;
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
          target.focus({ preventScroll: true });
        };

        /**
         * 论述逻辑（schema 2）：环节编号竖排，细线串起；最弱一环编号标红，
         * 与它挂钩的风险直接写在这一环下面，读者不必翻到风险区再对号。
         */
        const renderLogic = (item) => {
          const lg = item.logic;
          if (!lg || typeof lg !== 'object') return null;
          const steps = Array.isArray(lg.steps) ? lg.steps : [];
          /* 论证段落（logic.argument）：旧稿没有这个键，或写成空串、非字符串，就不显示这一段 */
          const argument = typeof lg.argument === 'string' && !boardBlank(lg.argument) ? lg.argument.trim() : '';
          if (steps.length === 0 && !argument) return null;
          const tied = weakRisk(item);
          return h(
            'section',
            { className: 'ib-sec ib-logic' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.logic')), renderHelp('logic'),
              steps.length > 0 ? h('span', { className: 'ib-sec-note' }, tf('board.logicSteps', { n: steps.length })) : null),
            steps.length === 0 ? null : h('ol', { className: 'ib-lchain' }, steps.map((step, i) => {
              const weak = i === lg.weak;
              return h(
                'li',
                { key: i, className: 'ib-lstep', 'data-weak': weak ? 'true' : undefined, id: weak ? 'ib-weak-step' : undefined, tabIndex: weak ? -1 : undefined },
                h('span', { className: 'ib-lnum', 'aria-hidden': 'true' }, i + 1),
                h('div', { className: 'ib-lbody' },
                  h('p', { className: 'ib-ltext' },
                    h('span', { className: 'ib-sr' }, tf('board.stepN', { n: i + 1 })),
                    step,
                    weak ? h('span', { className: 'ib-wtag' }, t('board.weak')) : null),
                  weak && tied
                    ? h('p', { className: 'ib-lwhy' }, h('b', null, tied.label), tied.text)
                    : null),
              );
            })),
            argument
              ? h('div', { className: 'ib-larg', id: 'ib-argument' },
                  h('h4', { className: 'ib-larg-h' }, t('board.argument')),
                  h('p', { className: 'ib-larg-p' }, argument))
              : null,
          );
        };

        /** 定位是不是时间戳：是就挂在判断句后面、可点开到那一刻；章节名之类的文字位置并进出处行。 */
        const isStamp = (text) => new RegExp(`^\\s*${BOARD_STAMP}(\\s*[-–—~]\\s*${BOARD_STAMP})?\\s*$`).test(String(text ?? ''));

        /** 二级证据与展望细节共用的「标签｜正文」两列表。 */
        const renderRowsTable = (rows, className = 'ib-ev') => (rows.length > 0
          ? h('dl', { className }, rows.map((row, ri) => [
              h('dt', { key: `${ri}-t` }, row.label),
              h('dd', { key: `${ri}-d` }, row.text, row.infer ? h('span', { className: 'ib-infer', title: t('board.blockDesc.infer') }, t('board.infer')) : null),
            ]))
          : null);

        /**
         * 主要观点（schema 2）：按 group 分组。每条一行判断句，左边是观点类型；
         * 下面是两列证据表（标签｜正文），最后一行灰字写出处，局限单独一行。证据整体可收起。
         */
        const renderViews = (item, key) => {
          const views = item.views ?? [];
          const claims = views.flatMap((g) => g.claims ?? []);
          if (claims.length === 0) return null;
          const asr = item.transcript?.source === 'asr';
          const hasEvidence = claims.some((c) => (c.evidence ?? []).length > 0);
          return h(
            'section',
            { className: 'ib-sec ib-views' },
            h(
              'div',
              { className: 'ib-sec-h' },
              h('h3', null, t('board.views')),
              renderHelp('views'),
              renderTally(item),
              hasEvidence
                ? h('button', {
                    type: 'button', className: 'ib-textbtn', 'aria-expanded': deepArgs ? 'true' : 'false',
                    onClick: () => setDeepArgs(!deepArgs),
                  }, deepArgs ? t('board.hideEvidence') : t('board.showEvidence'))
                : null,
            ),
            /* 各组共用一个网格：类型列取全条最宽的标签，判断句在所有组里左边齐。 */
            h('div', { className: 'ib-vgrid' }, views.map((g, gi) => [
              g.group ? h('h4', { key: `g${gi}`, className: 'ib-vgroup-h', 'data-first': gi === 0 ? 'true' : undefined }, g.group) : null,
              ...(g.claims ?? []).map((c, ci) => {
                const ev = c.evidence ?? [];
                const stamp = !boardBlank(c.anchor) && isStamp(c.anchor);
                const squash = (text) => String(text ?? '').replace(/\s+/g, '');
                const place = !boardBlank(c.anchor) && !stamp && !squash(c.basis).includes(squash(c.anchor)) ? String(c.anchor).trim() : null;
                const source = [boardBlank(c.basis) ? null : String(c.basis).trim(), place].filter(Boolean).join(' · ');
                return h(
                  'div',
                  { key: `${gi}-${ci}`, className: 'ib-vrow' },
                  h('span', { className: 'ib-vkind' }, kindTag(c.kind)),
                  h('div', { className: 'ib-vbody' },
                    h('p', { className: 'ib-vclaim' },
                      h('b', null, c.claim),
                      /* 机器转写的原话旁标「机器转写」（D1）。 */
                      c.kind === '原话' && asr ? h('span', { className: 'ib-asr' }, t('board.asr')) : null,
                      stamp ? h('span', { className: 'ib-anchor' }, renderStamps(c.anchor, item.links)) : null),
                    deepArgs ? renderRowsTable(ev) : null,
                    deepArgs && source ? h('p', { className: 'ib-vsrc' }, h('i', null, t('board.source')), source) : null,
                    boardBlank(c.limit) ? null : h('p', { className: 'ib-vlimit' }, h('i', null, t('board.limit')), c.limit)),
                );
              }),
            ])),
          );
        };

        /** 关键展望（schema 2）：左列主题，右列判断句，下面是检验节点等细节。 */
        const renderProspects = (item) => {
          const pros = item.prospects ?? [];
          if (pros.length === 0) {
            return item.access_level === 'title'
              ? h('section', { className: 'ib-sec ib-prospects' },
                  h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.prospects')), renderHelp('prospects')),
                  h('p', { className: 'ib-muted' }, t('board.noProspects')))
              : null;
          }
          return h(
            'section',
            { className: 'ib-sec ib-prospects' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.prospects')), renderHelp('prospects')),
            h('dl', { className: 'ib-pair' }, pros.map((p, i) => [
              h('dt', { key: `${i}-t` }, p.theme),
              h('dd', { key: `${i}-d` },
                h('p', { className: 'ib-pj' }, p.judgment, p.infer ? h('span', { className: 'ib-infer', title: t('board.blockDesc.infer') }, t('board.infer')) : null),
                renderRowsTable(p.details ?? [])),
            ])),
          );
        };

        /** 风险（schema 2）：左列标签，右列正文。挂在最弱一环的那条正文已写在论述逻辑里，这里只留跳转。 */
        const renderRisks = (item) => {
          const risks = item.risks ?? [];
          if (risks.length === 0) return null;
          const tied = weakRisk(item);
          const shownInLogic = Boolean(tied) && Array.isArray(item.logic?.steps) && item.logic.steps.length > 0;
          return h(
            'section',
            { className: 'ib-sec ib-risks' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.risks')), renderHelp('risks')),
            h('dl', { className: 'ib-pair' }, risks.map((r, i) => [
              h('dt', { key: `${i}-t` }, r.label),
              h('dd', { key: `${i}-d` },
                r === tied && shownInLogic
                  ? h('button', { type: 'button', className: 'ib-tojump', onClick: () => jumpTo('#ib-weak-step') },
                      h('span', { className: 'ib-wtag' }, t('board.weak')),
                      tf('board.tieSeen', { n: r.step + 1 }))
                  : h('p', { className: 'ib-pj' }, r.text,
                      Number.isInteger(r.step) ? h('span', { className: 'ib-tie ib-tie-s' }, tf('board.tie', { n: r.step + 1 })) : null)),
            ])),
          );
        };

        /** 条末行表（schema 2）：entities 分人物、公司与机构两行，相关标的单列；research、材料、关键词各一行。 */
        const renderNotesV2 = (item) => {
          const ents = item.entities ?? [];
          const persons = ents.filter((x) => x.kind === 'person' && x.role !== '相关标的');
          const orgs = ents.filter((x) => x.kind !== 'person' && x.role !== '相关标的');
          const picks = ents.filter((x) => x.role === '相关标的');
          const entCell = (list) => h('div', { className: 'ib-ents' }, list.map((x, i) => h(
            'span',
            { key: i, className: 'ib-ent' },
            x.name,
            h('i', null, x.role + (x.note ? `，${x.note}` : '')),
          )));
          const level = renderLevel(item);
          const asr = item.transcript?.source === 'asr';
          const rows = [
            persons.length > 0 ? ['eperson', t('board.entityPerson'), entCell(persons)] : null,
            orgs.length > 0 ? ['eorg', t('board.entityOrg'), entCell(orgs)] : null,
            picks.length > 0 ? ['picks', t('board.picks'), picks.map((x) => x.name).join('、')] : null,
            (item.research ?? []).length > 0
              ? ['research', t('board.research'), h('div', { className: 'ib-research' }, item.research.map((r, i) => h(
                  'p',
                  { key: i },
                  h('span', { className: 'ib-rowtag', style: toneStyle(r.topic) },
                    h('span', { className: 'ib-dot', 'aria-hidden': 'true' }),
                    topics[r.topic]?.short ?? topics[r.topic]?.name ?? r.topic),
                  ' ',
                  r.text,
                )))]
              : null,
            ['material', t('board.material'), h('div', { className: 'ib-access' },
              level,
              asr ? h('span', { className: 'ib-asr' }, t('board.asr')) : null,
              boardBlank(item.access) ? null : h('span', { className: 'ib-mat-text' }, item.access))],
            ...BOARD_NOTES_V2
              .filter((field) => !boardBlank(item[field]))
              .map((field) => [field, t(`board.${field}`), item[field].trim()]),
            (item.keywords ?? []).length > 0 ? ['keywords', t('board.keywords'), item.keywords.join(' · ')] : null,
          ].filter(Boolean);
          if (rows.length === 0) return null;
          return h(
            'section',
            { className: 'ib-sec ib-notes' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.endRows'))),
            h('dl', { className: 'ib-ledger' }, rows.map(([id, label, content]) => [
              h('dt', { key: `${id}-t` }, label, id === 'material' ? renderHelp('levels') : null),
              h('dd', { key: `${id}-d` }, content),
            ])),
          );
        };

        const renderItem = (row) => {
          const key = itemKey(row.date, row.item);
          const v2 = isV2(row.item);
          return h(
            'div',
            { className: 'ib-read-in', key },
            renderHead(row),
            renderSummary(row),
            v2 ? renderLogic(row.item) : renderChain(row.item),
            v2 ? renderViews(row.item, key) : renderPoints(row.item, key),
            v2 ? renderProspects(row.item) : null,
            v2 ? renderRisks(row.item) : null,
            v2 ? renderNotesV2(row.item) : renderNotes(row.item),
          );
        };

        /** 列表栏的一行：只放选择用得上的东西，即题目、来源、相关人物或机构、观点类型构成、时长、是否沿用、主题。 */
        const renderRow = (row, index) => {
          const { item, lead, date, ordinal } = row;
          const current = index === curIndex;
          const slugs = (item.topics ?? []).filter((slug) => typeof slug === 'string');
          return h(
            'button',
            {
              type: 'button',
              key: itemKey(date, item),
              className: 'ib-row',
              'data-idx': index,
              'data-ord': ordinal ? 'true' : 'false',
              'aria-current': current ? 'true' : undefined,
              'aria-controls': 'ib-read',
              tabIndex: current ? 0 : -1,
              onClick: () => select(index, { read: true }),
            },
            ordinal ? h('span', { className: 'ib-ord', 'aria-hidden': 'true' }, String(ordinal)) : null,
            h(
              'span',
              { className: 'ib-row-main' },
              lead ? h('span', { className: 'ib-badge' }, t('board.leadBadge')) : null,
              h('span', { className: 'ib-row-title' }, boardTail(isV2(item) ? item.headline : (item.title_zh || item.title))),
              /* 题目下面标来源与相关人物或机构，主线留在阅读栏里读。 */
              item.show ? h('span', { className: 'ib-row-show' }, item.show) : null,
              item.guest ? h('span', { className: 'ib-row-who' }, item.guest) : null,
              h(
                'span',
                { className: 'ib-row-meta' },
                renderLevel(item),
                renderTally(item),
                boardBlank(item.duration) ? null : h('span', null, item.duration),
                /* 前一天已经出现过的条目标出来，读过的可以直接跳过。 */
                boardBlank(item.reused_from) ? null : h('span', { className: 'ib-reused', title: item.reused_from }, tf('board.reused', { d: item.reused_from.replace(/^\d{4}-/, '') })),
                slugs.map((slug) => h('span', { key: slug, className: 'ib-rowtag', style: toneStyle(slug) },
                  h('span', { className: 'ib-dot', 'aria-hidden': 'true' }), topics[slug]?.short ?? topics[slug]?.name ?? slug)),
              ),
            ),
          );
        };

        const renderTopics = () => h(
          'div',
          { className: 'ib-chips', role: 'group', 'aria-label': t('board.topics') },
          h('button', {
            type: 'button',
            className: 'ib-chip',
            'aria-pressed': topic === 'all' ? 'true' : 'false',
            onClick: () => pickTopic('all'),
          }, t('board.allTopics'), h('span', { className: 'ib-chip-n' }, String(totalItems))),
          Object.entries(topics).map(([slug, meta]) => {
            const count = topicCount(slug);
            return h('button', {
              key: slug,
              type: 'button',
              className: 'ib-chip',
              'data-tone': meta.color ? 'true' : 'false',
              'aria-pressed': topic === slug ? 'true' : 'false',
              style: toneStyle(slug),
              title: meta.desc,
              onClick: () => pickTopic(slug),
            },
            h('span', { className: 'ib-dot', 'aria-hidden': 'true' }),
            meta.short ?? meta.name ?? slug,
            /* 条数是跨日合计；0 条写「暂无」，点进去是空状态说明。 */
            h('span', { className: 'ib-chip-n' }, count === 0 ? t('board.topicZero') : String(count)));
          }),
        );

        /* ---------- 第二轮新增：品牌、全局导航、首页、口径页 ---------- */

        /** 刊名前面的图记：与侧栏入口同一条 path（BOARD_MARK），用 currentColor 画，随宿主深浅变化。 */
        const renderMark = () => h(
          'svg',
          { className: 'ib-mark', viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' },
          h('path', { d: BOARD_MARK }),
        );

        /** 品牌名：首页是刊头，内页是回首页的按钮。西文与中文之间留一条细缝，不插空格。 */
        const renderBrand = (home) => {
          const name = String(t('board.title'));
          const split = /^([\x20-\x7e]+?)([^\x00-\x7f].*)$/.exec(name);
          const word = h('span', { className: 'ib-wordmark' }, split ? [split[1], h('i', { key: 'cjk' }, split[2])] : name);
          return h('h1', { className: 'ib-brandline' }, home
            ? h('span', { className: 'ib-brand' }, renderMark(), word)
            : h('button', {
                type: 'button', className: 'ib-brand', title: t('board.brandHome'),
                'aria-label': `${name} · ${t('board.brandHome')}`, onClick: () => go('home'),
              }, renderMark(), word));
        };

        /**
         * 全局导航：四种页面。主题与日期是「简报」页的两种取法，放在简报页的工具行和首页的模块里。
         * 公司追踪紧挨议题交锋；没有 companies.json 时这个入口不出现。
         */
        const renderNav = () => h(
          'nav',
          { className: 'ib-nav', 'aria-label': t('board.navLabel') },
          [['home', 'board.navHome'], ['brief', 'board.navBrief'], ['debate', 'board.navDebate'], ['company', 'board.navCompany']]
            .filter(([id]) => id !== 'company' || companyList.length > 0)
            .map(([id, label]) => h('button', {
              key: id, type: 'button', className: 'ib-navbtn',
              'aria-current': shown === id ? 'page' : undefined,
              disabled: (id === 'brief' && days.length === 0) || (id === 'debate' && debateList.length === 0),
              onClick: () => go(id),
            }, t(label))),
        );

        const renderActions = () => h(
          'div',
          { className: 'ib-actions' },
          loadedAt
            ? h('span', { className: 'ib-loaded' }, tf('board.loadedAt', {
                t: `${String(loadedAt.getHours()).padStart(2, '0')}:${String(loadedAt.getMinutes()).padStart(2, '0')}`,
              }))
            : null,
          h('button', { type: 'button', className: 'ib-btn', disabled: busy, onClick: load },
            busy && data !== null ? t('board.refreshing') : t('board.refresh')),
        );

        /** 内页的页头：一行，与改版前等高。 */
        const renderTop = () => h(
          'header',
          { className: 'ib-top' },
          h('div', { className: 'ib-topl' }, renderBrand(shown === 'home'), renderNav()),
          renderActions(),
        );

        /** 首页的刊名区：品牌名与导航 → 一句说明。不依赖数据，读取中和读取失败时也在。 */
        const renderMast = () => h(
          'header',
          { className: 'ib-mast' },
          renderTop(),
          h('p', { className: 'ib-claim' }, t('board.claim')),
        );

        /** 「11月19日」这样的短日期；词条 board.md 决定月日的写法。 */
        const monthDay = (date) => {
          const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
          return match ? tf('board.md', { m: Number(match[1]), d: Number(match[2]) }) : String(date ?? '');
        };

        /**
         * 近 7 天里不重复的条目：从最新一期往前数 7 天，沿用自窗口内某一期的条目只在首发那天算一次。
         * 三张内容卡片与右栏用同一个时间窗。
         */
        const weekRows = () => {
          const stamp = (date) => new Date(`${date}T00:00:00`).getTime();
          const latest = stamp(days[0].date);
          const recent = days.filter((entry) => { const gap = Math.round((latest - stamp(entry.date)) / 86400000); return gap >= 0 && gap < 7; });
          const dates = recent.map((entry) => entry.date);
          return recent.flatMap((entry) => dayRows(entry))
            .filter((row) => boardBlank(row.item.reused_from) || !dates.includes(row.item.reused_from));
        };

        /** 方格上的浮层：题目、日期与节目、落在哪一档、明确还是模糊、一句依据。位置夹在卡片宽度之内。 */
        const showTip = (event, card, mark) => {
          const box = event.currentTarget.closest('.ib-card');
          if (!box) return;
          const outer = box.getBoundingClientRect();
          const inner = event.currentTarget.getBoundingClientRect();
          const width = Math.min(300, outer.width - 20);
          setTip({
            card, key: mark.key, mark, width,
            left: Math.max(10, Math.min(outer.width - width - 10, inner.left - outer.left + inner.width / 2 - width / 2)),
            bottom: outer.bottom - inner.top + 8,
          });
        };

        /** 方格之间用方向键移动，一张卡片只占一个 Tab 位。 */
        const onMarkKeys = (event) => {
          const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
          if (step === 0) return;
          const marks = [...event.currentTarget.querySelectorAll('.ib-sq')];
          const next = marks[marks.indexOf(document.activeElement) + step];
          if (!next) return;
          event.preventDefault();
          next.focus();
        };

        /**
         * 内容卡片：一个问题、一句结论、一条分档的轴。每个方格是一条访谈，落在它被标注的那一档上。
         * 实心是最新一期的条目，灰是此前几天的，空心是「模糊」（材料里没有直说，由编者推断）。
         * 方格悬浮或聚焦时显示题目与依据，点开进这一条的阅读栏。数据来自条目的 signals 字段，没有就整张不出现。
         * @param {'focus'|'outlook'|'voice'} field - signals 里的哪一项。
         * @param {Array<object>} wrows - 时间窗内不重复的条目。
         * @returns {object|null} the card element.
         */
        const renderSignalCard = (field, wrows) => {
          const order = BOARD_SIGNALS[field];
          const marks = wrows
            .map((row) => ({ row, signal: boardSignal(row.item, field), key: `${field}-${row.date}-${row.item.id}`, fresh: row.date === days[0].date }))
            .filter((mark) => mark.signal !== null);
          if (marks.length === 0) return null;
          const groups = order.map((value) => marks.filter((mark) => mark.signal.v === value)
            .sort((a, b) => Number(b.fresh) - Number(a.fresh) || (a.row.date < b.row.date ? 1 : -1)));
          const most = Math.max(...groups.map((group) => group.length));
          const tops = order.filter((value, index) => groups[index].length === most);
          const label = (value) => t(`board.sig.${field}.${value}`);
          const settled = tops.length === 1 && most * 2 > marks.length;
          const silent = wrows.length - marks.length;
          const first = groups.find((group) => group.length > 0)?.[0]?.key;
          return h(
            'section',
            { className: 'ib-card', key: field, 'aria-labelledby': `ib-card-${field}` },
            h('h3', { className: 'ib-card-q', id: `ib-card-${field}` }, t(`board.sigQ.${field}`), field === 'voice' ? renderHelp('voices') : null),
            h('p', { className: 'ib-card-h' },
              h('b', null, settled ? tf('board.sigMain', { k: label(tops[0]) }) : tops.map(label).join(' / ')),
              h('span', null, [
                settled
                  ? tf('board.cardShare', { n: most, m: marks.length })
                  : tf('board.sigSplit', { r: groups.map((group) => group.length).filter(Boolean).sort((a, b) => b - a).join(' : ') }),
                silent > 0 ? tf('board.sigSilent', { n: silent }) : null,
              ].filter(Boolean).join(' · '))),
            h('div', { className: 'ib-axis', style: { '--n': order.length }, onKeyDown: onMarkKeys }, order.map((value, index) => h(
              'div',
              { className: 'ib-slot', key: value, 'data-top': groups[index].length === most ? 'true' : undefined },
              h('div', { className: 'ib-slot-marks' },
                h('div', { className: 'ib-sqs' }, groups[index].map((mark) => h('button', {
                  key: mark.key, type: 'button', className: 'ib-sq', 'data-hk': `sq-${mark.key}`,
                  'data-w': mark.fresh ? 'new' : 'old', 'data-clear': mark.signal.clear ? 'true' : 'false',
                  tabIndex: mark.key === first ? 0 : -1,
                  'aria-label': `${mark.row.item.title_zh || mark.row.item.title}，${label(value)}${mark.signal.clear ? '' : `（${t('board.legendVague')}）`}`,
                  onClick: () => { setTip(null); openItem(mark.row, false, `sq-${mark.key}`); },
                  onMouseEnter: (event) => showTip(event, field, mark),
                  onFocus: (event) => showTip(event, field, mark),
                  onMouseLeave: () => setTip(null),
                  onBlur: () => setTip(null),
                })))),
              h('div', { className: 'ib-slot-tick', 'aria-hidden': 'true' }),
              /* 轴上用短档名，结论、筛选和浮层用全称。 */
              h('div', { className: 'ib-slot-label', title: label(value) }, t(`board.sigAxis.${field}.${value}`), groups[index].length > 0 ? h('b', null, ` ${groups[index].length}`) : null),
            ))),
            tip?.card === field
              ? h(
                  'div',
                  { className: 'ib-tip', role: 'tooltip', style: { left: `${tip.left}px`, bottom: `${tip.bottom}px`, width: `${tip.width}px` } },
                  h('b', null, tip.mark.row.item.title_zh || tip.mark.row.item.title),
                  h('span', null, [
                    monthDay(tip.mark.row.date),
                    boardShow(tip.mark.row.item.show),
                    tip.mark.row.lead ? t('board.leadBadge') : null,
                  ].filter(Boolean).join(' · ')),
                  h('span', null,
                    h('i', null, `${label(tip.mark.signal.v)} · ${tip.mark.signal.clear ? t('board.legendClear') : t('board.legendVague')}`),
                    boardBlank(tip.mark.signal.why) ? null : `　${tip.mark.signal.why}`),
                )
              : null,
          );
        };

        /** 首选卡片：左边是题头（与阅读栏同一组件）；新稿右栏放今日主线、核心判断与前三条 bullets，旧稿右栏放主线，没有主线才退回推荐理由与片段。 */
        const renderLeadCard = (row) => {
          const v2 = isV2(row.item);
          const entry = days.find((one) => one.date === row.date);
          const theme = v2 && !boardBlank(entry?.cover?.theme) ? entry.cover.theme : null;
          const aside = v2
            ? h('dl', { className: 'ib-ledger ib-summary ib-lead-thesis' },
                [
                  theme ? [h('dt', { key: 'theme-t' }, t('board.theme')), h('dd', { key: 'theme-d' }, theme)] : null,
                  [h('dt', { key: 'sum-t' }, t('board.summary')),
                   h('dd', { key: 'sum-d' }, h('div', { className: 'ib-sum2' },
                     boardBlank(row.item.summary?.core) ? null : h('p', { className: 'ib-core' }, h('b', null, row.item.summary.core)),
                     (row.item.summary?.bullets ?? []).length > 0
                       ? h('ul', { className: 'ib-bullets' }, row.item.summary.bullets.slice(0, 3).map((b, i) =>
                           h('li', { key: i }, h('b', null, `${b.label}：`), b.text)))
                       : null))],
                ].filter(Boolean))
            : (boardBlank(row.item.thesis)
              ? null
              : h('dl', { className: 'ib-ledger ib-summary ib-lead-thesis' },
                  h('dt', null, t('board.thesis')),
                  h('dd', null, row.item.thesis))) ?? renderSummary(row, true);
          return h(
            'section',
            { className: 'ib-card ib-leadcard', 'aria-labelledby': 'ib-card-lead' },
            h('h3', { className: 'ib-card-q', id: 'ib-card-lead' }, t('board.homeLead')),
            h('div', { className: 'ib-lead2', 'data-solo': aside ? undefined : 'true' },
              h('div', null, renderHead(row, true)),
              aside ? h('div', { className: 'ib-lead2-b' }, aside) : null),
          );
        };

        /** 首页列表的三组筛选与节目下拉。形式由 form 的文字归成三类，一条可以同时属于两类。 */
        const renderFilters = (shows, hasVoice) => {
          const chip = (group, value, label, extra = {}) => h('button', {
            key: value, type: 'button', className: 'ib-chip',
            'aria-pressed': hf[group] === value ? 'true' : 'false',
            onClick: () => setHf((current) => ({ ...current, [group]: value })),
            ...extra,
          }, label);
          return h(
            'div',
            { className: 'ib-filters' },
            h('div', { className: 'ib-frow' },
              h('span', { className: 'ib-flabel', id: 'ib-f-form' }, t('board.filterForm')),
              h('div', { className: 'ib-seg', role: 'group', 'aria-labelledby': 'ib-f-form' },
                chip('form', 'all', t('board.filterAll')),
                BOARD_FORMS.map(([id]) => chip('form', id, t(`board.form.${id}`)))),
              shows.length > 1
                ? h('select', {
                    className: 'ib-select', value: hf.show, 'aria-label': t('board.filterShowLabel'),
                    onChange: (event) => { const value = event.target.value; setHf((current) => ({ ...current, show: value })); },
                  },
                  h('option', { value: 'all' }, t('board.filterShow')),
                  shows.map(([name, count]) => h('option', { key: name, value: name }, `${name} · ${count}`)))
                : null),
            /* 第二行：条目带视角标注时按「这是谁的观点」筛；台账还没有这个字段时退回材料等级。 */
            hasVoice
              ? h('div', { className: 'ib-frow' },
                  h('span', { className: 'ib-flabel' }, h('span', { id: 'ib-f-voice' }, t('board.filterVoice')), renderHelp('voices')),
                  h('div', { className: 'ib-fchips', role: 'group', 'aria-labelledby': 'ib-f-voice' },
                    chip('voice', 'all', t('board.filterAll')),
                    BOARD_SIGNALS.voice.map((value) => chip('voice', value, t(`board.sig.voice.${value}`), { title: t(`board.sigDesc.voice.${value}`) }))))
              : h('div', { className: 'ib-frow' },
                  h('span', { className: 'ib-flabel' }, h('span', { id: 'ib-f-level' }, t('board.filterLevel')), renderHelp('levels')),
                  h('div', { className: 'ib-fchips', role: 'group', 'aria-labelledby': 'ib-f-level' },
                    chip('level', 'all', t('board.filterAll')),
                    BOARD_LEVEL.map((level) => chip('level', level, t(`board.level.${level}`))))),
            h('div', { className: 'ib-frow' },
              h('span', { className: 'ib-flabel', id: 'ib-f-topic' }, t('board.filterTopic')),
              h('div', { className: 'ib-fchips', role: 'group', 'aria-labelledby': 'ib-f-topic' },
                chip('topic', 'all', t('board.filterAll')),
                Object.entries(topics).map(([slug, meta]) => chip('topic', slug, [
                  h('span', { key: 'dot', className: 'ib-dot', 'aria-hidden': 'true' }), meta.short ?? meta.name ?? slug,
                ], { 'data-tone': meta.color ? 'true' : 'false', style: toneStyle(slug), title: meta.desc })))),
          );
        };

        /** 首页列表的一行：左边节目，右边题目、一行属性、主线摘要。点开进阅读栏。 */
        const renderFeedItem = (row) => {
          const { item, lead, date } = row;
          const hk = `row-${date}-${item.id}`;
          const slugs = (item.topics ?? []).filter((slug) => typeof slug === 'string');
          /* 来源一格：有节目名写节目名；没有就写受访者，「姓名（职务）」拆成姓名一行、职务一行，窄格里不再把整串加粗折成三行。 */
          const srcShow = boardShow(item.show);
          const guest = String(item.guest ?? '');
          const guestParts = /^([^（(]+)[（(]([^（()）]+)[）)]$/.exec(guest);
          return h(
            'button',
            { type: 'button', key: hk, className: 'ib-item', 'data-hk': hk, onClick: () => openItem(row, false, hk) },
            h('span', { className: 'ib-item-src' }, srcShow || (guestParts
              ? [guestParts[1].trim(), h('span', { key: 'role', className: 'ib-item-role' }, guestParts[2])]
              : guest)),
            h(
              'span',
              { className: 'ib-item-main' },
              h('span', { className: 'ib-item-title' }, boardTail(isV2(item) ? item.headline : (item.title_zh || item.title))),
              h(
                'span',
                { className: 'ib-item-meta' },
                lead ? h('span', { className: 'ib-badge' }, t('board.leadBadge')) : null,
                boardSignal(item, 'voice')
                  ? h('span', { className: 'ib-voice', title: t(`board.sigDesc.voice.${boardSignal(item, 'voice').v}`) }, t(`board.sig.voice.${boardSignal(item, 'voice').v}`))
                  : null,
                item.form ? h('span', null, item.form) : null,
                renderLevel(item),
                slugs.map((slug) => h('span', { key: slug, className: 'ib-rowtag', style: toneStyle(slug) },
                  h('span', { className: 'ib-dot', 'aria-hidden': 'true' }), topics[slug]?.short ?? topics[slug]?.name ?? slug)),
                boardBlank(item.duration) ? null : h('span', null, item.duration),
                boardBlank(item.reused_from) ? null : h('span', { className: 'ib-reused', title: item.reused_from }, tf('board.reused', { d: item.reused_from.replace(/^\d{4}-/, '') })),
              ),
              /* 新稿标题已是判断句，下行只标来源与相关人物，不再重复主线。 */
              isV2(item) || boardBlank(item.thesis) ? null : h('span', { className: 'ib-item-sum' }, h('b', null, t('board.thesis')), item.thesis),
            ),
          );
        };

        /**
         * 右栏：最近 7 天四条研究线各有几条，与前 7 天比多了还是少了，来自哪些节目。点一条筛选左边的列表。
         * 前 7 天没有简报时不写对比。条数是跨日合计，一条可属多条研究线。
         */
        const renderRail = () => {
          const stamp = (date) => new Date(`${date}T00:00:00`).getTime();
          const latest = stamp(days[0].date);
          const within = (from, to) => days.filter((entry) => {
            const gap = Math.round((latest - stamp(entry.date)) / 86400000);
            return gap >= from && gap < to;
          });
          const recent = within(0, 7);
          const before = within(7, 14);
          const pick = (list, slug) => list.flatMap((entry) => (entry.items ?? []).filter((item) => (item.topics ?? []).includes(slug)));
          const stats = Object.entries(topics).map(([slug, meta]) => {
            const items = pick(recent, slug);
            return { slug, meta, count: items.length, prev: pick(before, slug).length, shows: [...new Set(items.map((item) => boardShow(item.show)).filter(Boolean))] };
          });
          const scale = Math.max(1, ...stats.map((entry) => Math.max(entry.count, entry.prev)));
          const start = new Date(latest - 6 * 86400000);
          const range = {
            a: tf('board.md', { m: start.getMonth() + 1, d: start.getDate() }),
            b: monthDay(days[0].date),
          };
          return h(
            'aside',
            { className: 'ib-rail', 'aria-labelledby': 'ib-rail-h' },
            h('h2', { className: 'ib-rail-h', id: 'ib-rail-h' }, t('board.rail')),
            h('p', { className: 'ib-rail-sub' }, tf(before.length > 0 ? 'board.railSubCmp' : 'board.railSub', range)),
            h('ul', { className: 'ib-rail-list' }, stats.map((entry) => {
              const delta = entry.count - entry.prev;
              const inner = [
                h('span', { key: 'name', className: 'ib-rail-name', style: toneStyle(entry.slug) },
                  h('span', { className: 'ib-dot', 'aria-hidden': 'true' }), entry.meta.name ?? entry.meta.short ?? entry.slug),
                h('span', { key: 'n', className: 'ib-rail-n' },
                  h('b', null, entry.count === 0 ? t('board.topicZero') : String(entry.count)),
                  before.length > 0
                    ? h('span', null, delta === 0 ? t('board.railFlat') : `${delta > 0 ? '↑' : '↓'}${Math.abs(delta)}`)
                    : null),
                h('span', { key: 'bar', className: 'ib-rail-bar', 'aria-hidden': 'true' },
                  h('i', { style: { width: `${(entry.count / scale) * 100}%` } }),
                  before.length > 0 ? h('u', { style: { left: `${(entry.prev / scale) * 100}%` } }) : null),
                h('span', { key: 'src', className: 'ib-rail-src' }, entry.shows.length > 0
                  ? tf('board.railShows', { n: entry.shows.length, list: entry.shows.slice(0, 4).join(t('board.listSep')) }) + (entry.shows.length > 4 ? t('board.railEtc') : '')
                  : entry.meta.desc ?? ''),
              ];
              return h('li', { key: entry.slug }, entry.count === 0
                ? h('div', { className: 'ib-rail-row', 'data-zero': 'true' }, inner)
                : h('button', {
                    type: 'button', className: 'ib-rail-row', 'aria-pressed': hf.topic === entry.slug ? 'true' : 'false', title: entry.meta.desc,
                    onClick: () => setHf((current) => ({ ...current, topic: current.topic === entry.slug ? 'all' : entry.slug })),
                  }, inner));
            })),
          );
        };

        /**
         * 今日核心判断一览（schema 2）：最新一期专用。五栏同一张网格，行 display:contents 共用行轨，
         * 行线贯通；900 以下每条一块堆叠，对齐样式不生效。与静态页 render.py 的 overview_html 同一张表。
         */
        const renderOverview = (entry) => {
          const items = entry?.items ?? [];
          if (!isV2Day(entry) || items.length === 0) return null;
          const leadId = entry.lead?.id;
          const cell = (cls, content, key) => h('div', { key, className: cls }, content);
          return h(
            'section',
            { className: 'ib-ovsec', 'aria-labelledby': 'ib-ov-h' },
            h('h3', { id: 'ib-ov-h', className: 'ib-ov-h' }, t('board.overview')),
            h(
              'div',
              { className: 'ib-ov', role: 'table' },
              h('div', { className: 'ib-ov-r ib-ov-head', role: 'row' },
                cell('ib-ov-no', '#', 'h0'),
                cell('ib-ov-src', t('board.ovSrc'), 'h1'),
                cell('ib-ov-j', t('board.ovJudge'), 'h2'),
                cell('ib-ov-p', t('board.ovProspect'), 'h3'),
                cell('ib-ov-m', t('board.ovMeta'), 'h4')),
              items.map((item, n) => {
                const row = { date: entry.date, item, lead: item.id === leadId ? entry.lead : null, ordinal: n + 1 };
                const pros = item.prospects ?? [];
                const hk = `ov-${entry.date}-${item.id}`;
                const showName = boardShow(item.show);
                const guestName = (item.guest ?? '').split('（')[0].split('｜')[0].trim();
                const sigs = ['focus', 'outlook', 'voice'].map((field) => {
                  const s = boardSignal(item, field);
                  if (!s) return null;
                  return h('span', {
                    key: field,
                    className: `ib-sigtag${s.clear ? '' : ' ib-sig-infer'}`,
                    title: s.why + (s.clear ? '' : `（${t('board.infer')}）`),
                  }, t(`board.sig.${field}.${s.v}`));
                });
                return h(
                  'div',
                  { key: item.id, className: 'ib-ov-r', role: 'row' },
                  cell('ib-ov-no', h('button', {
                    type: 'button', className: 'ib-ov-link', 'data-hk': hk,
                    onClick: () => openItem(row, false, hk),
                  }, BOARD_CIRCLED[n] ?? String(n + 1)), 'no'),
                  /* 节目名在前、受访者在后；简报没写节目名时，受访者顶上来做这一格的第一行。 */
                  cell('ib-ov-src', [
                    showName ? h('b', { key: 's' }, showName) : null,
                    guestName ? h(showName ? 'span' : 'b', { key: 'g' }, guestName) : null,
                    item.id === leadId ? h('span', { key: 'l', className: 'ib-badge' }, t('board.leadBadge')) : null,
                  ], 'src'),
                  cell('ib-ov-j', h('button', {
                    type: 'button', className: 'ib-ov-jbtn', 'data-hk': `${hk}-j`,
                    onClick: () => openItem(row, false, `${hk}-j`),
                  }, h('b', null, item.headline), h('span', null, item.summary?.core)), 'j'),
                  cell('ib-ov-p', pros.length > 0
                    ? [h('b', { key: 't' }, `${pros[0].theme}。`), pros[0].judgment]
                    : h('span', { className: 'ib-muted' }, t('board.noProspects')), 'p'),
                  cell('ib-ov-m', [renderLevel(item), ...sigs], 'm'),
                );
              }),
            ),
          );
        };

        /** 活跃与降温两组议题；议题交锋页和首页的议题索引共用。 */
        const debActive = debateList.filter((one) => one.status !== 'cooling');
        const debCooling = debateList.filter((one) => one.status === 'cooling');
        /** 议题的稳定标识：有 id 用 id，没有就用它在文件里的位置。 */
        const debId = (one) => String(one.id ?? `n${debateList.indexOf(one)}`);
        /** 一个议题的各方按立场分组，保持文件里的先后。 */
        const debStances = (one) => {
          const stances = [];
          for (const side of one.sides) {
            if (!side || typeof side !== 'object') continue;
            const name = boardBlank(side.stance) ? t('board.debNoStance') : String(side.stance);
            let group = stances.find((entry) => entry.name === name);
            if (!group) { group = { name, sides: [] }; stances.push(group); }
            group.sides.push(side);
          }
          return stances;
        };
        /** 议题的范围说明：几个在交锋、几个降温、取近几天的访谈、哪天更新。 */
        const debScopeText = (withWindow) => [
          tf('board.debScope', { n: debActive.length }),
          debCooling.length > 0 ? tf('board.debCoolCount', { n: debCooling.length }) : null,
          withWindow && Number.isFinite(data?.debates?.window_days) ? tf('board.debWindow', { n: data.debates.window_days }) : null,
          data?.debates?.updated ? tf('board.debUpdated', { d: monthDay(data.debates.updated) }) : null,
        ].filter(Boolean);

        /** 一方的说法落在哪一期哪一条；看板里没有那一期（超出 90 期或数据缺失）时为 null，只显示文字。 */
        const debSideRow = (side) => {
          const entry = days.find((one) => one.date === side?.date);
          const item = entry?.items?.find((it) => it.id === side?.item);
          if (!item) return null;
          return { date: entry.date, item, lead: entry.lead?.id === item.id ? entry.lead : null, ordinal: entry.items.indexOf(item) + 1 };
        };

        /**
         * 打开总结弹窗：显示日更任务写进 debates.json 的 AI 总结，看板不发模型请求。
         * @param {'one'|'all'} mode - 单个议题，或全部活跃议题的总览。
         * @param {object|null} one - 单个议题；mode 为 all 时为 null。
         * @param {EventTarget|null} from - 打开弹窗的按钮，关闭后焦点还给它。
         */
        const openSummary = (mode, one, from) => {
          sumFrom.current = from ?? null;
          setSum({ mode, id: one ? debId(one) : null, open: {}, copy: null, text: '', box: false });
        };
        const closeSummary = (refocus = true) => {
          setSum(null);
          const from = sumFrom.current;
          sumFrom.current = null;
          if (refocus && from && typeof from.focus === 'function') setTimeout(() => from.focus({ preventScroll: true }), 0);
        };
        /** 弹窗里点人名：关掉弹窗进那一条；Esc 回来时焦点落在打开弹窗的那个按钮上。 */
        const openSideItem = (row) => {
          const key = sumFrom.current?.getAttribute?.('data-hk') ?? null;
          closeSummary(false);
          openItem(row, false, key);
        };
        /** 弹窗对应的议题：单个议题按 id 找回，全部时取活跃议题。数据刷新后议题没了就是空数组。 */
        const sumDebates = () => {
          if (!sum) return [];
          if (sum.mode === 'one') return debateList.filter((one) => debId(one) === sum.id);
          return debActive;
        };
        /** 兜底：生成提示词并复制；剪贴板不可用时在弹窗里放出文本框并全选，按 Ctrl+C 手动复制。 */
        const copyPrompt = async () => {
          if (!sum) return;
          const list = sum.mode === 'one' ? sumDebates() : [...debActive, ...debCooling];
          const text = debatePrompt(list, {
            paths: data?.paths ?? null, days, updated: data?.debates?.updated, windowDays: data?.debates?.window_days,
          });
          let copy = 'manual';
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(text);
              copy = 'copied';
            }
          } catch {
            copy = 'manual';
          }
          setSum((current) => (current ? { ...current, copy, text, box: current.box || copy === 'manual' } : current));
          if (copy === 'manual') requestAnimationFrame(selectPrompt);
        };
        const selectPrompt = () => {
          const box = sumText.current;
          if (!box) return;
          box.focus({ preventScroll: true });
          /* 反向全选：光标落在开头，文本框不会滚到末尾，读起来从标题开始。 */
          box.setSelectionRange(0, box.value.length, 'backward');
          box.scrollTop = 0;
        };
        /* 弹窗打开时焦点进弹窗，Esc 才能关；剪贴板写不进时全选提示词，再试一次 execCommand('copy')。 */
        React.useEffect(() => {
          if (!sum) return;
          if (sum.copy === null) { sumBox.current?.focus({ preventScroll: true }); return; }
          if (sum.copy !== 'manual') return;
          selectPrompt();
          let ok = false;
          try { ok = Boolean(document.execCommand?.('copy')); } catch { ok = false; }
          if (ok) setSum((current) => (current ? { ...current, copy: 'copied' } : current));
          else selectPrompt();
        }, [sum?.mode, sum?.id, sum?.copy, sum?.text]);

        /* 量出弹窗正文的滚动条宽度（覆盖式滚动条为 0），写进 --ib-sbw，正文行线的右端与题头、页脚对齐。 */
        React.useLayoutEffect(() => {
          const box = sumBox.current;
          if (!box || typeof ResizeObserver !== 'function') return undefined;
          const measure = () => {
            const body = box.querySelector('.ib-sum-body');
            if (body) body.style.setProperty('--ib-sbw', `${Math.max(0, body.offsetWidth - body.clientWidth)}px`);
          };
          measure();
          const observer = new ResizeObserver(measure);
          observer.observe(box);
          const body = box.querySelector('.ib-sum-body');
          if (body?.firstElementChild) observer.observe(body.firstElementChild);
          return () => observer.disconnect();
        });

        /** 状态提示：立场变了总结还没重写，或者还没有总结。 */
        const sumFlag = (state, kind) => (state === 'fresh' ? null
          : h('p', { className: 'ib-sum-flag', 'data-state': state }, t(state === 'stale' ? `board.sumStale${kind}` : `board.sumMissing${kind}`)));
        /** 行内的小标签，用在全部议题的列表里。 */
        const sumTag = (state) => (state === 'fresh' ? null
          : h('span', { className: 'ib-sum-tag', 'data-state': state }, t(state === 'stale' ? 'board.sumTagStale' : 'board.sumTagMissing')));

        /**
         * 一个议题的总结正文：同一张标签网格里依次是分歧实质、哪方证据更硬、下一步追什么、检验节点、各方立场，
         * 标签列同宽，行线贯通。withCrux 为假时不重复分歧实质（全部议题的列表里，分歧实质已经写在议题名下面）。
         */
        const renderSumBody = (one, withCrux) => {
          const { summary } = debateSummary(one);
          const key = `sum-${debId(one)}`;
          const rows = [];
          if (summary) {
            if (withCrux && summary.crux) rows.push(['crux', t('board.sumCrux'), h('p', { className: 'ib-sum-lead' }, summary.crux)]);
            if (summary.stronger) rows.push(['stronger', t('board.sumStronger'), h('p', null, summary.stronger)]);
            if (summary.next.length > 0) {
              rows.push(['next', t('board.sumNext'), h('ol', { className: 'ib-sum-next' }, summary.next.map((line, i) => h('li', { key: i }, line)))]);
            }
            if (summary.check) rows.push(['check', t('board.sumCheck'), h('p', null, summary.check)]);
          } else if (!boardBlank(one.check)) {
            rows.push(['check', t('board.debCheck'), h('p', null, one.check)]);
          }
          rows.push(['sides', t('board.sumSides'), h('div', { className: 'ib-sum-sides' }, debStances(one).map((group) => h(
            'div',
            { className: 'ib-sum-st', key: group.name },
            h('div', { className: 'ib-sum-sn' }, group.name),
            h('ul', null, group.sides.map((side, m) => {
              const row = debSideRow(side);
              const body = [
                h('b', { key: 'w' }, side.who ?? ''),
                boardBlank(side.claim) ? null : h('span', { key: 'c' }, side.claim),
                side.date ? h('span', { key: 'd', className: 'ib-db-d' }, monthDay(side.date)) : null,
              ];
              return h('li', { key: m }, row
                ? h('button', {
                    type: 'button', className: 'ib-sum-side', 'data-hk': `${key}-${m}`,
                    title: row.item.title_zh || row.item.title || row.item.headline,
                    onClick: () => openSideItem(row),
                  }, body)
                : h('div', { className: 'ib-sum-side' }, body));
            })),
          )))]);
          return h('dl', { className: 'ib-sum-dl' }, rows.map(([id, label, content]) => [
            h('dt', { key: `${id}-t` }, label),
            h('dd', { key: `${id}-d`, 'data-row': id }, content),
          ]));
        };

        /** 页脚：AI 总结的更新日期，没有总结时说明还没有，末尾是 Esc 关闭。 */
        const sumFoot = (updated) => h('p', { className: 'ib-sum-note' },
          [updated ? tf('board.sumFoot', { d: updated }) : t('board.sumFootNone'), t('board.sumEsc')].join(' · '));

        /** 单个议题的弹窗内容。 */
        const renderSumOne = (one) => {
          const { summary, state } = debateSummary(one);
          return [
            sumFlag(state, 'One'),
            h('div', { key: 'body', className: 'ib-sum-body' },
              boardBlank(one.question) ? null : h('p', { className: 'ib-sum-q' }, one.question),
              renderSumBody(one, true)),
            h('div', { key: 'foot' }, sumFoot(summary?.updated)),
          ];
        };

        /** 全部议题的弹窗内容：总览一段，下面逐个议题列出分歧实质，点议题名展开它的完整总结。 */
        const renderSumAll = () => {
          const { overview, state } = debateOverview(data?.debates);
          const toggle = (id) => setSum((current) => (current ? { ...current, open: { ...current.open, [id]: !current.open[id] } } : current));
          return [
            sumFlag(state, 'All'),
            h('div', { key: 'body', className: 'ib-sum-body' },
              overview ? h('p', { className: 'ib-sum-ov' }, overview.text) : null,
              debActive.length > 0 ? h('h4', { className: 'ib-sum-sh', id: 'ib-sum-sh' }, t('board.sumListTitle')) : null,
              debActive.length === 0
                ? h('p', { className: 'ib-sum-q' }, t('board.sumNoActive'))
                : h('ol', { className: 'ib-sum-list', 'aria-labelledby': 'ib-sum-sh' }, debActive.map((one) => {
                    const id = debId(one);
                    const { summary, state: oneState } = debateSummary(one);
                    const open = Boolean(sum.open[id]);
                    return h('li', { key: id, className: 'ib-sum-li' },
                      h('button', {
                        type: 'button', className: 'ib-sum-lt', 'aria-expanded': open, 'aria-controls': `ib-sum-x-${id}`,
                        onClick: () => toggle(id),
                      }, h('i', { 'aria-hidden': true }, open ? '−' : '+'), h('b', null, one.title), sumTag(oneState)),
                      summary?.crux
                        ? h('p', { className: 'ib-sum-crux' }, summary.crux)
                        : h('p', { className: 'ib-sum-crux ib-muted' }, t('board.sumNoCrux')),
                      open ? h('div', { id: `ib-sum-x-${id}`, className: 'ib-sum-x' }, renderSumBody(one, false)) : null);
                  }))),
            h('div', { key: 'foot' }, sumFoot(overview?.updated)),
          ];
        };

        /** 总结弹窗：标题与两个按钮（复制提示词是兜底的次要按钮），状态提示，正文可滚动，页脚写更新日期。 */
        const renderSummaryPanel = () => {
          if (!sum) return null;
          const list = sumDebates();
          if (sum.mode === 'one' && list.length === 0) return null;
          const title = sum.mode === 'one' ? list[0].title : tf('board.sumTitleAll', { n: debActive.length });
          const status = sum.copy === 'copied' ? t('board.sumCopied') : sum.copy === 'manual' ? t('board.sumManual') : '';
          return h(
            'div',
            {
              className: 'ib-sum-mask',
              onMouseDown: (event) => { if (event.target === event.currentTarget) closeSummary(); },
              onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSummary(); } },
            },
            h(
              'section',
              { className: 'ib-sum', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ib-sum-h', tabIndex: -1, ref: sumBox, 'data-mode': sum.mode },
              h('div', { className: 'ib-sum-top' },
                h('div', { className: 'ib-sum-ht' },
                  h('span', { className: 'ib-sum-kicker' }, t(sum.mode === 'one' ? 'board.sumKickerOne' : 'board.sumKickerAll')),
                  h('h3', { id: 'ib-sum-h' }, title)),
                h('div', { className: 'ib-sum-acts' },
                  h('button', { type: 'button', className: 'ib-textbtn', onClick: copyPrompt }, t('board.sumCopyPrompt')),
                  h('button', { type: 'button', className: 'ib-btn', onClick: () => closeSummary() }, t('board.sumClose')))),
              status ? h('p', { className: 'ib-sum-state', role: 'status', 'data-state': sum.copy }, status) : null,
              sum.box
                ? h('textarea', {
                    ref: sumText, className: 'ib-sum-text', readOnly: true, value: sum.text, spellCheck: false,
                    'aria-label': t('board.sumCopyPrompt'),
                  })
                : null,
              ...(sum.mode === 'one' ? renderSumOne(list[0]) : renderSumAll()),
            ),
          );
        };

        /**
         * 一张议题卡片：四行共用行轨（标题、问题、各方、检验节点），并排两张的分隔线同高。
         * 各方按立场分组；人名与主张可点，进「简报」里那一条。
         */
        const renderDebateCard = (one, cool) => {
          const key = `deb-${debId(one)}`;
          return h(
            'section',
            {
              className: 'ib-db', key, tabIndex: -1, 'data-deb': debId(one),
              'data-cool': cool ? 'true' : undefined, 'aria-labelledby': `ib-${key}`,
            },
            h('div', { className: 'ib-db-hd' },
              h('h3', { className: 'ib-card-q', id: `ib-${key}` }, one.title),
              h('button', {
                type: 'button', className: 'ib-db-sum', 'data-hk': `${key}-sum`,
                'aria-label': `${t('board.debSum')}：${one.title}`,
                onClick: (event) => openSummary('one', one, event.currentTarget),
              }, t('board.debSum'))),
            h('p', { className: 'ib-db-q' }, boardBlank(one.question) ? null : one.question),
            h('div', { className: 'ib-db-sides' }, debStances(one).map((group) => h(
              'div',
              { className: 'ib-db-st', key: group.name },
              h('div', { className: 'ib-db-sn' }, group.name),
              h('ul', null, group.sides.map((side, m) => {
                const row = debSideRow(side);
                const hk = `${key}-${m}-${side.who ?? ''}`;
                /* 主张的末尾几个字和日期不拆开：窄卡片里日期不会单独占一行。 */
                const [head, tail] = boardBlank(side.claim) ? ['', ''] : boardSplitTail(side.claim);
                const dateEl = side.date ? h('span', { key: 'd', className: 'ib-db-d' }, monthDay(side.date)) : null;
                const body = [
                  h('b', { key: 'w' }, side.who ?? ''),
                  head ? h('span', { key: 'c' }, head) : null,
                  tail ? h('span', { key: 't', className: 'ib-nb' }, tail, dateEl) : dateEl,
                ];
                return h('li', { key: m }, row
                  ? h('button', {
                      type: 'button', className: 'ib-db-side', 'data-hk': hk,
                      title: row.item.title_zh || row.item.title || row.item.headline,
                      onClick: () => openItem(row, false, hk),
                    }, body)
                  : h('div', { className: 'ib-db-side' }, body));
              })),
            ))),
            h('p', { className: 'ib-db-ck' }, boardBlank(one.check) ? null : [h('b', { key: 'k' }, t('board.debCheck')), one.check]),
          );
        };

        /**
         * 议题交锋页：近一周里不同访谈对同一问题给出相反判断时，由 briefing/debates.json 汇成一个议题。
         * 版面随宽度变：窄时一列，660 以上两列并排，一屏能对着看一到两个议题。活跃的议题全部列出，
         * 降温的议题折叠在后，展开后淡显。
         */
        const renderDebatePage = () => h(
          'main',
          { className: 'ib-debpage', ref: debRef, tabIndex: -1, 'aria-labelledby': 'ib-deb-h' },
          h('div', { className: 'ib-sech ib-dbh' },
            h('h2', { id: 'ib-deb-h' }, t('board.debTitle')),
            h('p', null,
              h('span', null, [...debScopeText(true), t('board.debHint')].join(' · ')),
              h('button', {
                type: 'button', className: 'ib-btn ib-db-sumall', 'data-hk': 'deb-sum-all',
                onClick: (event) => openSummary('all', null, event.currentTarget),
              }, t('board.debSumAll')))),
          debActive.length > 0
            ? h('div', { className: 'ib-dbs' }, debActive.map((one) => renderDebateCard(one, false)))
            : null,
          debCooling.length > 0
            ? h('div', { className: 'ib-dbmore' },
                h('button', { type: 'button', className: 'ib-textbtn', 'aria-expanded': debCool, onClick: () => setDebCool((open) => !open) },
                  debCool ? t('board.debCoolHide') : tf('board.debCoolShow', { n: debCooling.length })))
            : null,
          debCool && debCooling.length > 0
            ? h('div', { className: 'ib-dbs ib-dbs-cool' }, debCooling.map((one) => renderDebateCard(one, true)))
            : null,
        );

        /**
         * 首页的议题索引：每个议题一行，题目下面是各方的立场；点一行进议题交锋页并对准那个议题。
         * 最多列 6 个，其余从「全部议题」进。两列时同一行的两格等高，行线同高。
         * @returns {object|null} the block, or null when debates.json is missing or empty.
         */
        const renderDebateIndex = () => {
          if (debateList.length === 0) return null;
          const LIMIT = 6;
          const list = (debActive.length > 0 ? debActive : debCooling).slice(0, LIMIT);
          return h(
            'section',
            { className: 'ib-dbidx', 'aria-labelledby': 'ib-dbi-h' },
            h('div', { className: 'ib-dbh' },
              h('h3', { id: 'ib-dbi-h' }, t('board.debTitle')),
              h('p', null,
                h('span', null, debScopeText(false).join(' · ')),
                debActive.length > 0
                  ? h('button', {
                      type: 'button', className: 'ib-textbtn', 'data-hk': 'dbi-sum-all',
                      onClick: (event) => openSummary('all', null, event.currentTarget),
                    }, t('board.debSumAll'))
                  : null,
                h('button', {
                  type: 'button', className: 'ib-textbtn', 'data-hk': 'dbi-all',
                  onClick: () => openDebate(null, 'dbi-all'),
                }, `${tf('board.debAll', { n: debateList.length })} →`))),
            h('div', { className: 'ib-dbil' }, list.map((one) => {
              const hk = `dbi-${debId(one)}`;
              return h('div', { key: hk, className: 'ib-dbi' },
                h('button', {
                  type: 'button', className: 'ib-dbi-go', 'data-hk': hk,
                  onClick: () => openDebate(debId(one), hk),
                },
                h('b', null, one.title),
                h('span', null, debStances(one).map((group) => group.name).join(' · '))),
                h('button', {
                  type: 'button', className: 'ib-db-sum', 'data-hk': `${hk}-sum`,
                  'aria-label': `${t('board.debSum')}：${one.title}`,
                  onClick: (event) => openSummary('one', one, event.currentTarget),
                }, t('board.debSum')));
            })),
          );
        };

        /* ---------- 公司追踪 ---------- */

        /** 公司的显示名：四家固定的公司用词条（中文写英伟达），其余用文件里的 name。 */
        const coName = (one) => (['anthropic', 'openai', 'google-deepmind', 'nvidia'].includes(one.id)
          ? t(`board.coName.${one.id}`) : String(one.name ?? one.id));
        /** 两栏的条目，按日期倒序；同一天保持文件里的先后。 */
        const coSorted = (list) => list
          .map((entry, index) => ({ entry, index }))
          .sort((a, b) => (String(b.entry.date ?? '') > String(a.entry.date ?? '') ? 1 : String(b.entry.date ?? '') < String(a.entry.date ?? '') ? -1 : a.index - b.index))
          .map(({ entry }) => entry);
        /** 一家公司里最近的一条说法（自己说或别人说），首页索引用。 */
        const coLatest = (one) => coSorted([...one.own, ...one.others])[0] ?? null;
        /** 最新一期所在的年份；时间线上同年的日期不写年。 */
        const coYearNow = days.length > 0 ? days[0].date.slice(0, 4) : String(new Date().getFullYear());
        /**
         * 时间线上的日期：与最新一期同年写「12月7日」，往年带上年份。
         * date_precision 为 month 的条目只知道哪个月，只写到月（日期里的 01 是占位）。
         * withYear 为 false 时不写年（时间线按年分组，组头已写了年份）。
         */
        const coDate = (date, precision, withYear = true) => {
          const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
          if (!match) return String(date ?? '');
          const vars = { y: match[1], m: Number(match[2]), d: Number(match[3]), mon: String(t('board.months')).split(',')[Number(match[2]) - 1] ?? match[2] };
          const year = withYear && match[1] !== coYearNow;
          if (precision === 'month') return tf(year ? 'board.ym' : 'board.mOnly', vars);
          return year ? tf('board.ymd', vars) : monthDay(date);
        };
        /** 一条说法的定位键：date|item，没有 item 时 date|url。与签名、tensions.refs 用同一组字段。 */
        const coKeyOf = (entry) => `${entry?.date ?? ''}|${boardBlank(entry?.item) ? (entry?.url ?? '') : entry.item}`;
        /** 在四家公司的全部说法里找一条出处，先找当前这家，再找别家：OpenAI 的「对不上」可能引用 Anthropic 的长文。 */
        const coFind = (ref, first) => {
          const key = coKeyOf(ref);
          for (const company of [first, ...companyList.filter((one) => one !== first)].filter(Boolean)) {
            for (const side of ['own', 'others']) {
              const entry = company[side].find((one) => coKeyOf(one) === key);
              if (entry) return { company, side, entry, key };
            }
          }
          return null;
        };
        /** 定位到某家公司的某一条：切到那家、两栏都展开、筛选回到全部，再由上面的 effect 滚过去。 */
        const coLocate = (found) => {
          if (found.company.id !== (companyList.find((one) => one.id === coId) ?? companyList[0])?.id) setCoId(found.company.id);
          setCoKind('all');
          setCoAll({ own: true, others: true });
          setCoFlash(found.key);
        };
        /** 主题与倾向的词条；不认识的值原样显示。 */
        const coTopic = (value) => (['model', 'agent', 'infra', 'bizmodel', 'policy', 'safety', 'other'].includes(value) ? t(`board.coTopic.${value}`) : String(value ?? ''));
        const LEANS = ['bull', 'bear', 'neutral'];

        /**
         * 时间线的一条。左边一格是日期，下面是长文或倾向标签和主题；右边是谁说的（与上一条同一人时不重复）、
         * 长文与官方发文的标题、一句说法。能在已读入的简报里找到那一条就做成按钮，点开进简报的阅读栏；
         * 找不到但有 url 就外链原文；都没有只显示文字。
         */
        const renderCoEntry = (one, side, entry, index, showWho) => {
          const row = boardBlank(entry.item) ? null : debSideRow(entry);
          const essay = entry.kind === 'essay';
          const hk = `co-${one.id}-${side}-${index}`;
          const url = typeof entry.url === 'string' && /^https?:\/\//.test(entry.url) ? entry.url : null;
          const lean = side === 'others' && LEANS.includes(entry.lean) ? entry.lean : null;
          const title = !boardBlank(entry.title) ? String(entry.title) : null;
          const body = [
            h('span', { key: 'm', className: 'ib-co-when' },
              entry.date ? h('span', { className: 'ib-co-d' }, coDate(entry.date, entry.date_precision, false)) : null,
              essay ? h('span', { className: 'ib-co-essay' }, t('board.coEssay')) : null,
              lean ? h('span', { className: 'ib-co-lean', 'data-lean': lean }, t(`board.lean.${lean}`)) : null,
              boardBlank(entry.topic) ? null : h('span', { className: 'ib-co-topic' }, coTopic(entry.topic))),
            h('span', { key: 'b', className: 'ib-co-main' },
              showWho
                ? h('span', { className: 'ib-co-who' },
                    h('b', null, entry.who ?? ''),
                    boardBlank(entry.role) ? null : h('span', null, entry.role))
                : null,
              title && (essay || !row) ? h('span', { className: 'ib-co-title' }, title, url && !row ? h('span', { className: 'ib-co-out', 'aria-hidden': 'true' }, ' ↗') : null) : null,
              boardBlank(entry.claim) ? null : h('span', { className: 'ib-co-claim' }, entry.claim)),
          ];
          const attrs = {
            key: hk, 'data-kind': essay ? 'essay' : undefined, 'data-co-key': coKeyOf(entry),
            'data-flash': coFlash === coKeyOf(entry) ? 'true' : undefined,
          };
          if (row) {
            return h('li', attrs, h('button', {
              type: 'button', className: 'ib-co-item', 'data-hk': hk,
              title: row.item.headline || row.item.title_zh || row.item.title,
              onClick: () => openItem(row, false, hk),
            }, body));
          }
          if (url) {
            return h('li', attrs, h('a', {
              className: 'ib-co-item', href: url, target: '_blank', rel: 'noreferrer', title: url, 'data-hk': hk,
            }, body));
          }
          return h('li', attrs, h('div', { className: 'ib-co-item' }, body));
        };

        /**
         * 一栏时间线：超过 15 条时先列 12 条，其余点「再看更早的」展开；「它自己说」有长文时可只看长文或只看访谈与发文。
         * 条目跨了年份时按年分组，组头写年份，日期格里不再重复年；同一人连着说的几条只在第一条写人名。
         */
        const CO_FIRST = 12;
        const renderCoColumn = (one, side) => {
          const all = coSorted(side === 'own' ? one.own : one.others);
          const essays = side === 'own' ? all.filter((entry) => entry.kind === 'essay').length : 0;
          const kind = side === 'own' && essays > 0 ? coKind : 'all';
          const list = kind === 'all' ? all : all.filter((entry) => (entry.kind === 'essay') === (kind === 'essay'));
          const open = Boolean(coAll[side]);
          /* 只多出三条以内时全部列出，不为一两条单留一个「再看更早的」。 */
          const shownList = open || list.length <= CO_FIRST + 3 ? list : list.slice(0, CO_FIRST);
          const years = new Set(list.map((entry) => String(entry.date ?? '').slice(0, 4)));
          const byYear = years.size > 1 || (years.size === 1 && !years.has(coYearNow));
          const rows = [];
          let lastYear = null;
          let lastWho = null;
          shownList.forEach((entry, index) => {
            const year = String(entry.date ?? '').slice(0, 4);
            if (byYear && year !== lastYear) {
              rows.push(h('li', { key: `y-${year}`, className: 'ib-co-year' }, tf('board.yOnly', { y: year })));
              lastYear = year;
              lastWho = null;
            }
            const who = `${entry.who ?? ''}|${entry.role ?? ''}`;
            rows.push(renderCoEntry(one, side, entry, `${kind}-${index}`, who !== lastWho));
            lastWho = who;
          });
          const chip = (value, label, n) => h('button', {
            key: value, type: 'button', className: 'ib-chip', 'aria-pressed': coKind === value ? 'true' : 'false', disabled: n === 0,
            onClick: () => { setCoKind(value); setCoAll((current) => ({ ...current, own: false })); },
          }, label);
          return h(
            'section',
            { className: 'ib-co-col', key: side, 'data-side': side, 'aria-labelledby': `ib-co-${side}` },
            h('div', { className: 'ib-co-colh' },
              h('div', { className: 'ib-co-colt' },
                h('h3', { className: 'ib-card-q', id: `ib-co-${side}` }, t(side === 'own' ? 'board.coOwn' : 'board.coOthers')),
                h('span', null, tf('board.countItems', { n: all.length }))),
              h('p', null, t(side === 'own' ? 'board.coOwnSub' : 'board.coOthersSub')),
              essays > 0
                ? h('div', { className: 'ib-seg ib-co-seg', role: 'group', 'aria-label': t('board.coOwn') },
                    chip('all', t('board.filterAll')),
                    chip('talk', tf('board.coTalks', { n: all.length - essays }), all.length - essays),
                    chip('essay', tf('board.coEssays', { n: essays }), essays))
                : null),
            h('div', { className: 'ib-co-colb' },
              list.length === 0
                ? h('p', { className: 'ib-co-empty' }, t(all.length === 0 ? (side === 'own' ? 'board.coOwnEmpty' : 'board.coOthersEmpty') : 'board.coEmpty'))
                : h('ul', { className: 'ib-co-list', 'data-years': byYear ? 'true' : undefined }, rows),
              list.length > shownList.length
                ? h('button', {
                    type: 'button', className: 'ib-textbtn ib-co-more',
                    onClick: () => setCoAll((current) => ({ ...current, [side]: true })),
                  }, tf('board.coMore', { n: list.length - shownList.length }))
                : null),
          );
        };

        /**
         * 对不上的地方：自己说的与别人说的对不上（vs_others），或它前后口风变了（shift）。
         * 出处可以是 { date, item }（简报条目）或 { date, url }（没进简报的长文与发文），并且可能是别家公司的说法。
         * 点出处：能在简报里找到就进阅读栏；否则在公司追踪页里定位到那一条（必要时切到那家公司）；都找不到再外链原文。
         */
        const renderCoTensions = (one) => {
          /* 按显示宽度截短：汉字算 1，西文字符算半个，「Part 1」「Part 2」这类结尾不被截掉。 */
          const short = (text, max) => {
            const chars = Array.from(text);
            let width = 0;
            for (let i = 0; i < chars.length; i += 1) {
              width += /[\x20-\x7e]/.test(chars[i]) ? 0.5 : 1;
              if (width > max) return `${chars.slice(0, i).join('').trimEnd()}…`;
            }
            return text;
          };
          const refLabel = (ref, found) => {
            const said = found?.entry;
            const title = !boardBlank(said?.title) && boardBlank(ref.item) ? `《${short(String(said.title), 18)}》` : null;
            /* 只有别家的长文与发文才标公司名；简报条目是受访者的话，不归哪家公司。 */
            const other = found && found.company.id !== one.id && boardBlank(ref.item) ? coName(found.company) : null;
            return [coDate(ref.date, said?.date_precision), other, said?.who ?? (boardBlank(ref.item) ? null : ref.item), title].filter(Boolean).join(' ');
          };
          return h(
            'section',
            { className: 'ib-co-ten', 'aria-labelledby': 'ib-co-ten-h' },
            h('div', { className: 'ib-dbh' },
              h('h3', { id: 'ib-co-ten-h' }, t('board.coTensions')),
              one.tensions.length > 0 ? h('p', null, h('span', null, tf('board.countNotes', { n: one.tensions.length }))) : null),
            one.tensions.length === 0
              ? h('p', { className: 'ib-co-empty' }, t('board.coTensionsNone'))
              : h('ul', { className: 'ib-co-tens' }, one.tensions.map((ten, index) => {
                  const kind = ten.kind === 'shift' ? 'shift' : 'vs_others';
                  const refs = (Array.isArray(ten.refs) ? ten.refs : []).filter((ref) => ref && typeof ref === 'object');
                  return h('li', { key: index },
                    h('span', { className: 'ib-co-tag', 'data-kind': kind }, t(`board.coTension.${kind}`)),
                    h('div', null,
                      h('p', null, ten.text ?? ''),
                      refs.length > 0
                        ? h('p', { className: 'ib-co-refs' }, h('i', null, t('board.source')), refs.map((ref, m) => {
                            const row = boardBlank(ref.item) ? null : debSideRow(ref);
                            const found = coFind(ref, one);
                            const hk = `co-${one.id}-ten-${index}-${m}`;
                            const label = refLabel(ref, found);
                            if (row) {
                              return h('button', { key: m, type: 'button', className: 'ib-co-ref', 'data-hk': hk, title: row.item.headline || row.item.title_zh || row.item.title, onClick: () => openItem(row, false, hk) }, label);
                            }
                            if (found) {
                              return h('button', {
                                key: m, type: 'button', className: 'ib-co-ref', 'data-hk': hk,
                                title: [found.entry.title, found.entry.url].filter(Boolean).join('\n') || undefined,
                                onClick: () => coLocate(found),
                              }, label);
                            }
                            const url = typeof ref.url === 'string' && /^https?:\/\//.test(ref.url) ? ref.url : null;
                            return url
                              ? h('a', { key: m, className: 'ib-co-ref', href: url, target: '_blank', rel: 'noreferrer', title: url }, `${label} ↗`)
                              : h('span', { key: m, className: 'ib-co-ref' }, label);
                          }))
                        : null));
                })),
          );
        };

        /** 公司的 AI 总结：整体口径、口风变化、该盯什么。签名对不上时标出「有新说法」。 */
        const renderCoSummary = (one) => {
          const { summary, state } = companySummary(one);
          const rows = summary ? [
            summary.stance ? ['stance', t('board.coStance'), h('p', { className: 'ib-co-stance' }, summary.stance)] : null,
            summary.shifts ? ['shifts', t('board.coShifts'), h('p', null, summary.shifts)] : null,
            summary.watch.length > 0 ? ['watch', t('board.coWatch'), h('ol', { className: 'ib-sum-next' }, summary.watch.map((line, i) => h('li', { key: i }, line)))] : null,
          ].filter(Boolean) : [];
          return h(
            'section',
            { className: 'ib-card ib-co-sum', 'aria-labelledby': 'ib-co-sum-h' },
            h('div', { className: 'ib-co-sumh' },
              h('h3', { className: 'ib-card-q', id: 'ib-co-sum-h' }, `${coName(one)} · ${t('board.sumKickerOne')}`),
              h('span', null, summary?.updated ? tf('board.debUpdated', { d: coDate(summary.updated) }) : t('board.sumFootNone'))),
            state === 'fresh' ? null : h('p', { className: 'ib-sum-flag', 'data-state': state }, t(state === 'stale' ? 'board.coStale' : 'board.coMissing')),
            rows.length > 0
              ? h('dl', { className: 'ib-sum-dl' }, rows.map(([id, label, content]) => [
                  h('dt', { key: `${id}-t` }, label),
                  h('dd', { key: `${id}-d`, 'data-row': id }, content),
                ]))
              : null,
          );
        };

        /**
         * 公司追踪页：四家公司的切换 → AI 总结 → 两栏时间线「它自己说」「别人怎么说它」→ 对不上的地方。
         * 两栏放在同一张网格里，栏头和栏体用 subgrid 共用两条行轨，栏头线、栏底同高；时间线本身不逐行对应。
         */
        const renderCompanyPage = () => {
          const one = companyList.find((entry) => entry.id === coId) ?? companyList[0];
          const file = data?.companies ?? {};
          return h(
            'main',
            { className: 'ib-copage', ref: coRef, tabIndex: -1, 'aria-labelledby': 'ib-co-h' },
            h('div', { className: 'ib-sech ib-dbh' },
              h('h2', { id: 'ib-co-h' }, t('board.coTitle')),
              h('p', null, h('span', null, [
                tf('board.coScope', { n: companyList.length }),
                typeof file.updated === 'string' ? tf('board.debUpdated', { d: monthDay(file.updated) }) : null,
                t('board.coHint'),
              ].filter(Boolean).join(' · ')))),
            h('div', { className: 'ib-seg ib-co-pick', role: 'group', 'aria-label': t('board.coTitle') }, companyList.map((entry) => h('button', {
              key: entry.id, type: 'button', className: 'ib-chip', 'data-hk': `co-pick-${entry.id}`,
              'aria-pressed': entry === one ? 'true' : 'false',
              onClick: () => { setCoId(entry.id); setCoAll({}); setCoKind('all'); },
            }, coName(entry), h('span', { className: 'ib-chip-n' }, String(entry.own.length + entry.others.length))))),
            one ? renderCoSummary(one) : null,
            one ? h('div', { className: 'ib-co-cols' }, renderCoColumn(one, 'own'), renderCoColumn(one, 'others')) : null,
            one ? renderCoTensions(one) : null,
          );
        };

        /**
         * 首页的公司索引：每家一格，写自己说几条、别人说几条、最近一条是谁哪天说的，有对不上的地方另标。
         * 点一格进公司追踪页并切到那家公司。四格共用三条行轨，并排时各行同高。
         * @returns {object|null} the block, or null when companies.json is missing.
         */
        const renderCompanyIndex = () => {
          if (companyList.length === 0) return null;
          const file = data?.companies ?? {};
          return h(
            'section',
            { className: 'ib-over ib-coidx', key: 'co', 'aria-labelledby': 'ib-coi-h' },
            h('div', { className: 'ib-dbh' },
              h('h3', { id: 'ib-coi-h' }, t('board.coTitle')),
              h('p', null,
                h('span', null, [
                  tf('board.coScope', { n: companyList.length }),
                  typeof file.updated === 'string' ? tf('board.debUpdated', { d: monthDay(file.updated) }) : null,
                ].filter(Boolean).join(' · ')),
                h('button', { type: 'button', className: 'ib-textbtn', 'data-hk': 'coi-all', onClick: () => openCompany(null, 'coi-all') }, `${t('board.coAll')} →`))),
            h('div', { className: 'ib-coil' }, companyList.map((one) => {
              const hk = `coi-${one.id}`;
              const latest = coLatest(one);
              const kinds = ['vs_others', 'shift'].map((kind) => [kind, one.tensions.filter((ten) => (ten.kind === 'shift' ? 'shift' : 'vs_others') === kind).length]);
              return h('button', { key: hk, type: 'button', className: 'ib-coi', 'data-hk': hk, onClick: () => openCompany(one.id, hk) },
                h('b', null, coName(one)),
                h('span', null, tf('board.coHomeCounts', { a: one.own.length, b: one.others.length }),
                  kinds.filter(([, n]) => n > 0).map(([kind, n]) => h('span', { key: kind, className: 'ib-co-tag', 'data-kind': kind },
                    `${t(`board.coTension.${kind}`)} ${n}`))),
                h('span', { className: 'ib-coi-last' }, latest
                  ? [coDate(latest.date, latest.date_precision), latest.who].filter(Boolean).join(' ') + (boardBlank(latest.claim) ? '' : `：${latest.claim}`)
                  : t('board.coNothing')));
            })),
          );
        };

        /**
         * 首页。从上到下：最新一期的概览（首选卡片 + 三张轴线卡片）→ 筛选 → 按日期排的全部条目，右栏是近 7 天的研究线。
         * 首选卡片左边是题头、右边是主线，点「接着读」直接落到论证链。
         */
        const renderHome = () => {
          const entry = days[0];
          const hrows = dayRows(entry);
          const leadRow = hrows.find((row) => row.lead) ?? null;
          const age = boardAge(entry.date);
          const excluded = Array.isArray(entry.excluded) ? entry.excluded.length : 0;
          const windowText = entry.window?.since && entry.window?.until
            ? `${t('board.window')} ${minute(entry.window.since).slice(5)} – ${minute(entry.window.until).slice(5)}`
            : null;
          /* 列表：最近 7 期起步，「更早」每次再加 7 期。筛选作用在所有已显示的期上。 */
          const shownDays = days.slice(0, 7 + homeMore * 7);
          const counts = new Map();
          for (const item of days.flatMap((one) => one.items ?? [])) {
            const name = boardShow(item.show);
            if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
          }
          const shows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
          const formOf = BOARD_FORMS.find(([id]) => id === hf.form)?.[1] ?? null;
          const hasVoice = days.some((one) => (one.items ?? []).some((item) => boardSignal(item, 'voice') !== null));
          const wrows = weekRows();
          const cards = Object.keys(BOARD_SIGNALS).map((field) => renderSignalCard(field, wrows)).filter(Boolean);
          const debates = renderDebateIndex();
          const weekStart = new Date(new Date(`${entry.date}T00:00:00`).getTime() - 6 * 86400000);
          const keep = (row) => (hf.topic === 'all' || (row.item.topics ?? []).includes(hf.topic))
            && (hf.level === 'all' || hasVoice || row.item.access_level === hf.level)
            && (hf.voice === 'all' || !hasVoice || boardSignal(row.item, 'voice')?.v === hf.voice)
            && (formOf === null || formOf.test(String(row.item.form ?? '')))
            && (hf.show === 'all' || boardShow(row.item.show) === hf.show);
          const filtered = Object.values(hf).some((value) => value !== 'all');
          /* 新稿最新一期用一览表替换当日条目列表；筛选生效时回到按日列表，一览表不显示。 */
          const ov = !filtered ? renderOverview(entry) : null;
          const groups = shownDays.map((one) => ({ day: one, rows: dayRows(one).filter(keep) }))
            .filter((group) => group.rows.length > 0 && !(ov && group.day.date === entry.date));
          return [
            h(
              'section',
              { className: 'ib-over', key: 'over', 'aria-labelledby': 'ib-over-h' },
              h(
                'div',
                { className: 'ib-sech' },
                h('h2', { id: 'ib-over-h' }, age === 0 ? t('board.issueToday') : t('board.issueLatest')),
                h('p', null, h('span', null, [
                  `${monthDay(entry.date)} ${weekday(entry.date)}`,
                  tf('board.countItems', { n: entry.items?.length ?? 0 }),
                  age !== null && age > 0 ? tf('board.issueAge', { n: age }) : null,
                  windowText,
                ].filter(Boolean).join(' · '))),
              ),
              leadRow
                ? renderLeadCard(leadRow)
                : entry.lead
                  /* 首选不在当期清单里时，推荐理由和片段照写。 */
                  ? h('section', { className: 'ib-card ib-leadcard' },
                      h('h3', { className: 'ib-card-q' }, t('board.homeLead')),
                      h('div', { className: 'ib-leadnote' },
                        boardBlank(entry.lead.why) ? null : h('p', null, entry.lead.why),
                        renderSegments(entry.lead, null)))
                  : null,
              ov,
              hrows.length === 0 ? h('div', { className: 'ib-empty' }, t('board.dayEmpty')) : null,
              h(
                'p',
                { className: 'ib-overfoot' },
                !leadRow && !entry.lead ? h('span', null, t('board.homeNoLead')) : null,
                boardBlank(entry.note) ? null : h('span', null, h('b', null, t('board.dayNote')), entry.note),
                h('button', {
                  type: 'button', className: 'ib-textbtn', 'data-hk': 'method',
                  onClick: () => openFold(entry.date, 'method'),
                }, `${[t('board.methodFold'), excluded > 0 ? `${t('board.excluded')} ${tf('board.countNotes', { n: excluded })}` : null].filter(Boolean).join(' · ')} →`),
              ),
            ),
            /* 近 7 天的内容分布：条目带 signals 标注才出现，一张卡片一个问题；下面是议题索引（有 debates.json 才出现），全文在议题交锋页。 */
            cards.length > 0 || debates
              ? h(
                  'section',
                  { className: 'ib-over ib-week', key: 'week', 'aria-labelledby': 'ib-week-h' },
                  h(
                    'div',
                    { className: 'ib-sech' },
                    h('h2', { id: 'ib-week-h' }, t('board.weekTitle')),
                    h('p', null,
                      cards.length > 0
                        ? h('span', null, tf('board.weekScope', {
                            a: tf('board.md', { m: weekStart.getMonth() + 1, d: weekStart.getDate() }), b: monthDay(entry.date), n: wrows.length,
                          }))
                        : null,
                      cards.length > 0
                        ? h('span', { className: 'ib-legendline' },
                            h('span', null, h('i', { className: 'ib-sq', 'data-w': 'new' }), t('board.legendFresh')),
                            h('span', null, h('i', { className: 'ib-sq', 'data-w': 'old' }), t('board.legendEarlier')),
                            h('span', null, h('i', { className: 'ib-sq', 'data-w': 'old', 'data-clear': 'false' }), t('board.legendVague')))
                        : null),
                  ),
                  cards.length > 0 ? h('div', { className: 'ib-cards', 'data-n': cards.length }, cards) : null,
                  debates,
                )
              : null,
            /* 公司追踪：有 companies.json 才出现，放在「近 7 天」那一块下面，不挤占它。 */
            renderCompanyIndex(),
            h(
              'div',
              { className: 'ib-below', key: 'below' },
              h(
                'section',
                { className: 'ib-feed', 'aria-label': t('board.listLabel') },
                renderFilters(shows, hasVoice),
                groups.length === 0
                  ? h('div', { className: 'ib-empty' },
                      h('div', { className: 'ib-empty-msg' }, t('board.feedEmpty')),
                      h('button', { type: 'button', className: 'ib-btn', onClick: () => setHf({ form: 'all', level: 'all', voice: 'all', topic: 'all', show: 'all' }) }, t('board.clearFilters')))
                  : null,
                groups.map((group, index) => h(
                  'section',
                  { className: 'ib-fday', key: group.day.date, 'aria-labelledby': `ib-fd-${group.day.date}` },
                  h(
                    'div',
                    { className: 'ib-fdate' },
                    h('h3', { id: `ib-fd-${group.day.date}` }, monthDay(group.day.date)),
                    h('span', null, [
                      weekday(group.day.date),
                      filtered
                        ? tf('board.countOf', { n: group.rows.length, m: group.day.items?.length ?? 0 })
                        : tf('board.countItems', { n: group.rows.length }),
                    ].filter(Boolean).join(' · ')),
                    h('button', {
                      type: 'button', className: 'ib-textbtn', 'data-hk': `day-${group.day.date}`,
                      onClick: () => openDay(group.day.date, `day-${group.day.date}`),
                    }, `${t('board.openIssue')} →`),
                  ),
                  group.rows.map((row) => renderFeedItem(row)),
                )),
                days.length > shownDays.length
                  ? h('button', { type: 'button', className: 'ib-btn ib-more', onClick: () => setHomeMore((current) => current + 1) },
                      tf('board.moreDays', { n: days.length - shownDays.length }))
                  : null,
              ),
              renderRail(),
            ),
            h(
              'footer',
              { className: 'ib-homefoot', key: 'foot' },
              h('span', null, tf('board.homeFoot', { dir: data?.dataDir ?? '', n: data?.fileCount ?? days.length })),
              h('span', null, t('board.homeKeys')),
            ),
          ];
        };

        /**
         * 一期末尾的「检索方法与排除项」，默认折叠：采集窗口与生成时间、编者说明、检索方法、本轮排除，
         * 新稿再加今日主线、人物、公司与机构、相关标的、关键词和主题空窗。原先在口径页右栏，现在跟着每一期走。
         * @param {object} entry - 一期简报。
         * @returns {object|null} the folded block.
         */
        const renderMethodFold = (entry) => {
          if (!entry) return null;
          const excluded = Array.isArray(entry.excluded) ? entry.excluded : [];
          const windowText = entry.window?.since && entry.window?.until
            ? `${minute(entry.window.since)} – ${minute(entry.window.until)}` : null;
          const rows = [
            windowText ? ['window', t('board.window'), windowText] : null,
            entry.generated_at ? ['generated', t('board.generated'), minute(entry.generated_at)] : null,
            boardBlank(entry.note) ? null : ['note', t('board.dayNote'), entry.note],
            ['method', t('board.method'), boardBlank(entry.method) ? h('span', { className: 'ib-muted' }, t('board.noMethod')) : entry.method],
            ['excluded', t('board.excluded'), excluded.length > 0
              /* 排除项有两种写法：一句字符串，或 { title, reason }。对象直接交给 React 会让整页渲染失败。 */
              ? h('ul', { className: 'ib-mf-list' }, excluded.map((one, index) => h('li', { key: index },
                  one && typeof one === 'object'
                    ? [boardBlank(one.title) ? null : h('b', { key: 't' }, one.title), boardBlank(one.title) || boardBlank(one.reason) ? null : '　', boardBlank(one.reason) ? null : String(one.reason)]
                    : String(one))))
              : h('span', { className: 'ib-muted' }, t('board.noExcluded'))],
          ];
          /* 新稿的封面行：静态归档页有完整版，这里放主线、人物与机构、标的、关键词、空窗。 */
          if (isV2Day(entry)) {
            const cover = entry.cover ?? {};
            const persons = []; const orgs = []; const picks = []; const kws = [];
            for (const it of entry.items ?? []) {
              for (const x of it.entities ?? []) {
                const list = x.role === '相关标的' ? picks : x.kind === 'person' ? persons : orgs;
                if (!list.includes(x.name)) list.push(x.name);
              }
              for (const k of it.keywords ?? []) if (!kws.includes(k)) kws.push(k);
            }
            rows.push(
              boardBlank(cover.theme) ? null : ['theme', t('board.theme'), cover.theme],
              persons.length > 0 ? ['persons', t('board.entityPerson'), persons.join('、')] : null,
              orgs.length > 0 ? ['orgs', t('board.entityOrg'), orgs.join('、')] : null,
              picks.length > 0 ? ['picks', t('board.picks'), picks.join('、')] : null,
              kws.length > 0 ? ['keywords', t('board.keywords'), kws.slice(0, 14).join(' · ')] : null,
              (cover.gaps ?? []).length > 0
                ? ['gaps', t('board.gaps'), h('ul', { className: 'ib-mf-list' }, cover.gaps.map((g, i) => h('li', { key: i },
                    h('span', { className: 'ib-rowtag', style: toneStyle(g.topic) },
                      h('span', { className: 'ib-dot', 'aria-hidden': 'true' }),
                      topics[g.topic]?.short ?? topics[g.topic]?.name ?? g.topic),
                    ' ', g.text)))]
                : null,
            );
          }
          const open = Boolean(folds[entry.date]);
          return h(
            'details',
            {
              className: 'ib-leads ib-mfold', 'data-mfold': entry.date, open,
              onToggle: (event) => {
                const next = event.currentTarget.open;
                if (next !== open) setFolds((current) => ({ ...current, [entry.date]: next }));
              },
            },
            h('summary', null, [t('board.methodFold'), excluded.length > 0 ? `${t('board.excluded')} ${tf('board.countNotes', { n: excluded.length })}` : null].filter(Boolean).join(' · ')),
            h('dl', { className: 'ib-mf' }, rows.filter(Boolean).map(([id, label, content]) => [
              h('dt', { key: `${id}-t` }, label),
              h('dd', { key: `${id}-d` }, content),
            ])),
          );
        };

        /** 把列表行按日期分组，保持原有顺序；全部视图与主题视图共用。 */
        const rowGroups = () => {
          const groups = [];
          rows.forEach((row, index) => {
            const group = groups[groups.length - 1];
            if (group && group.date === row.date) group.rows.push([row, index]);
            else groups.push({ date: row.date, rows: [[row, index]] });
          });
          return groups;
        };

        /** 列表栏（全部视图）：按日期分组跨日滚动，点日期跳到那一期并选中当期首选。 */
        /** 具身智能线索（D2）：当日分组末尾，默认收起；不占条目名额、不进首页统计。 */
        const renderNewsLeads = (entry) => {
          const leads = entry?.news_leads ?? [];
          if (leads.length === 0) return null;
          return h(
            'details',
            { className: 'ib-leads' },
            h('summary', null, `${t('board.newsLeads')} · ${tf('board.countNotes', { n: leads.length })}`),
            h('p', { className: 'ib-leads-sub' }, t('board.leadsSub')),
            h('ul', { className: 'ib-leadlist' }, leads.map((n, i) => h(
              'li',
              { key: i },
              h('div', { className: 'ib-lead-h' },
                h('b', null, n.outlet),
                h('span', { className: 'ib-time' }, minute(n.published_at))),
              h('a', { href: n.url, target: '_blank', rel: 'noreferrer', className: 'ib-lead-title' }, n.title),
              h('p', null, n.fact),
              boardBlank(n.why) ? null : h('p', { className: 'ib-lead-why' }, n.why),
              boardBlank(n.follow) ? null : h('p', { className: 'ib-lead-fol' }, `${t('board.follow')}：${n.follow}`),
            ))),
          );
        };

        const renderDay = () => {
          return [
            rows.length === 0
              ? h('div', { className: 'ib-empty', key: 'list-empty' }, t('board.listEmpty'))
              : null,
            rowGroups().map((group) => {
              const entry = days.find((one) => one.date === group.date);
              const leadInList = group.rows.some(([row]) => row.lead);
              return h(
                'section',
                { className: 'ib-group', key: group.date, 'data-gdate': group.date },
                h(
                  'div',
                  { className: 'ib-gdate' },
                  h('button', {
                    type: 'button', title: t('board.openDay'),
                    'aria-current': group.date === activeDate ? 'date' : undefined,
                    onClick: () => pickDate(group.date),
                  }, group.date),
                  h('span', null, [weekday(group.date), tf('board.countItems', { n: group.rows.length })].filter(Boolean).join(' · ')),
                ),
                /* 首选不在当期清单里时，推荐理由和片段写在组头下面。 */
                !leadInList && entry?.lead
                  ? h(
                      'div',
                      { className: 'ib-leadnote' },
                      boardBlank(entry.lead.why) ? null : h('p', null, entry.lead.why),
                      renderSegments(entry.lead, null),
                    )
                  : null,
                group.rows.map(([row, index]) => renderRow(row, index)),
                renderNewsLeads(entry),
                renderMethodFold(entry),
              );
            }),
          ];
        };

        /** 主题视图的列表栏：主题说明 + 按日期分组的条目行，同样跨日滚动。 */
        const renderTopic = () => {
          const meta = topics[topic] ?? {};
          return [
            meta.desc ? h('div', { className: 'ib-thead', key: 'thead' }, h('p', null, meta.desc)) : null,
            /* 0 条：说明这条研究线目前没有内容，并给一个回去的动作，不让页面停在半空。 */
            rows.length === 0
              ? h('div', { className: 'ib-empty ib-zero', key: 'topic-empty' },
                  h('div', { className: 'ib-empty-msg' }, `${t('board.topicEmpty')}${tf('board.topicEmptyHint', { n: days.length })}`),
                  h('button', { type: 'button', className: 'ib-btn', onClick: () => pickTopic('all') }, t('board.backAll')))
              : null,
            rowGroups().map((group) => h(
              'section',
              { className: 'ib-group', key: group.date, 'data-gdate': group.date },
              h(
                'div',
                { className: 'ib-gdate' },
                h('button', { type: 'button', title: t('board.openDay'), onClick: () => { setTopic('all'); pickDate(group.date); } }, group.date),
                h('span', null, [weekday(group.date), tf('board.countItems', { n: group.rows.length })].filter(Boolean).join(' · ')),
              ),
              group.rows.map(([row, index]) => renderRow(row, index)),
            )),
          ];
        };

        /** 两栏：列表栏头、列表栏、阅读栏头、阅读栏，四格同在一张网格里。 */
        const renderPanes = () => {
          const inTopic = topic !== 'all';
          const meta = topics[topic] ?? {};
          return h(
            'div',
            { className: 'ib-panes', 'data-pane': cur ? pane : 'list', 'data-solo': cur ? 'false' : 'true' },
            h(
              'div',
              { className: 'ib-lhead' },
              h(
                'h2',
                { className: 'ib-label', style: inTopic ? toneStyle(topic) : null },
                inTopic ? h('span', { className: 'ib-dot', 'aria-hidden': 'true' }) : null,
                `${inTopic ? meta.name ?? meta.short ?? topic : t('board.items')} · ${tf('board.countItems', { n: rows.length })}`,
              ),
              inTopic
                ? null
                : h('span', { className: 'ib-lhead-r' }, days.length > 1
                    ? `${monthDay(days[days.length - 1].date)} – ${monthDay(days[0].date)} · ${tf('board.countDays', { n: days.length })}`
                    : [activeDate, weekday(activeDate ?? '')].filter(Boolean).join(' ')),
            ),
            h('nav', { className: 'ib-list', ref: listRef, 'aria-label': t('board.listLabel') }, inTopic ? renderTopic() : renderDay()),
            cur
              ? h(
                  'div',
                  { className: 'ib-rhead' },
                  h('button', { type: 'button', className: 'ib-textbtn ib-back', ref: backRef, onClick: backToList }, `‹ ${t('board.backToList')}`),
                  h('span', { className: 'ib-pos' },
                    h('b', null, `${curIndex + 1} / ${rows.length}`),
                    h('span', { className: 'ib-hint' }, `　${t('board.readHint')}`)),
                  h(
                    'div',
                    { className: 'ib-step' },
                    h('button', { type: 'button', className: 'ib-btn', disabled: curIndex <= 0, onClick: () => select(curIndex - 1) }, `← ${t('board.previous')}`),
                    h('button', { type: 'button', className: 'ib-btn', disabled: curIndex >= rows.length - 1, onClick: () => select(curIndex + 1) }, `${t('board.next')} →`),
                  ),
                )
              : null,
            cur
              ? h('article', {
                  className: 'ib-read', id: 'ib-read', ref: readRef, tabIndex: -1, 'aria-labelledby': 'ib-read-title',
                }, renderItem(cur))
              : null,
          );
        };

        const body = (() => {
          if (data === null && phase !== 'error') {
            return h('div', { className: 'ib-empty', role: 'status' }, t('board.loading'));
          }
          if (data === null) {
            return h(
              'div',
              { className: 'ib-empty', role: 'alert' },
              h('div', { className: 'ib-empty-msg' }, error),
              h('button', { type: 'button', className: 'ib-btn', onClick: load }, t('common.retry')),
            );
          }
          if (days.length === 0) return h('div', { className: 'ib-empty' }, t('board.empty'));
          return renderPanes();
        })();

        /* 刷新失败时保留上一次读到的内容，只在顶部提示并给出重试。 */
        const banner = data !== null && phase === 'error'
          ? h(
              'div',
              { className: 'ib-banner', role: 'alert' },
              h('span', null, `${error}　${t('board.stale')}`),
              h('button', { type: 'button', className: 'ib-btn', onClick: load }, t('common.retry')),
            )
          : null;

        /* 宿主跳过了读不了的简报文件时会回传 warnings，这里列出来，不静默。 */
        const warnings = Array.isArray(data?.warnings) ? data.warnings.filter((text) => !boardBlank(text)) : [];
        const notice = warnings.length > 0
          ? h(
              'div',
              { className: 'ib-notice', role: 'status' },
              h('b', null, tf('board.warnings', { n: warnings.length })),
              warnings.map((text, index) => h('span', { key: index }, text)),
            )
          : null;

        /** 日期跳转：较新一期、当前日期（点开日期面板）、较早一期；点选后列表滚到那一期。主题视图跨日，不显示。 */
        const dateNav = shown === 'brief' && topic === 'all' && days.length > 0
          ? h(
              'nav',
              { className: 'ib-datenav', 'aria-label': t('board.dates') },
              days.length > 1
                ? h('button', {
                    type: 'button', className: 'ib-stepbtn', 'aria-label': t('board.newer'), title: t('board.newer'),
                    disabled: dayIndex <= 0, onClick: () => pickDate(days[dayIndex - 1].date),
                  }, '‹')
                : null,
              /* 只有一天时没有可选的日期，写成文字，不做成按钮。 */
              days.length > 1
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'ib-btn ib-datebtn',
                      'aria-expanded': datesOpen ? 'true' : 'false',
                      'aria-controls': 'ib-daypanel',
                      onClick: () => setDatesOpen((current) => !current),
                    },
                    h('b', null, activeDate ?? ''),
                    h('span', null, [weekday(activeDate ?? ''), tf('board.chooseDate', { n: days.length })].filter(Boolean).join(' · ')),
                    h('span', { className: 'ib-caret', 'aria-hidden': 'true' }),
                  )
                : h('span', { className: 'ib-datebtn ib-datetext' }, h('b', null, activeDate ?? ''), h('span', null, weekday(activeDate ?? ''))),
              days.length > 1
                ? h('button', {
                    type: 'button', className: 'ib-stepbtn', 'aria-label': t('board.older'), title: t('board.older'),
                    disabled: dayIndex < 0 || dayIndex >= days.length - 1, onClick: () => pickDate(days[dayIndex + 1].date),
                  }, '›')
                : null,
            )
          : null;

        const dayPanel = dateNav && datesOpen
          ? h(
              'div',
              { className: 'ib-daypanel', id: 'ib-daypanel' },
              h('div', { className: 'ib-days' }, days.map((entry, index) => {
                const month = entry.date.slice(0, 7);
                const lead = (entry.lead ? (entry.items ?? []).find((item) => item.id === entry.lead.id) : null) ?? entry.items?.[0] ?? null;
                return [
                  index === 0 || days[index - 1].date.slice(0, 7) !== month
                    ? h('div', { className: 'ib-month', key: `m-${month}` }, month) : null,
                  h('button', {
                    key: entry.date, type: 'button', className: 'ib-day',
                    'aria-current': entry.date === activeDate ? 'date' : undefined,
                    onClick: () => pickDate(entry.date),
                  },
                  h('span', { className: 'ib-day-date' }, entry.date.slice(5)),
                  h('span', { className: 'ib-day-wd' }, weekday(entry.date)),
                  h('span', { className: 'ib-day-n' }, tf('board.countItems', { n: entry.items?.length ?? 0 })),
                  lead ? h('span', { className: 'ib-day-lead' }, isV2(lead) ? lead.headline : (lead.title_zh || lead.title)) : null),
                ];
              })),
            )
          : null;

        /** 首页在三种无内容状态下的正文：刊头照常显示，下面是状态说明。 */
        const homeBody = (() => {
          if (data === null && phase !== 'error') return h('div', { className: 'ib-empty', role: 'status' }, t('board.loading'));
          if (data === null) {
            return h(
              'div',
              { className: 'ib-empty', role: 'alert' },
              h('div', { className: 'ib-empty-msg' }, error),
              h('button', { type: 'button', className: 'ib-btn', onClick: load }, t('common.retry')),
            );
          }
          if (days.length === 0) return h('div', { className: 'ib-empty' }, t('board.empty'));
          return renderHome();
        })();

        return h(
          'div',
          { className: 'ib-root', ref: rootRef },
          h('style', null, BOARD_CSS),
          renderSummaryPanel(),
          renderHelpPop(),
          h(
            'div',
            { className: 'ib-shell', 'data-view': shown, onKeyDown: onKeys },
            shown === 'home'
              ? h('main', { className: 'ib-home', ref: homeRef, tabIndex: -1, 'aria-label': t('board.navHome') },
                  renderMast(), banner, notice, homeBody)
              : h(
                  React.Fragment,
                  null,
                  renderTop(),
                  days.length === 0 || shown !== 'brief' ? null : h(
                    'div',
                    { className: 'ib-bar' },
                    dateNav ?? h('div', { className: 'ib-stat' },
                      `${tf('board.countDays', { n: days.length })} · ${tf('board.countItems', { n: totalItems })}`),
                    renderTopics(),
                  ),
                  dayPanel,
                  banner,
                  notice,
                  shown === 'debate' ? renderDebatePage() : shown === 'company' ? renderCompanyPage() : body,
                ),
          ),
        );
      };
    }

    return {
      inject: ['slots', 'locale'],
      /** 纯函数，供测试与其它宿主复用；不发请求。 */
      debatePrompt,
      /** 议题总结的签名与过期判断，纯函数，供测试核对与日更任务同一规则。 */
      debateSignature,
      overviewSignature,
      debateSummary,
      debateOverview,
      /** 公司追踪的签名、总结新鲜度，与议题同一套规则。 */
      companySignature,
      companySummary,
      /** 页面路由的回落规则：没有数据的页面和已撤掉的口径页落回首页。 */
      boardView,
      /** 图记的 path，供测试核对 icon.svg 与 Orca 面板图标是否同一个图形。 */
      mark: BOARD_MARK,
      apply(ctx) {
        const t = ctx.locale.bind(NS);
        const BoardPage = createBoardPage(ctx);

        ctx.effect(
          () =>
            ctx.locale.register(NS, {
              zh: {
                'meta.title': 'Beyond-Token（Token之上）',
                'board.panel': 'Token之上',
                'board.title': 'Token之上',
                'board.kicker': '每日访谈 · 播客 · 讲座',
                'board.subtitle': '访谈与讲座先行，新闻事件归研究日报',
                'board.refresh': '刷新',
                'board.refreshing': '刷新中…',
                'board.loading': '正在读取 briefing/data…',
                'board.empty': '这个工作区还没有简报：先跑一次采集与定稿。',
                'board.topicEmpty': '这个主题下还没有条目。',
                'board.leadKicker': '今天最值得完整听的一项',
                'board.segments': '最相关片段',
                'board.excluded': '本轮排除',
                'board.access': '获取状态',
                'board.evidence': '论证依据',
                'board.relevance': '与研究兴趣的关系',
                'board.stake': '利益相关',
                'board.uncertainty': '不确定性',
                'board.allTopics': '全部主题',
                'board.loadFailed': '读取「Token之上」失败：请确认配置了数据目录（config.dataDir），或工作区里有 briefing/data。',
                'board.autoSwitched': '当前会话的工作区没有简报，已自动切到「{title}」。',
                'board.chooseDate': '共 {n} 天',
                'board.previous': '上一条',
                'board.next': '下一条',
                'board.weekdays': '周日,周一,周二,周三,周四,周五,周六',
                    'board.topics': '研究主题',
                    'board.dates': '日期',
                    'board.newer': '较新一天',
                    'board.older': '较早一天',
                    'board.loadedAt': '读取于 {t}',
                    'board.stale': '下面是上一次读到的内容。',
                    'board.countDays': '{n} 天',
                    'board.countItems': '{n} 条',
                    'board.countNotes': '{n} 项',
                    'board.why': '推荐理由',
                    'board.openAt': '在 YouTube 从 {t} 打开',
                    'board.aboutMinutes': '约 {n} 分钟',
                    'board.origTitle': '原题',
                    'board.form': '形式',
                    'board.duration': '时长',
                    'board.published': '发布',
                    'board.points': '观点',
                    'board.notes': '研判与证据',
                    'board.change': '立场变化',
                    'board.thesis': '主线',
                    'board.chain': '论证链',
                    'board.ptWhy': '因为',
                    'board.basis': '依据',
                    'board.limit': '局限',
                    'board.items': '全部条目',
                    'board.dayEmpty': '这一天没有条目。',
                    'board.listEmpty': '还没有条目。',
                    'board.leadBadge': '当日首选',
                    'board.openDay': '打开这一天的简报',
                    'board.method': '检索方法与限制',
                    'board.window': '采集窗口',
                    'board.generated': '生成于',
                    'board.legend': '观点类型说明',
                    'board.kind.quote': '原话',
                    'board.kind.data': '数据',
                    'board.kind.paraphrase': '转述',
                    'board.kind.analysis': '分析',
                    'board.kind.agenda': '议题',
                    'board.kindDesc.quote': '逐字引用，取自文字稿、字幕或文章原文。',
                    'board.kindDesc.data': '访谈或文章里给出的经营数字。',
                    'board.kindDesc.paraphrase': '没有拿到逐字稿，依据官方提要或章节时间轴转述。',
                    'board.kindDesc.analysis': '简报编者的归纳与判断。',
                    'board.kindDesc.agenda': '节目提纲列出的问题，不代表嘉宾的观点。',
                    'board.backToList': '返回列表',
                    'board.readHint': '↑ ↓ 在列表里换条目，← → 上一条、下一条',
                    'board.showArgs': '展开全部论证',
                    'board.hideArgs': '收起全部论证',
                    'board.topicZero': '暂无',
                    'board.listLabel': '条目列表',
                    'board.reused': '自 {d} 沿用',
                    'board.warnings': '有 {n} 份简报没有读入',
                    'board.chainLimit': '最脆弱一环',
                    'board.level.full': '全文或逐字稿',
                    'board.level.outline': '时间轴加提要',
                    'board.level.summary': '仅提要',
                    'board.level.title': '仅标题',
                    /* —— schema 2 新区块词条（双读期与旧词条并存）—— */
                    'board.summary': '摘要',
                    'board.logic': '论述逻辑',
                    'board.weak': '最弱一环',
                    'board.views': '主要观点',
                    'board.evidence': '证据',
                    'board.prospects': '关键展望',
                    'board.risks': '风险',
                    'board.infer': '编者推断',
                    'board.noProspects': '材料只有标题，本条不写展望。',
                    'board.tie': '论述逻辑第 {n} 环',
                    'board.tieSeen': '正文见论述逻辑第 {n} 环 ↑',
                    'board.logicSteps': '{n} 环因果链',
                    'board.argument': '论证',
                    'board.stepN': '第 {n} 环：',
                    'board.showEvidence': '展开证据',
                    'board.hideEvidence': '收起证据',
                    'board.source': '出处',
                    'board.asr': '机器转写',
                    'board.endRows': '条末行表',
                    'board.entityPerson': '人物',
                    'board.entityOrg': '公司与机构',
                    'board.picks': '相关标的',
                    'board.research': '研究线',
                    'board.material': '材料',
                    'board.keywords': '关键词',
                    'board.theme': '今日主线',
                    'board.gaps': '主题空窗',
                    'board.newsLeads': '具身智能线索',
                    'board.leadsSub': '新闻事件只作线索，不写立场标注，不占条目名额；带可追材料的，取到原文后按访谈或研报入稿。',
                    'board.follow': '可追材料',
                    'board.overview': '今日核心判断一览',
                    'board.ovSrc': '节目与受访者',
                    'board.ovJudge': '核心判断',
                    'board.ovProspect': '关键展望',
                    'board.ovMeta': '材料与立场',
                    'board.blockDesc.summary': '核心判断加粗，标签要点两级；数字与时间点保留。',
                    'board.blockDesc.logic': '因果链逐环编号，细线串起；最弱一环编号标红，挂钩的风险写在这一环下面。链下方的论证用一段话按环的顺序把因果写完整，最后落到标题的结论。',
                    'board.blockDesc.views': '每条判断句左边标观点类型，下面是「标签｜正文」两列证据，灰字出处在末行，局限单独一行；证据可整体收起。',
                    'board.blockDesc.prospects': '向前看的判断与可检验节点，编者推断单独标注。',
                    'board.blockDesc.risks': '左列标签、右列正文；挂在最弱一环的那条只留跳转，正文在论述逻辑里。',
                    'board.blockDesc.infer': '虚线框标「编者推断」的行来自编者推理，其余来自材料。',
                'common.retry': '重试',
                'board.claim': '关注 Token 生成之后的事：AI 如何发展？如何用好 AI？世界还有哪些可能？',
                'board.brandHome': '回到首页',
                'board.navLabel': '页面导航',
                'board.navHome': '首页',
                'board.navBrief': '简报',
                'board.navDebate': '议题交锋',
                'board.issueToday': '今日简报',
                'board.issueLatest': '最新一期',
                'board.issueAge': '{n} 天前',
                'board.md': '{m}月{d}日',
                'board.ymd': '{y}年{m}月{d}日',
                'board.ym': '{y}年{m}月',
                'board.mOnly': '{m}月',
                'board.yOnly': '{y} 年',
                'board.months': '1月,2月,3月,4月,5月,6月,7月,8月,9月,10月,11月,12月',
                'board.homeLead': '先听这一场',
                'board.continue': '接着读论述逻辑与观点',
                'board.homeNoLead': '这一期没有标出首选。',
                'board.level.unknown': '未标等级',
                'board.weekTitle': '近 7 天在谈什么',
                'board.debTitle': '议题交锋',
                'board.debSum': '总结',
                'board.debSumAll': '总结全部议题',
                'board.sumTitleAll': '全部 {n} 个议题',
                'board.sumKickerOne': 'AI 总结',
                'board.sumKickerAll': 'AI 总结 · 总览',
                'board.sumCrux': '分歧实质',
                'board.sumStronger': '哪方证据更硬',
                'board.sumNext': '下一步追什么',
                'board.sumCheck': '检验节点',
                'board.sumSides': '各方立场',
                'board.sumListTitle': '各议题的分歧实质 · 点议题名展开完整总结',
                'board.sumNoCrux': '还没有总结。',
                'board.sumNoActive': '现在没有活跃的议题。',
                'board.sumStaleOne': '立场已更新，总结将在下次日更时重写。下面仍是上一版总结。',
                'board.sumMissingOne': '还没有总结，下次日更时写好。下面先列出各方立场。',
                'board.sumStaleAll': '立场已更新，总结将在下次日更时重写。下面的总览仍是上一版。',
                'board.sumMissingAll': '还没有总览，下次日更时写好。下面先列出各议题已有的总结。',
                'board.sumTagStale': '立场已更新',
                'board.sumTagMissing': '还没有总结',
                'board.sumFoot': 'AI 总结 · 更新于 {d}',
                'board.sumFootNone': '还没有 AI 总结',
                'board.sumEsc': 'Esc 关闭',
                'board.sumCopyPrompt': '复制提示词',
                'board.sumClose': '关闭',
                'board.sumCopied': '提示词已复制，粘贴给 Claude 或 Orca 里的对话即可。',
                'board.sumManual': '剪贴板不可用：提示词已全选，请按 Ctrl+C（Mac 上 ⌘C）复制。',
                'board.debScope': '{n} 个议题在交锋',
                'board.debCoolCount': '{n} 个降温',
                'board.debUpdated': '{d}更新',
                'board.debHint': '点人名进这一条',
                'board.debCheck': '检验节点',
                'board.debNoStance': '未标立场',
                'board.debAll': '全部 {n} 个议题',
                'board.debWindow': '取近 {n} 天的访谈',
                'board.debCoolShow': '降温的议题 {n} 个',
                'board.debCoolHide': '收起降温的议题',
                'board.weekScope': '{a}—{b}，{n} 条，沿用的不重复计 · 悬浮看题目，点方格进这一条',
                'board.legendFresh': '这一期',
                'board.legendEarlier': '此前几天',
                'board.legendClear': '明确',
                'board.legendVague': '模糊',
                'board.sigQ.focus': '注意力在基建、模型还是应用',
                'board.sigQ.outlook': '对 AI 前景悲观还是乐观',
                'board.sigQ.voice': '这是谁的观点',
                'board.sigMain': '{k}为主',
                'board.sigSplit': '分歧 {r}',
                'board.sigSilent': '未表态 {n}',
                'board.cardShare': '{n}/{m}',
                'board.sig.focus.infra': 'AI 基建',
                'board.sig.focus.model': 'AI 模型',
                'board.sig.focus.app': 'AI 应用',
                'board.sig.outlook.bear': '悲观',
                'board.sig.outlook.cautious': '偏谨慎',
                'board.sig.outlook.constructive': '偏乐观',
                'board.sig.outlook.bull': '乐观',
                'board.sig.voice.lab': '模型厂商',
                'board.sig.voice.bigtech': '科技大厂',
                'board.sig.voice.native': 'AI 原生公司',
                'board.sig.voice.incumbent': '成熟企业',
                'board.sig.voice.capital': '投资机构',
                'board.sig.voice.research': '研究与媒体',
                'board.sigAxis.focus.infra': '基建',
                'board.sigAxis.focus.model': '模型',
                'board.sigAxis.focus.app': '应用',
                'board.sigAxis.outlook.bear': '悲观',
                'board.sigAxis.outlook.cautious': '偏谨慎',
                'board.sigAxis.outlook.constructive': '偏乐观',
                'board.sigAxis.outlook.bull': '乐观',
                'board.sigAxis.voice.lab': '模型厂商',
                'board.sigAxis.voice.bigtech': '科技大厂',
                'board.sigAxis.voice.native': 'AI 原生',
                'board.sigAxis.voice.incumbent': '成熟企业',
                'board.sigAxis.voice.capital': '投资机构',
                'board.sigAxis.voice.research': '研究媒体',
                'board.sigDesc.voice.lab': '自研基础模型、以模型为主业的公司的在任负责人与研究者。海外通称前沿实验室（OpenAI、Anthropic、Google DeepMind、xAI），国内通称大模型公司（DeepSeek、月之暗面、智谱、MiniMax、阶跃星辰）',
                'board.sigDesc.voice.bigtech': '互联网平台、云厂商和芯片巨头的在任负责人（亚马逊、微软、谷歌、Meta、英伟达；阿里、腾讯、字节跳动、华为），按业务规模和行业地位判断，不看是否上市',
                'board.sigDesc.voice.native': '从创立起产品就以 AI 为核心的未上市公司（英文常称 AI-native），不分融资阶段和估值：Cursor、Lovable、Cognition，以及具身智能、自动驾驶和 AI 应用创业公司',
                'board.sigDesc.voice.incumbent': '大模型兴起之前已有主业、在原有业务里引入 AI 的公司（英文常称 incumbents，中文常译传统企业或在位企业）：软件与 SaaS、金融、制造、消费、数据服务',
                'board.sigDesc.voice.capital': '一级市场的风险投资与 LP，二级市场的基金经理与分析师',
                'board.sigDesc.voice.research': '学者、独立研究者、媒体人自己的判断，以及没有一方占多数的圆桌',
                'board.voicesTitle': '视角六档',
                'board.voiceRule': '首页「这是谁的观点」和视角筛选按发言人所在机构归档，名称取行业通行叫法。访谈看受访者现职，主持人与节目不算；离开原单位创业的按新公司归档；多方无人占多数的归研究与媒体。材料没有直说、由编者判断的标「模糊」。',
                'board.dayNote': '编者说明',
                'board.filterForm': '形式',
                'board.filterLevel': '材料',
                'board.filterVoice': '视角',
                'board.filterTopic': '主题',
                'board.filterAll': '全部',
                'board.form.audio': '音频',
                'board.form.video': '视频',
                'board.form.text': '文章',
                'board.filterShow': '节目 · 全部',
                'board.filterShowLabel': '按节目筛选',
                'board.feedEmpty': '没有同时满足这几个条件的条目。',
                'board.clearFilters': '清除筛选',
                'board.countOf': '{m} 条里的 {n} 条',
                'board.openIssue': '打开这一期',
                'board.moreDays': '再看更早的 {n} 期',
                'board.rail': '近 7 天的研究线',
                'board.railSub': '{a}—{b} · 点研究线筛选列表',
                'board.railSubCmp': '{a}—{b}，与前 7 天对比 · 点研究线筛选列表',
                'board.railShows': '{n} 个节目：{list}',
                'board.railEtc': ' 等',
                'board.railFlat': '持平',
                'board.listSep': '、',
                'board.homeFoot': '数据来自 {dir}，读入 {n} 份简报',
                'board.homeKeys': 'Esc 从任何一页回到上一级',
                'board.kindRule': '标签越实，离原话越近。实底是原话与数据，实线是转述，浅线是编者的分析，虚线是节目提纲里的议题。',
                'board.argsTitle': '论证链',
                'board.argDesc.why': '这个结论为什么成立。',
                'board.argDesc.basis': '支撑它的数据或案例；没有一手材料时写明「据官方提要」或「推理」。',
                'board.argDesc.limit': '这条观点最脆弱的一环。',
                'board.argDesc.chain_limit': '几条观点合起来的整条论证在什么条件下失效，写在论证链段落下面。',
                'board.levels': '材料等级',
                'board.levelsScope': '{d} 期共 {n} 条',
                'board.levelRule': '「原话」只出现在拿到全文或逐字稿的条目里；其余三档的观点一律标为转述、分析或议题。',
                'board.noMethod': '这一期没有写检索说明。',
                'board.noExcluded': '这一期没有排除项。',
                'board.topicEmptyHint': '已出的 {n} 期里没有归到这条研究线的访谈，有了会出现在这里。',
                'board.backAll': '回到全部主题',
                'board.navCompany': '公司追踪',
                'board.coTitle': '公司追踪',
                'board.coScope': '{n} 家公司',
                'board.coHint': '点一条进那一期简报，没进简报的发文链到原文',
                'board.coName.anthropic': 'Anthropic',
                'board.coName.openai': 'OpenAI',
                'board.coName.google-deepmind': 'Google DeepMind',
                'board.coName.nvidia': '英伟达',
                'board.coOwn': '它自己说',
                'board.coOthers': '别人怎么说它',
                'board.coOwnSub': '本公司员工与高管的访谈、官方发文和署名长文',
                'board.coOthersSub': '投资人、竞争对手、分析师和媒体对它的判断',
                'board.coEssay': '长文',
                'board.coEssays': '长文 {n}',
                'board.coTalks': '访谈与发文 {n}',
                'board.lean.bull': '看多',
                'board.lean.bear': '看空',
                'board.lean.neutral': '中性',
                'board.coTopic.model': '模型',
                'board.coTopic.agent': '智能体',
                'board.coTopic.infra': '基建',
                'board.coTopic.bizmodel': '商业模式',
                'board.coTopic.policy': '政策',
                'board.coTopic.safety': '安全',
                'board.coTopic.other': '其他',
                'board.coTensions': '对不上的地方',
                'board.coTension.vs_others': '对不上',
                'board.coTension.shift': '口风变了',
                'board.coTensionsNone': '它自己说的和别人说的暂时没有对不上的地方，前后口风也没有变。',
                'board.coStance': '整体口径',
                'board.coShifts': '口风变化',
                'board.coWatch': '该盯什么',
                'board.coStale': '有新的说法，总结将在下次日更时重写。下面仍是上一版总结。',
                'board.coMissing': '还没有总结，下次日更时写好。下面先列出两边的说法。',
                'board.coOwnEmpty': '简报里还没有这家公司自己人的访谈或发文。',
                'board.coOthersEmpty': '简报里还没有别人对这家公司的判断。',
                'board.coEmpty': '这一类还没有内容。',
                'board.coMore': '再看更早的 {n} 条',
                'board.coAll': '看四家公司',
                'board.coHomeCounts': '自己说 {a} · 别人说 {b}',
                'board.coNothing': '还没有说法。',
                'board.help': '说明',
                'board.methodFold': '检索方法与排除项',
              },
              en: {
                'meta.title': 'Beyond-Token',
                'board.panel': 'Token之上',
                'board.title': 'Token之上',
                'board.kicker': 'Daily interviews · podcasts · lectures',
                'board.subtitle': 'Interviews first; news events live in the research daily',
                'board.refresh': 'Refresh',
                'board.refreshing': 'Refreshing…',
                'board.loading': 'Reading briefing/data…',
                'board.empty': 'No briefings in this workspace yet: run collection and finalize one.',
                'board.topicEmpty': 'Nothing under this topic yet.',
                'board.leadKicker': 'Today\'s single best listen',
                'board.segments': 'Key segments',
                'board.excluded': 'Excluded this round',
                'board.access': 'Access',
                'board.evidence': 'Evidence',
                'board.relevance': 'Why it matters',
                'board.stake': 'Interests at stake',
                'board.uncertainty': 'Uncertainty',
                'board.allTopics': 'All topics',
                'board.loadFailed': 'Could not load Token之上: check that a data directory is configured (config.dataDir), or that briefing/data exists in the workspace.',
                'board.autoSwitched': 'This workspace has no briefings, so the board switched to “{title}”.',
                'board.chooseDate': '{n} days',
                'board.previous': 'Previous',
                'board.next': 'Next',
                'board.weekdays': 'Sun,Mon,Tue,Wed,Thu,Fri,Sat',
                'board.topics': 'Research topics',
                'board.dates': 'Dates',
                'board.newer': 'Newer day',
                'board.older': 'Older day',
                'board.loadedAt': 'Loaded {t}',
                'board.stale': 'Showing the last loaded content.',
                'board.countDays': '{n} day(s)',
                'board.countItems': '{n} item(s)',
                'board.countNotes': '{n} note(s)',
                'board.why': 'Why this one',
                'board.openAt': 'Open on YouTube at {t}',
                'board.aboutMinutes': '~{n} min',
                'board.origTitle': 'Original title',
                'board.form': 'Format',
                'board.duration': 'Length',
                'board.published': 'Published',
                'board.points': 'Key points',
                'board.notes': 'Assessment & evidence',
                'board.change': 'Shift in position',
                'board.thesis': 'Through-line',
                'board.chain': 'Argument chain',
                'board.ptWhy': 'Because',
                'board.basis': 'Basis',
                'board.limit': 'Limits',
                'board.items': 'All items',
                'board.dayEmpty': 'No items on this day.',
                'board.listEmpty': 'No items yet.',
                'board.leadBadge': 'Pick of the day',
                'board.openDay': 'Open this day\'s briefing',
                'board.method': 'Method & limits',
                'board.window': 'Collection window',
                'board.generated': 'Generated',
                'board.legend': 'Point types',
                'board.kind.quote': 'Quote',
                'board.kind.data': 'Data',
                'board.kind.paraphrase': 'Paraphrase',
                'board.kind.analysis': 'Analysis',
                'board.kind.agenda': 'Agenda',
                'board.kindDesc.quote': 'Verbatim, from a transcript, captions or the article itself.',
                'board.kindDesc.data': 'Business figures stated in the interview or article.',
                'board.kindDesc.paraphrase': 'No transcript obtained; paraphrased from official notes or chapter lists.',
                'board.kindDesc.analysis': 'The briefing editor\'s own synthesis and judgment.',
                'board.kindDesc.agenda': 'A question from the show outline, not a view held by the guest.',
                'board.backToList': 'Back to list',
                'board.readHint': '↑ ↓ move in the list, ← → previous or next',
                'board.showArgs': 'Show all reasoning',
                'board.hideArgs': 'Hide all reasoning',
                'board.topicZero': '0',
                'board.listLabel': 'Items',
                'board.reused': 'Carried over from {d}',
                'board.warnings': '{n} briefing file(s) could not be read',
                'board.chainLimit': 'Weakest link',
                'board.level.full': 'Full text or transcript',
                'board.level.outline': 'Chapters and notes',
                'board.level.summary': 'Notes only',
                'board.level.title': 'Title only',
                /* —— schema 2 blocks (kept alongside legacy entries during dual-read) —— */
                'board.summary': 'Summary',
                'board.logic': 'Reasoning logic',
                'board.weak': 'weakest link',
                'board.views': 'Key views',
                'board.evidence': 'Evidence',
                'board.prospects': 'Prospects',
                'board.risks': 'Risks',
                'board.infer': 'editor inference',
                'board.noProspects': 'Title-only material; no prospects written for this item.',
                'board.tie': 'Logic step {n}',
                'board.tieSeen': 'Text under logic step {n} ↑',
                'board.logicSteps': '{n}-step causal chain',
                'board.argument': 'Argument',
                'board.stepN': 'Step {n}: ',
                'board.showEvidence': 'Show evidence',
                'board.hideEvidence': 'Hide evidence',
                'board.source': 'Source',
                'board.asr': 'machine transcript',
                'board.endRows': 'Item end rows',
                'board.entityPerson': 'People',
                'board.entityOrg': 'Companies & institutions',
                'board.picks': 'Related tickers',
                'board.research': 'Research lines',
                'board.material': 'Material',
                'board.keywords': 'Keywords',
                'board.theme': "Today's through-line",
                'board.gaps': 'Topic gaps',
                'board.newsLeads': 'Embodied AI leads',
                'board.leadsSub': 'News events are leads only: no stance labels, no item quota. Items with traceable source material enter the brief as interviews or reports once fetched.',
                'board.follow': 'Follow-up',
                'board.overview': "Today's key judgments",
                'board.ovSrc': 'Show & guest',
                'board.ovJudge': 'Core judgment',
                'board.ovProspect': 'Key prospect',
                'board.ovMeta': 'Material & stance',
                'board.blockDesc.summary': 'Core judgment in bold, labelled bullets on two levels; numbers and timestamps kept.',
                'board.blockDesc.logic': 'Numbered causal steps joined by a thin line; the weakest step is numbered in red and its risk is written right under it. Below the chain, the argument spells out each cause in one paragraph, in step order, and ends on the headline\'s conclusion.',
                'board.blockDesc.views': 'Each judgment carries its kind on the left; evidence sits below as a label | text table, the source in grey on the last line, limits on their own line; evidence can be hidden as a whole.',
                'board.blockDesc.prospects': 'Forward-looking judgments and checkable milestones; editor inference marked separately.',
                'board.blockDesc.risks': 'Label on the left, text on the right; the risk tied to the weakest step links back to the logic, where its text is written.',
                'board.blockDesc.infer': 'Rows dashed and marked "editor inference" come from editor reasoning; the rest from source material.',
                'common.retry': 'Retry',
                'board.claim': 'What happens after the tokens are generated: Where is AI heading? How do we use it well? What else becomes possible?',
                'board.brandHome': 'Back to home',
                'board.navLabel': 'Sections',
                'board.navHome': 'Home',
                'board.navBrief': 'Briefings',
                'board.navDebate': 'Debates',
                'board.issueToday': 'Today\'s issue',
                'board.issueLatest': 'Latest issue',
                'board.issueAge': '{n} day(s) ago',
                'board.md': '{m}/{d}',
                'board.ymd': '{y}/{m}/{d}',
                'board.ym': '{mon} {y}',
                'board.mOnly': '{mon}',
                'board.yOnly': '{y}',
                'board.months': 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
                'board.homeLead': 'Start with this one',
                'board.continue': 'Continue to logic & views',
                'board.homeNoLead': 'No pick was marked for this issue.',
                'board.level.unknown': 'Unrated',
                'board.weekTitle': 'What the last 7 days were about',
                'board.debTitle': 'Debates',
                'board.debSum': 'Summarize',
                'board.debSumAll': 'Summarize all',
                'board.sumTitleAll': 'All {n} debates',
                'board.sumKickerOne': 'AI summary',
                'board.sumKickerAll': 'AI summary · Overview',
                'board.sumCrux': 'The crux',
                'board.sumStronger': 'Stronger evidence',
                'board.sumNext': 'What to chase next',
                'board.sumCheck': 'Watch for',
                'board.sumSides': 'Sides',
                'board.sumListTitle': 'The crux of each debate · click a title for the full summary',
                'board.sumNoCrux': 'No summary yet.',
                'board.sumNoActive': 'No open debates right now.',
                'board.sumStaleOne': 'The sides have changed; the summary will be rewritten in the next daily run. Below is the previous summary.',
                'board.sumMissingOne': 'No summary yet; it will be written in the next daily run. The sides are listed below.',
                'board.sumStaleAll': 'The sides have changed; the summary will be rewritten in the next daily run. The overview below is the previous one.',
                'board.sumMissingAll': 'No overview yet; it will be written in the next daily run. Existing summaries are listed below.',
                'board.sumTagStale': 'Sides changed',
                'board.sumTagMissing': 'No summary yet',
                'board.sumFoot': 'AI summary · updated {d}',
                'board.sumFootNone': 'No AI summary yet',
                'board.sumEsc': 'Esc closes',
                'board.sumCopyPrompt': 'Copy prompt',
                'board.sumClose': 'Close',
                'board.sumCopied': 'Prompt copied. Paste it into Claude or a chat in Orca.',
                'board.sumManual': 'Clipboard unavailable: the prompt is selected, press Ctrl+C (⌘C on a Mac).',
                'board.debScope': '{n} open debates',
                'board.debCoolCount': '{n} cooling',
                'board.debUpdated': 'updated {d}',
                'board.debHint': 'click a name to open that item',
                'board.debCheck': 'Watch for',
                'board.debNoStance': 'No stance',
                'board.debAll': 'All {n} debates',
                'board.debWindow': 'from the last {n} days',
                'board.debCoolShow': '{n} cooling debates',
                'board.debCoolHide': 'Hide cooling debates',
                'board.weekScope': '{a}–{b}, {n} item(s), carried-over ones counted once · hover for the title, click a square to open it',
                'board.legendFresh': 'This issue',
                'board.legendEarlier': 'Earlier days',
                'board.legendClear': 'stated',
                'board.legendVague': 'inferred',
                'board.sigQ.focus': 'Infrastructure, models or applications',
                'board.sigQ.outlook': 'Bearish or bullish on AI',
                'board.sigQ.voice': 'Whose view this is',
                'board.sigMain': 'Mostly {k}',
                'board.sigSplit': 'split {r}',
                'board.sigSilent': '{n} with no stance',
                'board.cardShare': '{n} of {m}',
                'board.sig.focus.infra': 'AI infrastructure',
                'board.sig.focus.model': 'AI models',
                'board.sig.focus.app': 'AI applications',
                'board.sig.outlook.bear': 'Bearish',
                'board.sig.outlook.cautious': 'Cautious',
                'board.sig.outlook.constructive': 'Constructive',
                'board.sig.outlook.bull': 'Bullish',
                'board.sig.voice.lab': 'Model labs',
                'board.sig.voice.bigtech': 'Big Tech',
                'board.sig.voice.native': 'AI-native companies',
                'board.sig.voice.incumbent': 'Incumbents',
                'board.sig.voice.capital': 'Investors',
                'board.sig.voice.research': 'Research & media',
                'board.sigAxis.focus.infra': 'Infra',
                'board.sigAxis.focus.model': 'Models',
                'board.sigAxis.focus.app': 'Apps',
                'board.sigAxis.outlook.bear': 'Bearish',
                'board.sigAxis.outlook.cautious': 'Cautious',
                'board.sigAxis.outlook.constructive': 'Constr.',
                'board.sigAxis.outlook.bull': 'Bullish',
                'board.sigAxis.voice.lab': 'Labs',
                'board.sigAxis.voice.bigtech': 'Big Tech',
                'board.sigAxis.voice.native': 'AI-native',
                'board.sigAxis.voice.incumbent': 'Incumbents',
                'board.sigAxis.voice.capital': 'Investors',
                'board.sigAxis.voice.research': 'Research',
                'board.sigDesc.voice.lab': "Sitting leaders and researchers at companies whose main business is their own foundation models: frontier labs abroad (OpenAI, Anthropic, Google DeepMind, xAI) and China's large-model companies (DeepSeek, Moonshot, Zhipu, MiniMax, StepFun)",
                'board.sigDesc.voice.bigtech': 'Sitting leaders at internet platforms, cloud providers and chip giants (Amazon, Microsoft, Google, Meta, Nvidia; Alibaba, Tencent, ByteDance, Huawei), judged by scale, listed or not',
                'board.sigDesc.voice.native': 'Private companies built around AI from day one, at any funding stage: Cursor, Lovable, Cognition, plus embodied-AI, autonomous-driving and AI-app startups',
                'board.sigDesc.voice.incumbent': 'Companies whose business predates the large-model wave and that now bring AI into it: software and SaaS, finance, manufacturing, consumer, data services',
                'board.sigDesc.voice.capital': 'Venture investors and LPs, fund managers and sell-side analysts',
                'board.sigDesc.voice.research': 'Academics, independent researchers, media voices of their own, and panels with no majority side',
                'board.voicesTitle': 'Six voices',
                'board.voiceRule': 'The “whose view” card and the voice filter file each speaker by the organisation they work for, using the names the industry uses. Interviews go by the guest’s current job, never the host or the show; people who left to found a company go by the new company; panels with no majority side count as research & media. Labels the editor inferred rather than read in the material are marked vague.',
                'board.dayNote': 'Editor\'s note',
                'board.filterForm': 'Format',
                'board.filterLevel': 'Source',
                'board.filterVoice': 'Voice',
                'board.filterTopic': 'Topic',
                'board.filterAll': 'All',
                'board.form.audio': 'Audio',
                'board.form.video': 'Video',
                'board.form.text': 'Article',
                'board.filterShow': 'Show · all',
                'board.filterShowLabel': 'Filter by show',
                'board.feedEmpty': 'No item matches all of these filters.',
                'board.clearFilters': 'Clear filters',
                'board.countOf': '{n} of {m} item(s)',
                'board.openIssue': 'Open this issue',
                'board.moreDays': 'Show {n} earlier issue(s)',
                'board.rail': 'Research lines, last 7 days',
                'board.railSub': '{a}–{b} · pick a line to filter the list',
                'board.railSubCmp': '{a}–{b}, against the 7 days before · pick a line to filter the list',
                'board.railShows': '{n} show(s): {list}',
                'board.railEtc': ' and more',
                'board.railFlat': 'flat',
                'board.listSep': ', ',
                'board.homeFoot': 'Data from {dir}; {n} briefing file(s) read',
                'board.homeKeys': 'Esc goes up one level from any page',
                'board.kindRule': 'The heavier the tag, the closer to the speaker\'s own words. Solid is a quote or a figure, outlined is a paraphrase, light is the editor\'s analysis, dashed is a question from the show outline.',
                'board.argsTitle': 'Reasoning',
                'board.argDesc.why': 'Why the conclusion holds.',
                'board.argDesc.basis': 'The figures or cases behind it; marked “from official notes” or “inference” when there is no first-hand material.',
                'board.argDesc.limit': 'The weakest step of this point.',
                'board.argDesc.chain_limit': 'The condition under which the whole argument fails; shown under the argument-chain paragraph.',
                'board.levels': 'Source levels',
                'board.levelsScope': '{n} item(s) across {d} issue(s)',
                'board.levelRule': 'A “Quote” tag only appears on items with full text or a transcript; on the other three levels every point is a paraphrase, an analysis or an agenda item.',
                'board.noMethod': 'No method note was written for this issue.',
                'board.noExcluded': 'Nothing was excluded in this issue.',
                'board.topicEmptyHint': ' None of the {n} issue(s) so far has an interview on this research line; it will show up here when one does.',
                'board.backAll': 'Back to all topics',
                'board.navCompany': 'Companies',
                'board.coTitle': 'Companies',
                'board.coScope': '{n} companies',
                'board.coHint': 'click an entry to open it in the briefing; posts outside the briefing link to the source',
                'board.coName.anthropic': 'Anthropic',
                'board.coName.openai': 'OpenAI',
                'board.coName.google-deepmind': 'Google DeepMind',
                'board.coName.nvidia': 'NVIDIA',
                'board.coOwn': 'In its own words',
                'board.coOthers': 'What others say',
                'board.coOwnSub': 'Interviews with its staff and executives, official posts and signed essays',
                'board.coOthersSub': 'Judgments from investors, competitors, analysts and the media',
                'board.coEssay': 'Essay',
                'board.coEssays': 'Essays {n}',
                'board.coTalks': 'Interviews & posts {n}',
                'board.lean.bull': 'Bullish',
                'board.lean.bear': 'Bearish',
                'board.lean.neutral': 'Neutral',
                'board.coTopic.model': 'Models',
                'board.coTopic.agent': 'Agents',
                'board.coTopic.infra': 'Infrastructure',
                'board.coTopic.bizmodel': 'Business model',
                'board.coTopic.policy': 'Policy',
                'board.coTopic.safety': 'Safety',
                'board.coTopic.other': 'Other',
                'board.coTensions': 'Where things don\'t line up',
                'board.coTension.vs_others': 'Doesn\'t match',
                'board.coTension.shift': 'Tone shifted',
                'board.coTensionsNone': 'Nothing it says clashes with what others say, and its tone has not shifted.',
                'board.coStance': 'Overall line',
                'board.coShifts': 'Shifts in tone',
                'board.coWatch': 'What to watch',
                'board.coStale': 'There are new statements; the summary will be rewritten in the next daily run. Below is the previous summary.',
                'board.coMissing': 'No summary yet; it will be written in the next daily run. Both sides are listed below.',
                'board.coOwnEmpty': 'No interview or post from this company\'s own people in the briefings yet.',
                'board.coOthersEmpty': 'No outside judgment of this company in the briefings yet.',
                'board.coEmpty': 'Nothing of this kind yet.',
                'board.coMore': 'Show {n} earlier',
                'board.coAll': 'All four companies',
                'board.coHomeCounts': '{a} own · {b} from others',
                'board.coNothing': 'Nothing said yet.',
                'board.help': 'About',
                'board.methodFold': 'Method & exclusions',
              },
            }),
          'beyond-token: dictionaries',
        );

        /* Left sidebar entry: always present, opens the board in the central pane. */
        ctx.effect(
          () =>
            ctx.slots.inject('sidebar.panellist', () =>
              ctx.slots.register(
                { name: 'sidebar.panellist', id: PLUGIN_ID, order: 30, label: () => t('board.panel'), locale: NS },
                (props) => h(BoardGlyph, { size: props?.size }),
              ),
            ),
          'beyond-token: sidebar entry',
        );

        /* Token之上页：读每日生成的访谈简报成稿，不做编辑。 */
        ctx.effect(
          () =>
            ctx.slots.inject('main', () =>
              ctx.slots.register({ name: 'main', key: PLUGIN_ID, locale: NS }, BoardPage),
            ),
          'beyond-token: board page',
        );
      },
    };
  },
});
