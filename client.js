/**
 * Browser half of Beyond-Token (Token之上), V0.1.
 *
 * One entry point: the left sidebar 「Token之上」 item that opens the read-only
 * daily briefing board in the central pane. The page speaks to the Host over
 * one exact Fetch route (GET /api/beyond-token/board); it never sends a model
 * request, never writes a file, and works while a Session is running.
 *
 * Three views: home (masthead + latest issue), briefs (date list + reader),
 * and method (annotation definitions + this issue's method and exclusions).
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
     * Token之上 图记：一条基线，上面立着一个方块。与页内刊名前面的图形相同。
     * @param {{ size?: number }} props - icon props from the sidebar slot.
     * @returns {object} the svg element.
     */
    function BoardGlyph(props) {
      const size = typeof props?.size === 'number' ? props.size : 22;
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('rect', { x: 4, y: 4.5, width: 9.5, height: 9.5 }),
        h('rect', { x: 4, y: 17.3, width: 16, height: 2.4 }),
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
  display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;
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

.ib-root .ib-foot{margin:18px 10px 0 14px;padding-top:10px;border-top:1px solid var(--ib-line)}
.ib-root .ib-fold-meta{color:var(--ib-fg2);font-variant-numeric:tabular-nums}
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
 * —— 第二轮新增：品牌区、全局导航、首页、口径页 ——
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
.ib-root .ib-home,.ib-root .ib-method{flex:1;min-height:0;overflow-y:auto;outline:0;padding-bottom:40px;scrollbar-width:thin;scrollbar-color:var(--ib-thumb) transparent}
.ib-root .ib-method{margin-top:10px;border-top:1px solid var(--ib-line2)}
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
.ib-root .ib-front{display:grid;grid-template-columns:minmax(0,1fr)}
.ib-root .ib-band{display:contents}
.ib-root .ib-bh{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;padding:6px 0;border-top:1px solid var(--ib-line2);font-size:12.5px;line-height:1.6;color:var(--ib-fg2)}
.ib-root .ib-bh h2{flex:none;margin:0;font-size:12.5px;line-height:1.6;font-weight:650;letter-spacing:.04em;color:var(--ib-fg)}
.ib-root .ib-bh span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.ib-root .ib-bb{min-width:0;padding:6px 0 28px}
/* 首选：与阅读栏题头同一个组件，题目换成刊头字体 */
.ib-root .ib-ihead[data-home="true"] .ib-ititle{margin-top:6px;font-family:var(--ib-serif);font-size:clamp(21px,2.4cqi,26px);line-height:1.42;font-weight:700}
.ib-root .ib-ihead[data-home="true"] .ib-thesis{font-size:16px}
.ib-root .ib-ihead[data-home="true"] .ib-link:first-child{background:transparent;border-color:var(--ib-line2);color:inherit;font-weight:400}
.ib-root .ib-ihead[data-home="true"] .ib-link:first-child:hover{border-color:var(--ib-fg)}
.ib-root .ib-go{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--ib-fg);border-radius:7px;padding:4px 14px;background:var(--ib-fg);color:var(--ib-bg);font-size:13px;line-height:1.6;font-weight:600;white-space:nowrap}
.ib-root .ib-go:hover{opacity:.86}

/* 材料等级的图例（口径页用） */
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

/* 口径页 */
.ib-root .ib-lede{margin:0;padding:16px 0 18px;max-width:42em;font-size:15px;line-height:1.85}
.ib-root .ib-prose{max-width:41em;padding-top:8px;font-size:14.5px;line-height:1.85;overflow-wrap:anywhere}
.ib-root .ib-prose p{margin:0}
.ib-root .ib-prose p + p{margin-top:10px}
.ib-root .ib-prose p + dl{margin-top:12px}
.ib-root .ib-prose ul{margin:0;padding:0;list-style:none}
.ib-root .ib-prose li{position:relative;padding-left:15px}
.ib-root .ib-prose li::before{content:"";position:absolute;left:2px;top:.82em;width:4px;height:4px;border-radius:50%;background:var(--ib-fg2)}
.ib-root .ib-prose li + li{margin-top:9px}
.ib-root .ib-prose .ib-legend{gap:9px 14px;font-size:14.5px;line-height:1.75}
.ib-root .ib-prose .ib-legend dt{font-size:13px;font-weight:600;white-space:nowrap}
.ib-root .ib-prose .ib-levels{max-width:24em;font-size:14.5px}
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
/* 首页的概览卡片、列表与右栏；口径页的分栏 */
@container ib (min-width:600px){
  .ib-root .ib-item{grid-template-columns:148px minmax(0,1fr)}
  /* 滚过筛选条之后，三行筛选留在列表上方；底色用页面底色，盖住从下面滚过的条目 */
  .ib-root .ib-filters{position:sticky;top:0;z-index:3;background:var(--ib-bg)}
  .ib-root .ib-home{scroll-padding-top:176px}
}
@container ib (min-width:600px) and (max-width:1079px){
  .ib-root .ib-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ib-root .ib-cards[data-n="3"] > .ib-card:last-child{grid-column:1 / -1}
}
@container ib (min-width:900px){
  .ib-root .ib-lead2{grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)}
  .ib-root .ib-lead2[data-solo="true"]{grid-template-columns:minmax(0,1fr)}
  .ib-root .ib-front{grid-template-columns:minmax(0,1.62fr) minmax(300px,1fr);grid-template-rows:repeat(3,40px auto)}
  .ib-root .ib-band[data-col="a"] > *{grid-column:1}
  .ib-root .ib-band[data-col="b"] > *{grid-column:2}
  .ib-root .ib-band > .ib-bh{grid-row:var(--r);min-height:0}
  .ib-root .ib-band > .ib-bb{grid-row:calc(var(--r) + 1) / span var(--s)}
  .ib-root .ib-band[data-col="a"] > .ib-bb{padding-right:32px}
  .ib-root .ib-band[data-col="b"] > .ib-bh{padding-left:28px}
  .ib-root .ib-band[data-col="b"] > .ib-bb{padding-left:28px;border-left:1px solid var(--ib-line)}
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
  .ib-root .ib-bb{padding-bottom:22px}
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
/* 论述逻辑：一段连续文字，环节间箭头由渲染端加；最弱一环虚线 */
.ib-root .ib-logic-p{margin:0;font-size:15px;line-height:2.05;overflow-wrap:anywhere}
.ib-root .ib-arr{color:var(--ib-fg2);font-weight:650}
.ib-root .ib-weak{text-decoration:underline dashed var(--ib-err);text-underline-offset:5px}
.ib-root .ib-weak sup{margin-left:3px;font-size:11px;color:var(--ib-err);white-space:nowrap}
/* 主要观点：一级判断加粗，二级证据默认展开 */
.ib-root .ib-vgroup + .ib-vgroup{margin-top:10px}
.ib-root .ib-vgroup-h{margin:0 0 2px;font-size:13.5px;font-weight:650;color:var(--ib-fg2);letter-spacing:.03em}
.ib-root .ib-claims > li{row-gap:2px}
.ib-root .ib-claim b{font-weight:650}
.ib-root .ib-asr{display:inline-block;margin-left:8px;padding:0 5px;border:1px solid var(--ib-line2);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap;vertical-align:.1em}
.ib-root .ib-evidence{grid-column:2;list-style:none;margin:4px 0 2px;padding:2px 0 2px 12px;border-left:2px solid var(--ib-line2)}
.ib-root .ib-evidence li{position:relative;padding-left:12px;font-size:13.5px;line-height:1.8;color:var(--ib-fg2)}
.ib-root .ib-evidence li::before{content:"";position:absolute;left:0;top:.8em;width:4px;height:4px;background:var(--ib-fg2)}
.ib-root .ib-evidence b{color:var(--ib-fg);font-weight:600}
.ib-root .ib-infer{display:inline-block;margin-left:7px;padding:0 5px;border:1px dashed var(--ib-fg2);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-fg2);white-space:nowrap;vertical-align:.1em}
.ib-root .ib-pmeta{grid-column:2;margin:2px 0 4px;font-size:12.5px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-pmeta span{display:block}
.ib-root .ib-pmeta i{font-style:normal;font-weight:600;margin-right:6px}
/* 关键展望与风险 */
.ib-root .ib-pros-list > li,.ib-root .ib-risk-list > li{grid-template-columns:minmax(0,1fr);row-gap:2px}
/* 展望是单列网格：证据须回到第 1 列、落在判断句下方（默认 grid-column:2 会挤出隐式第二列） */
.ib-root .ib-pros-list .ib-evidence{grid-column:1}
.ib-root .ib-tie{display:inline-block;margin-left:8px;padding:0 5px;border:1px solid var(--ib-err);border-radius:3px;font-size:11px;line-height:1.6;color:var(--ib-err);white-space:nowrap;vertical-align:.1em}
/* 条末行表 */
.ib-root .ib-ents{display:flex;flex-wrap:wrap;gap:4px 14px}
.ib-root .ib-ent i{font-style:normal;color:var(--ib-fg2);font-size:12.5px;margin-left:4px}
.ib-root .ib-research p{margin:0 0 4px}
.ib-root .ib-mat-text{margin-left:8px}
/* 今日核心判断一览：窄屏每条一块堆叠 */
.ib-root .ib-ovsec{margin-top:18px}
.ib-root .ib-ov-h{margin:0 0 8px;font-size:15.5px;font-weight:650;letter-spacing:.02em}
.ib-root .ib-ov{border-top:1.5px solid var(--ib-line2)}
.ib-root .ib-ov-r{border-bottom:1px solid var(--ib-line);padding:12px 0}
.ib-root .ib-ov-head{display:none}
.ib-root .ib-ov-r > div{min-width:0}
.ib-root .ib-ov-no{float:left;margin-right:8px;font-weight:650}
.ib-root .ib-ov-link{color:var(--ib-brand);font-weight:650}
.ib-root .ib-ov-src b{margin-right:8px}
.ib-root .ib-ov-src span{color:var(--ib-fg2);font-size:12.5px;margin-right:8px}
.ib-root .ib-ov-j{margin-top:4px}
.ib-root .ib-ov-jbtn{display:block;width:100%;text-align:left}
.ib-root .ib-ov-jbtn:hover b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.ib-root .ib-ov-jbtn b{display:block;font-size:15px;line-height:1.6;font-weight:650}
.ib-root .ib-ov-jbtn span{display:block;margin-top:2px;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-ov-p{margin-top:6px;font-size:13px;line-height:1.7;color:var(--ib-fg2)}
.ib-root .ib-ov-p b{color:var(--ib-fg);font-weight:600}
.ib-root .ib-ov-m{margin-top:6px}
.ib-root .ib-sigtag{display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--ib-line);border-radius:3px;font-size:11.5px;line-height:1.7;color:var(--ib-fg2);white-space:nowrap}
.ib-root .ib-sig-infer{border-style:dashed}
/* 900 以上：一览表五栏同一张网格，行 display:contents 共用行轨，行线贯通（不嵌套 subgrid） */
@container ib (min-width:900px){
  .ib-root .ib-ov{display:grid;grid-template-columns:2.6em minmax(9em,.85fr) minmax(0,2fr) minmax(0,1.35fr) 9.5em;column-gap:0}
  .ib-root .ib-ov-r{display:contents}
  .ib-root .ib-ov-r > div{border-bottom:1px solid var(--ib-line);padding:12px 20px 12px 0;margin:0}
  .ib-root .ib-ov-r > div:last-child{padding-right:0}
  .ib-root .ib-ov-head{display:contents}
  .ib-root .ib-ov-head > div{padding:8px 20px 8px 0;font-size:12px;font-weight:650;color:var(--ib-fg2);letter-spacing:.04em;border-bottom:1px solid var(--ib-line2)}
  .ib-root .ib-ov-no{float:none;margin:0}
  .ib-root .ib-ov-src span{display:block;margin-top:2px}
  .ib-root .ib-ov-j{margin-top:0}
  .ib-root .ib-ov-m .ib-sigtag{display:block;width:max-content;margin-top:4px}
}
@container ib (min-width:1080px){
  .ib-root .ib-ov-r > div,.ib-root .ib-ov-head > div{padding-right:26px}
  .ib-root .ib-ov-r > div:last-child,.ib-root .ib-ov-head > div:last-child{padding-right:0}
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
     *   voice   这是谁的观点：资本市场、创业公司、AI 新贵、头部实验室、大厂、研究与媒体。访谈看受访者，不看主持人和节目
     * 每项写成 { v, clear, why }：v 取下面登记的值；clear 为 false 表示材料里没有直说、是编者推断；why 是一句依据。
     * 也接受只写一个字符串。词条键为 board.sig.<项>.<值>。
     */
    const BOARD_SIGNALS = {
      focus: ['infra', 'model', 'app'],
      outlook: ['bear', 'cautious', 'constructive', 'bull'],
      voice: ['capital', 'startup', 'upstart', 'lab', 'bigtech', 'research'],
    };

    /**
     * 读出一条里的某项内容标注。没写、或写了未登记的值，返回 null，对应的方格和筛选都不出现。
     * @param {object} item - Briefing item.
     * @param {'focus'|'outlook'|'voice'} field - Which signal.
     * @returns {{v: string, clear: boolean, why: string}|null} the signal.
     */
    function boardSignal(item, field) {
      const raw = item?.signals?.[field];
      const value = typeof raw === 'string' ? raw : raw?.v;
      if (!BOARD_SIGNALS[field].includes(value)) return null;
      return { v: value, clear: typeof raw === 'string' || raw.clear !== false, why: typeof raw === 'string' ? '' : String(raw.why ?? '') };
    }

    /** 形式归成三类，按 form 文字里的关键词判断；一条可以同时属于两类（音频＋视频）。词条键为 board.form.<id>。 */
    const BOARD_FORMS = [['audio', /音频|播客/], ['video', /视频/], ['text', /文章|博客|讲稿/]];

    /**
     * Build the read-only briefing board.
     *
     * 这个页面只读：数据来自工作区的 briefing/data/*.brief.json，
     * 数据是外部生成的成稿文件；这里不做编辑，只读呈现。
     *
     * 三种页面：首页（刊头 + 最新一期的版面）、简报（列表栏 + 阅读栏）、口径（标注定义 + 当期方法与排除项）。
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
        /** 当前页面：home 首页，brief 简报（当日或主题），method 口径。每次打开都从首页落地。 */
        const [view, setView] = React.useState('home');
        const rootRef = React.useRef(null);
        const homeRef = React.useRef(null);
        const methodRef = React.useRef(null);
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
        const day = dayIndex >= 0 ? days[dayIndex] : null;
        const busy = phase === 'loading' || phase === 'refreshing';
        /** 没有数据时简报页无从显示，一律落回首页；口径页的定义部分不依赖数据。 */
        const shown = view === 'brief' && days.length === 0 ? 'home' : view;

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
        /* 跨日阅读时当前日期跟着选中条目走：日期导航、组头标记与口径页都指向正在读的那一期。 */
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
          if (scrollDate.current !== null) {
            const target = list.querySelector(`[data-gdate="${scrollDate.current}"]`);
            scrollDate.current = null;
            if (target) {
              list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top;
              return;
            }
          }
          list.querySelector('.ib-row[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
        }, [shown, topic, activeDate, curKey]);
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

        /** 换页。离开首页时记下滚动位置和出发的入口，回来时还原。 */
        const go = (next, from) => {
          if (next === shown) return;
          if (shown === 'home') { homeScroll.current = homeRef.current?.scrollTop ?? 0; homeKey.current = from ?? null; }
          entered.current = 'nav';
          setDatesOpen(false);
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

        React.useEffect(() => {
          if (entered.current === null) return;
          const mode = entered.current;
          entered.current = null;
          if (shown === 'home') {
            const home = homeRef.current;
            if (!home) return;
            home.scrollTop = homeScroll.current;
            (home.querySelector(`[data-hk="${homeKey.current}"]`) ?? home).focus({ preventScroll: true });
            return;
          }
          if (shown === 'method') { methodRef.current?.focus({ preventScroll: true }); return; }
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
         * Esc 逐级向上：日期面板 → 窄屏的阅读栏回列表 → 回首页。
         */
        const onKeys = (event) => {
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
          const target = event.target;
          if (target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
          if (event.key === 'Escape') {
            if (shown === 'home') return;
            event.preventDefault();
            if (datesOpen) setDatesOpen(false);
            else if (shown === 'brief' && pane === 'read' && backVisible()) backToList();
            else go('home');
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

        /** 材料等级的文字标签；没写或写了未登记的值时返回 null。 */
        const renderLevel = (item) => (BOARD_LEVEL.includes(item.access_level)
          ? h('span', { key: 'level', className: 'ib-level', 'data-level': item.access_level }, t(`board.level.${item.access_level}`))
          : null);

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
          return h('dl', { className: 'ib-ledger ib-summary' }, cells.map(([id, label, content]) => [
            h('dt', { key: `${id}-t` }, label),
            h('dd', { key: `${id}-d` }, content),
          ]));
        };

        /** 论证链：把 3–5 个观点串起来的论证段，整段原样显示；chain_limit 有内容时在段落下面单独标出。 */
        const renderChain = (item) => {
          if (boardBlank(item.chain) && boardBlank(item.chain_limit)) return null;
          return h(
            'section',
            { className: 'ib-sec ib-chain' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.chain'))),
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

        /** 阅读栏里的一条访谈。分段顺序固定，缺内容的段整段不出现。 */
        /** 论述逻辑（schema 2）：steps 用「→」拼成一段连续文字，最弱一环虚线标注；窄屏也不竖排。 */
        const renderLogic = (item) => {
          const lg = item.logic;
          if (!lg || !Array.isArray(lg.steps) || lg.steps.length === 0) return null;
          return h(
            'section',
            { className: 'ib-sec ib-logic' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.logic'))),
            h('p', { className: 'ib-logic-p' }, lg.steps.flatMap((step, i) => [
              i > 0 ? h('span', { key: `a${i}`, className: 'ib-arr', 'aria-hidden': 'true' }, ' → ') : null,
              h('span', { key: `s${i}`, className: i === lg.weak ? 'ib-step ib-weak' : 'ib-step' },
                step,
                i === lg.weak ? h('sup', null, t('board.weak')) : null),
            ])),
          );
        };

        /** 主要观点（schema 2）：按 group 分组，一级判断加粗带 kind 与时间戳，二级证据默认展开、可收起。 */
        const renderViews = (item, key) => {
          const views = item.views ?? [];
          const claims = views.flatMap((g) => g.claims ?? []);
          if (claims.length === 0) return null;
          const asr = item.transcript?.source === 'asr';
          const isOpen = (index) => openArgs[`${key}#${index}`] ?? deepArgs;
          const allOpen = claims.every((c, index) => (c.evidence ?? []).length === 0 || isOpen(index));
          let idx = 0;
          return h(
            'section',
            { className: 'ib-sec ib-views' },
            h(
              'div',
              { className: 'ib-sec-h' },
              h('h3', null, t('board.views')),
              renderTally(item),
              h('button', {
                type: 'button', className: 'ib-textbtn', 'aria-expanded': allOpen ? 'true' : 'false',
                onClick: () => {
                  const next = !allOpen;
                  setDeepArgs(next);
                  setOpenArgs((current) => {
                    const draft = { ...current };
                    claims.forEach((c, index) => {
                      if ((c.evidence ?? []).length > 0) draft[`${key}#${index}`] = next;
                    });
                    return draft;
                  });
                },
              }, allOpen ? t('board.hideArgs') : t('board.showArgs')),
            ),
            views.map((g, gi) => h(
              'div',
              { key: gi, className: 'ib-vgroup' },
              g.group ? h('h4', { className: 'ib-vgroup-h' }, g.group) : null,
              h('ul', { className: 'ib-points ib-claims' }, (g.claims ?? []).map((c) => {
                const index = idx++;
                const ev = c.evidence ?? [];
                const open = ev.length > 0 && isOpen(index);
                return h(
                  'li',
                  { key: `${index}-${c.anchor ?? ''}` },
                  kindTag(c.kind),
                  h(
                    'span',
                    { className: 'ib-pt ib-claim' },
                    h('b', null, c.claim),
                    /* 机器转写的原话旁标「机器转写」（D1）。 */
                    c.kind === '原话' && asr ? h('span', { className: 'ib-asr' }, t('board.asr')) : null,
                    c.anchor && !boardBlank(c.anchor)
                      ? h('span', { className: 'ib-anchor' }, renderStamps(c.anchor, item.links))
                      : null,
                  ),
                  ev.length > 0
                    ? h('button', {
                        type: 'button', className: 'ib-argbtn', 'aria-expanded': open ? 'true' : 'false',
                        onClick: () => setOpenArgs((current) => ({ ...current, [`${key}#${index}`]: !open })),
                      }, h('span', { className: 'ib-caret', 'aria-hidden': 'true' }, '▸'), t('board.evidence'))
                    : null,
                  open
                    ? h('ul', { className: 'ib-evidence' }, ev.map((row, ei) => h(
                        'li',
                        { key: ei },
                        h('b', null, `${row.label}：`),
                        row.text,
                        row.infer ? h('span', { className: 'ib-infer' }, t('board.infer')) : null,
                      )))
                    : null,
                  h('p', { className: 'ib-pmeta' },
                    boardBlank(c.basis) ? null : h('span', null, h('i', null, t('board.basis')), c.basis),
                    boardBlank(c.limit) ? null : h('span', null, h('i', null, t('board.limit')), c.limit)),
                );
              })),
            )),
          );
        };

        /** 关键展望（schema 2）：theme。judgment 两级，details 写对象与可检验节点。 */
        const renderProspects = (item) => {
          const pros = item.prospects ?? [];
          if (pros.length === 0) {
            return item.access_level === 'title'
              ? h('section', { className: 'ib-sec ib-prospects' },
                  h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.prospects'))),
                  h('p', { className: 'ib-muted' }, t('board.noProspects')))
              : null;
          }
          return h(
            'section',
            { className: 'ib-sec ib-prospects' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.prospects'))),
            h('ul', { className: 'ib-points ib-pros-list' }, pros.map((p, i) => h(
              'li',
              { key: i },
              h('span', { className: 'ib-pt' },
                h('b', null, `${p.theme}。`),
                p.judgment,
                p.infer ? h('span', { className: 'ib-infer' }, t('board.infer')) : null),
              (p.details ?? []).length > 0
                ? h('ul', { className: 'ib-evidence' }, p.details.map((d, di) => h(
                    'li',
                    { key: di },
                    h('b', null, `${d.label}：`),
                    d.text,
                    d.infer ? h('span', { className: 'ib-infer' }, t('board.infer')) : null,
                  )))
                : null,
            ))),
          );
        };

        /** 风险（schema 2）：带 step 的一条标「论述逻辑第 N 环」，与最弱一环挂钩。 */
        const renderRisks = (item) => {
          const risks = item.risks ?? [];
          if (risks.length === 0) return null;
          return h(
            'section',
            { className: 'ib-sec ib-risks' },
            h('div', { className: 'ib-sec-h' }, h('h3', null, t('board.risks'))),
            h('ul', { className: 'ib-points ib-risk-list' }, risks.map((r, i) => h(
              'li',
              { key: i },
              h('span', { className: 'ib-pt' },
                h('b', null, `${r.label}：`),
                r.text,
                'step' in r ? h('span', { className: 'ib-tie' }, tf('board.tie', { n: r.step + 1 })) : null),
            ))),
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
              h('dt', { key: `${id}-t` }, label),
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

        /**
         * 图记：一条基线，上面立着一个方块。基线是 Token，方块是建在它之上的东西。
         * 用 currentColor 画，随宿主深浅变化；左侧栏的入口图标建议用同一个图形。
         */
        const renderMark = () => h(
          'svg',
          { className: 'ib-mark', viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' },
          h('rect', { x: 2, y: 3, width: 12, height: 12 }),
          h('rect', { x: 2, y: 19, width: 20, height: 3 }),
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

        /** 全局导航：三种页面。主题与日期是「简报」页的两种取法，放在简报页的工具行和首页的模块里。 */
        const renderNav = () => h(
          'nav',
          { className: 'ib-nav', 'aria-label': t('board.navLabel') },
          [['home', 'board.navHome'], ['brief', 'board.navBrief'], ['method', 'board.navMethod']].map(([id, label]) => h('button', {
            key: id, type: 'button', className: 'ib-navbtn',
            'aria-current': shown === id ? 'page' : undefined,
            disabled: id === 'brief' && days.length === 0,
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

        /**
         * 左右两栏的分组。同一侧的分组依次占第 1、3、5 行（组头）和第 2、4、6 行（组体）；
         * 一侧分组少时，最后一组的组体跨到底，两栏底边对齐。
         * @param {Array<{id: string, title: string, aside?: string, kind?: string, body: any}>} left - 左栏分组。
         * @param {Array<{id: string, title: string, aside?: string, kind?: string, body: any}>} right - 右栏分组。
         * @returns {object} the grid element.
         */
        const renderBands = (left, right) => {
          const total = Math.max(left.length, right.length, 1) * 2;
          const place = (list, col) => list.map((band, index) => h(
            'section',
            {
              key: band.id, className: 'ib-band', 'data-col': col, 'aria-labelledby': `ib-bh-${band.id}`,
              style: { '--r': index * 2 + 1, '--s': index === list.length - 1 ? total - index * 2 - 1 : 1 },
            },
            h('div', { className: 'ib-bh' },
              h('h2', { id: `ib-bh-${band.id}` }, band.title),
              band.aside ? h('span', null, band.aside) : null),
            h('div', { className: 'ib-bb', 'data-kind': band.kind }, band.body),
          ));
          return h('div', { className: 'ib-front' }, place(left, 'a'), place(right, 'b'));
        };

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
            h('h3', { className: 'ib-card-q', id: `ib-card-${field}` }, t(`board.sigQ.${field}`)),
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
                  h('span', { className: 'ib-flabel', id: 'ib-f-voice' }, t('board.filterVoice')),
                  h('div', { className: 'ib-fchips', role: 'group', 'aria-labelledby': 'ib-f-voice' },
                    chip('voice', 'all', t('board.filterAll')),
                    BOARD_SIGNALS.voice.map((value) => chip('voice', value, t(`board.sig.voice.${value}`), { title: t(`board.sigDesc.voice.${value}`) }))))
              : h('div', { className: 'ib-frow' },
                  h('span', { className: 'ib-flabel', id: 'ib-f-level' }, t('board.filterLevel')),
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
          return h(
            'button',
            { type: 'button', key: hk, className: 'ib-item', 'data-hk': hk, onClick: () => openItem(row, false, hk) },
            h('span', { className: 'ib-item-src' }, boardShow(item.show) || item.guest || ''),
            h(
              'span',
              { className: 'ib-item-main' },
              h('span', { className: 'ib-item-title' }, boardTail(isV2(item) ? item.headline : (item.title_zh || item.title))),
              h(
                'span',
                { className: 'ib-item-meta' },
                lead ? h('span', { className: 'ib-badge' }, t('board.leadBadge')) : null,
                boardSignal(item, 'voice') ? h('span', { className: 'ib-voice' }, t(`board.sig.voice.${boardSignal(item, 'voice').v}`)) : null,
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
                  cell('ib-ov-src', [
                    h('b', { key: 's' }, boardShow(item.show)),
                    h('span', { key: 'g' }, (item.guest ?? '').split('（')[0].split('｜')[0]),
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
                  onClick: () => { setActiveDate(entry.date); go('method', 'method'); },
                }, `${[excluded > 0 ? `${t('board.excluded')} ${tf('board.countNotes', { n: excluded })}` : null, t('board.toMethod')].filter(Boolean).join(' · ')} →`),
              ),
            ),
            /* 近 7 天的内容分布：条目带 signals 标注才出现，一张卡片一个问题。 */
            cards.length > 0
              ? h(
                  'section',
                  { className: 'ib-over ib-week', key: 'week', 'aria-labelledby': 'ib-week-h' },
                  h(
                    'div',
                    { className: 'ib-sech' },
                    h('h2', { id: 'ib-week-h' }, t('board.weekTitle')),
                    h('p', null,
                      h('span', null, tf('board.weekScope', {
                        a: tf('board.md', { m: weekStart.getMonth() + 1, d: weekStart.getDate() }), b: monthDay(entry.date), n: wrows.length,
                      })),
                      h('span', { className: 'ib-legendline' },
                        h('span', null, h('i', { className: 'ib-sq', 'data-w': 'new' }), t('board.legendFresh')),
                        h('span', null, h('i', { className: 'ib-sq', 'data-w': 'old' }), t('board.legendEarlier')),
                        h('span', null, h('i', { className: 'ib-sq', 'data-w': 'old', 'data-clear': 'false' }), t('board.legendVague')))),
                  ),
                  h('div', { className: 'ib-cards', 'data-n': cards.length }, cards),
                )
              : null,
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
         * 口径页：这套简报凭什么可信。左栏是三样标注的定义（观点类型、论证链、材料等级），
         * 右栏是选中那一期的检索方法与排除项。原先折叠在列表栏页尾的三项搬到这里。
         */
        const renderMethod = () => {
          const excluded = Array.isArray(day?.excluded) ? day.excluded : [];
          const windowText = day?.window?.since && day?.window?.until
            ? `${t('board.window')}：${minute(day.window.since)} – ${minute(day.window.until)}`
            : null;
          const generatedText = day?.generated_at ? `${t('board.generated')}：${minute(day.generated_at)}` : null;
          const all = days.flatMap((entry) => entry.items ?? []);
          const dateText = [day?.date, weekday(day?.date ?? '')].filter(Boolean).join(' ');
          const left = [
            {
              id: 'kinds', title: t('board.legend'),
              body: h('div', { className: 'ib-prose' },
                h('p', null, t('board.kindRule')),
                h('dl', { className: 'ib-legend' }, Object.entries(BOARD_KIND).map(([name, meta]) => [
                  h('dt', { key: `${meta.id}-t` }, kindTag(name)),
                  h('dd', { key: `${meta.id}-d` }, t(`board.kindDesc.${meta.id}`)),
                ]))),
            },
            /* 双读：旧稿的「因为/依据/局限」图例只在还有旧稿时显示；新稿换成六个区块的定义。 */
            ...(all.some((item) => !isV2(item)) ? [{
              id: 'args', title: t('board.argsTitle'),
              body: h('div', { className: 'ib-prose' },
                h('dl', { className: 'ib-legend' }, [...BOARD_ARGS, ['chain_limit', 'board.chainLimit']].map(([field, label]) => [
                  h('dt', { key: `${field}-t` }, t(label)),
                  h('dd', { key: `${field}-d` }, t(`board.argDesc.${field}`)),
                ]))),
            }] : []),
            ...(all.some(isV2) ? [{
              id: 'blocks', title: t('board.blocksTitle'),
              body: h('div', { className: 'ib-prose' },
                h('dl', { className: 'ib-legend' }, ['summary', 'logic', 'views', 'prospects', 'risks', 'infer'].map((id) => [
                  h('dt', { key: `${id}-t` }, t(`board.${id}`)),
                  h('dd', { key: `${id}-d` }, t(`board.blockDesc.${id}`)),
                ]))),
            }] : []),
            {
              id: 'levels', title: t('board.levels'),
              aside: all.length > 0 ? tf('board.levelsScope', { d: days.length, n: all.length }) : null,
              body: h('div', { className: 'ib-prose' },
                h('p', null, t('board.levelRule')),
                h('dl', { className: 'ib-levels' }, BOARD_LEVEL.map((level) => {
                  const count = all.filter((item) => item.access_level === level).length;
                  return h('div', { key: level },
                    h('dt', null,
                      h('span', { className: 'ib-cell ib-sw', 'data-level': level, 'aria-hidden': 'true' }), t(`board.level.${level}`)),
                    all.length > 0 ? h('dd', null, tf('board.countItems', { n: count })) : null);
                }))),
            },
          ];
          /* 新稿封面行表的完整版进静态归档页；看板口径页当期一栏放其余行（主线、人物与机构、标的、关键词、空窗）。 */
          const coverBody = isV2Day(day) ? (() => {
            const items = day.items ?? [];
            const cover = day.cover ?? {};
            const persons = []; const orgs = []; const picks = []; const kws = [];
            for (const it of items) {
              for (const x of it.entities ?? []) {
                const list = x.role === '相关标的' ? picks : x.kind === 'person' ? persons : orgs;
                if (!list.includes(x.name)) list.push(x.name);
              }
              for (const k of it.keywords ?? []) if (!kws.includes(k)) kws.push(k);
            }
            return h('div', { className: 'ib-prose' },
              boardBlank(cover.theme) ? null : h('p', null, h('b', null, t('board.theme')), ' ', cover.theme),
              persons.length > 0 ? h('p', null, h('b', null, t('board.entityPerson')), ' ', persons.join('、')) : null,
              orgs.length > 0 ? h('p', null, h('b', null, t('board.entityOrg')), ' ', orgs.join('、')) : null,
              picks.length > 0 ? h('p', null, h('b', null, t('board.picks')), ' ', picks.join('、')) : null,
              kws.length > 0 ? h('p', null, h('b', null, t('board.keywords')), ' ', kws.slice(0, 14).join(' · ')) : null,
              (cover.gaps ?? []).map((g, i) => h('p', { key: `gap${i}` },
                h('span', { className: 'ib-rowtag', style: toneStyle(g.topic) },
                  h('span', { className: 'ib-dot', 'aria-hidden': 'true' }),
                  topics[g.topic]?.short ?? topics[g.topic]?.name ?? g.topic),
                ' ', g.text)));
          })() : null;
          const right = day ? [
            ...(coverBody ? [{
              id: 'cover', title: t('board.coverRows'), aside: dateText,
              body: coverBody,
            }] : []),
            {
              id: 'method', title: t('board.method'), aside: dateText,
              body: h('div', { className: 'ib-prose' },
                boardBlank(day.note) ? null : h('p', null, day.note),
                day.method ? h('p', null, day.method) : null,
                boardBlank(day.note) && !day.method ? h('p', null, t('board.noMethod')) : null,
                windowText || generatedText
                  ? h('p', { className: 'ib-fold-meta' }, [windowText, generatedText].filter(Boolean).join('　'))
                  : null),
            },
            {
              id: 'excluded', title: t('board.excluded'), aside: tf('board.countNotes', { n: excluded.length }),
              body: h('div', { className: 'ib-prose' }, excluded.length > 0
                ? h('ul', null, excluded.map((text, index) => h('li', { key: index }, text)))
                : h('p', null, t('board.noExcluded'))),
            },
          ] : [];
          return h(
            'main',
            { className: 'ib-method', ref: methodRef, tabIndex: -1, 'aria-label': t('board.navMethod') },
            h('p', { className: 'ib-lede' }, t('board.methodLede')),
            renderBands(left, right),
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
          const excluded = Array.isArray(day?.excluded) ? day.excluded : [];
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
              );
            }),
            h(
              'footer',
              { className: 'ib-foot', key: 'foot' },
              h('button', { type: 'button', className: 'ib-textbtn', onClick: () => go('method') },
                `${[excluded.length > 0 ? `${t('board.excluded')} ${tf('board.countNotes', { n: excluded.length })}` : null, t('board.toMethod')].filter(Boolean).join(' · ')} →`),
            ),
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
            rows.length > 0
              ? h('footer', { className: 'ib-foot', key: 'foot' },
                  h('button', { type: 'button', className: 'ib-textbtn', onClick: () => go('method') }, `${t('board.toMethod')} →`))
              : null,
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
        const dateNav = shown !== 'home' && (shown === 'method' || topic === 'all') && days.length > 0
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
                  days.length === 0 ? null : h(
                    'div',
                    { className: 'ib-bar' },
                    dateNav ?? h('div', { className: 'ib-stat' },
                      `${tf('board.countDays', { n: days.length })} · ${tf('board.countItems', { n: totalItems })}`),
                    shown === 'method' ? null : renderTopics(),
                  ),
                  dayPanel,
                  banner,
                  notice,
                  shown === 'method' ? renderMethod() : body,
                ),
          ),
        );
      };
    }

    return {
      inject: ['slots', 'locale'],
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
                    'board.blocksTitle': '区块定义',
                    'board.coverRows': '当期封面',
                    'board.blockDesc.summary': '核心判断加粗，标签要点两级；数字与时间点保留。',
                    'board.blockDesc.logic': '因果链环节用箭头连成一段，虚线标出最脆弱一环。',
                    'board.blockDesc.views': '一级判断带类型与位置，二级证据默认展开；依据与局限灰字。',
                    'board.blockDesc.prospects': '向前看的判断与可检验节点，编者推断单独标注。',
                    'board.blockDesc.risks': '风险与最弱一环挂钩，标出对应环节。',
                    'board.blockDesc.infer': '虚线框标「编者推断」的行来自编者推理，其余来自材料。',
                'common.retry': '重试',
                'board.claim': '关注 Token 生成之后的事：AI 如何发展？如何用好 AI？世界还有哪些可能？',
                'board.brandHome': '回到首页',
                'board.navLabel': '页面导航',
                'board.navHome': '首页',
                'board.navBrief': '简报',
                'board.navMethod': '口径',
                'board.issueToday': '今日简报',
                'board.issueLatest': '最新一期',
                'board.issueAge': '{n} 天前',
                'board.md': '{m}月{d}日',
                'board.homeLead': '先听这一场',
                'board.continue': '接着读论述逻辑与观点',
                'board.homeNoLead': '这一期没有标出首选。',
                'board.level.unknown': '未标等级',
                'board.weekTitle': '近 7 天在谈什么',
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
                'board.sig.voice.capital': '资本市场',
                'board.sig.voice.startup': '创业公司',
                'board.sig.voice.upstart': 'AI 新贵',
                'board.sig.voice.lab': '头部实验室',
                'board.sig.voice.bigtech': '大厂',
                'board.sig.voice.research': '研究与媒体',
                'board.sigAxis.focus.infra': '基建',
                'board.sigAxis.focus.model': '模型',
                'board.sigAxis.focus.app': '应用',
                'board.sigAxis.outlook.bear': '悲观',
                'board.sigAxis.outlook.cautious': '偏谨慎',
                'board.sigAxis.outlook.constructive': '偏乐观',
                'board.sigAxis.outlook.bull': '乐观',
                'board.sigAxis.voice.capital': '资本',
                'board.sigAxis.voice.startup': '创业',
                'board.sigAxis.voice.upstart': '新贵',
                'board.sigAxis.voice.lab': '实验室',
                'board.sigAxis.voice.bigtech': '大厂',
                'board.sigAxis.voice.research': '研究媒体',
                'board.sigDesc.voice.capital': '投资人、分析师、做市与发行一侧的看法',
                'board.sigDesc.voice.startup': '还没到独角兽规模的未上市公司的创始人与高管',
                'board.sigDesc.voice.upstart': '未上市、估值到了独角兽规模的 AI 公司；没有公开估值的按声量判断',
                'board.sigDesc.voice.lab': '做前沿模型的实验室的在任负责人与研究者',
                'board.sigDesc.voice.bigtech': '上市大公司的在任负责人',
                'board.sigDesc.voice.research': '学者、独立研究者、媒体人自己的判断，以及没有一方占多数的圆桌',
                'board.dayNote': '编者说明',
                'board.toMethod': '检索方法与标注口径',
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
                'board.methodLede': '这套简报的可信度靠三样标注：每条观点的类型、每条观点的论证链、每个条目拿到的材料等级。左边是三样标注的定义，右边是选中这一期的检索方法和没有收进来的条目。访谈与讲座先行，新闻事件归研究日报。',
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
                'board.blocksTitle': 'Block definitions',
                'board.coverRows': 'Issue cover',
                'board.blockDesc.summary': 'Core judgment in bold, labelled bullets on two levels; numbers and timestamps kept.',
                'board.blockDesc.logic': 'Causal steps joined by arrows into one paragraph; the weakest link is dashed.',
                'board.blockDesc.views': 'First-level judgments carry kind and position; second-level evidence expands by default; basis and limit in grey.',
                'board.blockDesc.prospects': 'Forward-looking judgments and checkable milestones; editor inference marked separately.',
                'board.blockDesc.risks': 'Risks tied to the weakest link, with the step number shown.',
                'board.blockDesc.infer': 'Rows dashed and marked "editor inference" come from editor reasoning; the rest from source material.',
                'common.retry': 'Retry',
                'board.claim': 'What happens after the tokens are generated: Where is AI heading? How do we use it well? What else becomes possible?',
                'board.brandHome': 'Back to home',
                'board.navLabel': 'Sections',
                'board.navHome': 'Home',
                'board.navBrief': 'Briefings',
                'board.navMethod': 'Method',
                'board.issueToday': 'Today\'s issue',
                'board.issueLatest': 'Latest issue',
                'board.issueAge': '{n} day(s) ago',
                'board.md': '{m}/{d}',
                'board.homeLead': 'Start with this one',
                'board.continue': 'Continue to logic & views',
                'board.homeNoLead': 'No pick was marked for this issue.',
                'board.level.unknown': 'Unrated',
                'board.weekTitle': 'What the last 7 days were about',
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
                'board.sig.voice.capital': 'Capital markets',
                'board.sig.voice.startup': 'Startups',
                'board.sig.voice.upstart': 'AI unicorns',
                'board.sig.voice.lab': 'Frontier labs',
                'board.sig.voice.bigtech': 'Big companies',
                'board.sig.voice.research': 'Research & media',
                'board.sigAxis.focus.infra': 'Infra',
                'board.sigAxis.focus.model': 'Models',
                'board.sigAxis.focus.app': 'Apps',
                'board.sigAxis.outlook.bear': 'Bearish',
                'board.sigAxis.outlook.cautious': 'Cautious',
                'board.sigAxis.outlook.constructive': 'Constr.',
                'board.sigAxis.outlook.bull': 'Bullish',
                'board.sigAxis.voice.capital': 'Capital',
                'board.sigAxis.voice.startup': 'Startups',
                'board.sigAxis.voice.upstart': 'Unicorns',
                'board.sigAxis.voice.lab': 'Labs',
                'board.sigAxis.voice.bigtech': 'Big co.',
                'board.sigAxis.voice.research': 'Research',
                'board.sigDesc.voice.capital': 'Investors, analysts and the sell side',
                'board.sigDesc.voice.startup': 'Founders and executives of private companies below unicorn scale',
                'board.sigDesc.voice.upstart': 'Private AI companies at unicorn scale; judged by prominence when no valuation is public',
                'board.sigDesc.voice.lab': 'Sitting leaders and researchers at frontier model labs',
                'board.sigDesc.voice.bigtech': 'Sitting leaders at large listed companies',
                'board.sigDesc.voice.research': 'Academics, independent researchers, media voices of their own, and panels with no majority side',
                'board.dayNote': 'Editor\'s note',
                'board.toMethod': 'Method and labelling rules',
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
                'board.methodLede': 'Three labels carry the trust in this briefing: the type of each point, the reasoning behind each point, and the level of source material obtained for each item. Definitions are on the left; the method and the exclusions of the selected issue are on the right. Interviews and lectures come first; news events live in the research daily.',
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
