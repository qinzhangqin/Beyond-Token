/**
 * 把 board-host.js 路由返回的结构化数据排成 Markdown，给模型和终端看。
 * 标签文字取自 client.js 的中文词条（helpers.t），与看板一致。
 */

/** 单次工具结果的字数上限；超出时截断并说明。 */
export const MAX_TEXT = 16000;

/** 截断过长的文字。 */
export function cap(text, max = MAX_TEXT) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n……（结果过长，已截到前 ${max} 字。请缩小 limit 或换更具体的参数。）`;
}

/** 表格单元格：去掉换行和竖线。 */
function cell(value) {
  return String(value ?? '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '｜').trim() || '—';
}

/** 截短一段文字。 */
function clip(value, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const list = (value) => (Array.isArray(value) ? value : []);

/** 主题 slug → 名字。 */
function topicNames(slugs, topics) {
  return list(slugs).map((slug) => (topics && topics[slug] && topics[slug].name) || slug).join('、');
}

/** 一条的题头，旧稿退回 thesis。 */
function headline(item) {
  return String(item.headline || item.thesis || item.title_zh || item.title || '（无题头）');
}

/** 一条的标注：焦点、态度、视角。旧值 startup / upstart 并进 AI 原生公司。 */
function signalLine(item, t) {
  const sig = item.signals && typeof item.signals === 'object' ? item.signals : {};
  const parts = [];
  for (const axis of ['focus', 'outlook', 'voice']) {
    const one = sig[axis];
    if (!one || typeof one.v !== 'string') continue;
    const v = axis === 'voice' && (one.v === 'startup' || one.v === 'upstart') ? 'native' : one.v;
    const label = t(`board.sig.${axis}.${v}`);
    parts.push(`${label}${one.clear === false ? '（模糊）' : ''}`);
  }
  return parts.join(' · ');
}

/** 材料等级。 */
function levelLabel(level, t) {
  return level ? t(`board.level.${level}`) : t('board.level.unknown');
}

/** 'briefs' → Markdown。 */
export function formatBriefs(value, { t }) {
  const lines = [
    `# Token之上 · 最近 ${value.briefs.length} 期简报（共 ${value.total} 期）`,
    '',
    '| 日期 | 条数 | 首选 | 今日主线 |',
    '|---|---|---|---|',
  ];
  for (const brief of value.briefs) {
    const lead = brief.lead ? `${brief.lead.id} ${brief.lead.headline}` : '';
    lines.push(`| ${brief.date} | ${brief.items} | ${cell(clip(lead, 60))} | ${cell(clip(brief.theme, 80))} |`);
  }
  lines.push('', '看某一期用 get_brief（date），看单条详情再加 item_id。');
  if (value.warnings.length > 0) lines.push('', `跳过的文件：${value.warnings.join('；')}`);
  void t;
  return lines.join('\n');
}

/** 'brief'（一期）→ Markdown。 */
export function formatIssue(value, { t, limit }) {
  const { brief, topics } = value;
  const items = list(brief.items);
  const shown = items.slice(0, limit);
  const lines = [`# ${brief.date} 简报（${items.length} 条）`, ''];
  if (brief.cover && brief.cover.theme) lines.push(`**今日主线**：${brief.cover.theme}`, '');
  if (brief.lead && brief.lead.id) {
    lines.push(`**首选**：${brief.lead.id}${brief.lead.why ? `。${brief.lead.why}` : ''}`, '');
  }
  for (const item of shown) {
    lines.push(`## ${item.id} · ${headline(item)}`);
    const source = [item.guest, item.show || item.outlet].filter(Boolean).join('｜');
    if (source) lines.push(`- 受访者与来源：${source}`);
    lines.push(`- 主题：${topicNames(item.topics, topics) || '—'}；材料：${levelLabel(item.access_level, t)}`);
    const sig = signalLine(item, t);
    if (sig) lines.push(`- 标注：${sig}`);
    if (item.summary && item.summary.core) lines.push(`- 摘要：${item.summary.core}`);
    lines.push('');
  }
  if (items.length > shown.length) lines.push(`（另有 ${items.length - shown.length} 条未列出，可加大 limit。）`, '');
  const gaps = list(brief.cover && brief.cover.gaps);
  if (gaps.length > 0) {
    lines.push('**主题空窗**');
    for (const gap of gaps) lines.push(`- ${topicNames([gap.topic], topics)}：${gap.text}`);
    lines.push('');
  }
  const leads = list(brief.news_leads);
  if (leads.length > 0) lines.push(`**具身新闻线索**：${leads.length} 条（${leads.map((n) => clip(n.title, 30)).join('；')}）`, '');
  lines.push(`看单条详情：get_brief（date: "${brief.date}", item_id: "<条目 id>"）。`);
  return lines.join('\n');
}

/** 一组「标签：正文」行。 */
function labelLines(rows, indent = '') {
  return list(rows)
    .filter((row) => row && (row.text || row.label))
    .map((row) => `${indent}- ${row.label ? `**${row.label}**：` : ''}${row.text ?? ''}${row.infer ? '（编者推断）' : ''}`);
}

/** 'brief'（一条）→ Markdown。 */
export function formatItem(value, { t }) {
  const { item, topics, date } = value;
  const lines = [`# ${headline(item)}`, ''];
  lines.push(`- 出处：${date} · ${item.id}（data/${date}.brief.json 条目 ${item.id}）`);
  if (item.guest) lines.push(`- 受访者：${item.guest}`);
  const show = [item.show || item.outlet, item.occ].filter(Boolean).join('；');
  if (show) lines.push(`- 节目与场合：${show}`);
  const form = [item.form, item.duration, typeof item.published_at === 'string' ? item.published_at.slice(0, 10) : ''].filter(Boolean).join(' · ');
  if (form) lines.push(`- 形式：${form}`);
  lines.push(`- 材料：${levelLabel(item.access_level, t)}${item.access ? `（${item.access}）` : ''}`);
  lines.push(`- 主题：${topicNames(item.topics, topics) || '—'}`);
  const sig = signalLine(item, t);
  if (sig) lines.push(`- 标注：${sig}`);
  if (item.title) lines.push(`- 原标题：${item.title}`);
  lines.push('');

  if (item.summary) {
    lines.push('## 摘要', '');
    if (item.summary.core) lines.push(item.summary.core, '');
    lines.push(...labelLines(item.summary.bullets));
    lines.push('');
  }

  if (item.logic && list(item.logic.steps).length > 0) {
    lines.push('## 论述逻辑', '');
    list(item.logic.steps).forEach((step, i) => {
      lines.push(`${i + 1}. ${step}${item.logic.weak === i ? '（最弱一环）' : ''}`);
    });
    lines.push('');
    if (item.logic.argument) lines.push(`**论证**：${item.logic.argument}`, '');
  }

  const views = list(item.views);
  if (views.length > 0) {
    lines.push('## 主要观点', '');
    for (const group of views) {
      if (group && group.group) lines.push(`### ${group.group}`, '');
      for (const claim of list(group && group.claims)) {
        const where = [claim.anchor, claim.basis].filter(Boolean).join('；');
        lines.push(`- 【${claim.kind || '观点'}】${claim.claim}${where ? `（${where}）` : ''}`);
        lines.push(...labelLines(claim.evidence, '  '));
        if (claim.limit) lines.push(`  - **局限**：${claim.limit}`);
      }
      lines.push('');
    }
  }

  const prospects = list(item.prospects);
  if (prospects.length > 0) {
    lines.push('## 关键展望', '');
    for (const one of prospects) {
      lines.push(`- **${one.theme || '展望'}**：${one.judgment || ''}${one.infer ? '（编者推断）' : ''}`);
      lines.push(...labelLines(one.details, '  '));
    }
    lines.push('');
  }

  const risks = list(item.risks);
  if (risks.length > 0) {
    lines.push('## 风险', '');
    for (const risk of risks) {
      lines.push(`- **${risk.label || '风险'}**：${risk.text || ''}${Number.isInteger(risk.step) ? `（对应论述逻辑第 ${risk.step + 1} 环）` : ''}`);
    }
    lines.push('');
  }

  /* 旧稿（没有 headline / views）的三个键。 */
  if (!item.headline && (item.chain || item.points)) {
    lines.push('## 旧稿内容', '');
    if (item.chain) lines.push(`- 链条：${Array.isArray(item.chain) ? item.chain.join(' → ') : item.chain}`);
    for (const point of list(item.points)) lines.push(`- ${typeof point === 'string' ? point : point && (point.text || point.claim) || ''}`);
    lines.push('');
  }

  const more = [];
  if (item.stake) more.push(`- **利益相关**：${item.stake}`);
  if (item.uncertainty) more.push(`- **不确定性**：${item.uncertainty}`);
  for (const r of list(item.research)) more.push(`- **与研究（${topicNames([r.topic], topics)}）**：${r.text}`);
  const entities = list(item.entities).map((e) => [e.name, e.role].filter(Boolean).join('·')).filter(Boolean);
  if (entities.length > 0) more.push(`- **人物与机构**：${entities.join('、')}`);
  if (list(item.keywords).length > 0) more.push(`- **关键词**：${item.keywords.join('、')}`);
  for (const link of list(item.links)) if (link && link.url) more.push(`- **原始链接**：${link.label || '链接'} ${link.url}`);
  if (item.transcript && item.transcript.url) more.push(`- **全文**：${item.transcript.url}`);
  if (more.length > 0) lines.push('## 其他', '', ...more, '');
  return lines.join('\n').trimEnd();
}

/** 总结状态的中文。 */
function stateLabel(state) {
  return { fresh: '最新', stale: '已过期（立场有更新）', missing: '还没有总结' }[state] || state;
}

/** 'debates' → Markdown。 */
export function formatDebates(value, { helpers, limit, status }) {
  if (!value.available) {
    return '# 议题交锋\n\n还没有 debates.json：数据目录上一级（briefing/）里没有议题文件，或文件读不了。' +
      (value.warnings.length > 0 ? `\n\n${value.warnings.join('；')}` : '');
  }
  const scope = { active: '活跃', cooling: '降温', all: '全部' }[status];
  const shown = value.debates.slice(0, limit);
  const lines = [
    `# 议题交锋（${scope} ${value.debates.length} 个，共 ${value.total} 个；更新于 ${value.updated || '—'}）`,
    '',
  ];
  if (status !== 'cooling' && value.overview) {
    const overview = helpers.debateOverview({ debates: value.debates, overview: value.overview });
    if (overview.overview) {
      lines.push(`**本周总览**（${stateLabel(overview.state)}）：${overview.overview.text}`, '');
    }
  }
  lines.push('| id | 议题 | 问题 | 各方 | 最近出现 | 状态 | 总结 |', '|---|---|---|---|---|---|---|');
  for (const one of shown) {
    const sides = list(one.sides);
    const stances = [...new Set(sides.map((side) => side && side.stance).filter(Boolean))];
    const summary = helpers.debateSummary(one);
    lines.push(`| ${cell(one.id)} | ${cell(one.title)} | ${cell(clip(one.question, 50))} | ${sides.length} 方：${cell(stances.join(' / '))} | ${cell(one.last_seen)} | ${one.status === 'cooling' ? '降温' : '活跃'} | ${stateLabel(summary.state)} |`);
  }
  if (value.debates.length > shown.length) lines.push('', `（另有 ${value.debates.length - shown.length} 个未列出，可加大 limit。）`);
  lines.push('', '看某个议题的各方说法和 AI 总结：get_debate_summary（id）。');
  return lines.join('\n');
}

/** 'debate_summary'：一个议题 → Markdown。 */
export function formatDebate(debate, { helpers, paths, days, updated, windowDays, limit }) {
  const sides = list(debate.sides);
  const lines = [`# 议题：${debate.title || debate.id}`, ''];
  if (debate.question) lines.push(`- 问题：${debate.question}`);
  lines.push(`- 状态：${debate.status === 'cooling' ? '降温' : '活跃'}；首次出现 ${debate.first_seen || '—'}，最近 ${debate.last_seen || '—'}`);
  if (debate.check) lines.push(`- 检验节点：${debate.check}`);
  lines.push('', `## 各方（${sides.length} 方）`, '');
  const groups = new Map();
  for (const side of sides.slice(0, limit)) {
    if (!side || typeof side !== 'object') continue;
    const key = side.stance || '未标立场';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(side);
  }
  for (const [stance, members] of groups) {
    lines.push(`**${stance}**`);
    for (const side of members) {
      lines.push(`- ${side.who || '—'}（${side.date || '—'}，${side.item || '—'}）：${side.claim || ''}`);
    }
    lines.push('');
  }
  if (sides.length > limit) lines.push(`（另有 ${sides.length - limit} 方未列出，可加大 limit。）`, '');

  const { state, summary } = helpers.debateSummary(debate);
  lines.push(`## AI 总结（${companyStateLabel(state)}${summary && summary.updated ? `，写于 ${summary.updated}` : ''}）`, '');
  if (summary) {
    if (summary.crux) lines.push(`- **分歧实质**：${summary.crux}`);
    if (summary.stronger) lines.push(`- **哪方证据更硬**：${summary.stronger}`);
    if (summary.next.length > 0) {
      lines.push('- **下一步追什么**：');
      for (const next of summary.next) lines.push(`  - ${next}`);
    }
    if (summary.check) lines.push(`- **检验**：${summary.check}`);
    lines.push('');
  }
  if (state !== 'fresh') {
    const prompt = helpers.debatePrompt([debate], { paths, days, updated, windowDays });
    lines.push(
      state === 'stale' ? '立场已更新，总结将在下次日更时重写。下面是看板「复制提示词」的同一段文字，可直接用来重写：' : '还没有总结。下面是看板「复制提示词」的同一段文字，可直接用来写总结：',
      '',
      '```text',
      prompt,
      '```',
    );
  }
  return lines.join('\n').trimEnd();
}

/** 'search' → Markdown。 */
export function formatSearch(value, { topics, filters }) {
  const scope = filters.filter(Boolean).join('，');
  const lines = [`# 搜索「${value.query}」${scope ? `（${scope}）` : ''}：${value.total} 条命中${value.total > value.hits.length ? `，列出前 ${value.hits.length} 条` : ''}`, ''];
  if (value.hits.length === 0) {
    lines.push('没有命中。可以换个词、去掉主题或日期限制，或用 list_briefs 看最近几期。');
    return lines.join('\n');
  }
  lines.push('| 日期 | 条目 | 题头 | 受访者 | 主题 | 命中字段 |', '|---|---|---|---|---|---|');
  for (const hit of value.hits) {
    lines.push(`| ${hit.date} | ${hit.id} | ${cell(clip(hit.headline, 50))} | ${cell(clip(hit.guest, 24))} | ${cell(topicNames(hit.topics, topics))} | ${cell(hit.matched.join('、'))} |`);
  }
  lines.push('', '**命中片段**', '');
  for (const hit of value.hits) lines.push(`- ${hit.date} ${hit.id}：${hit.snippet}`);
  lines.push('', '看单条详情：get_brief（date, item_id）。');
  return lines.join('\n');
}

/** 公司追踪里的一条说法：日期 · 谁（职务）〔标签〕：说法（出处）。长文与没进简报的发文写标题和原文链接。 */
function companyLine(entry, { t, side }) {
  const tags = [];
  if (entry.kind === 'essay') tags.push(t('board.coEssay'));
  if (side === 'others' && ['bull', 'bear', 'neutral'].includes(entry.lean)) tags.push(t(`board.lean.${entry.lean}`));
  if (['model', 'agent', 'infra', 'bizmodel', 'policy', 'safety', 'other'].includes(entry.topic)) tags.push(t(`board.coTopic.${entry.topic}`));
  else if (entry.topic) tags.push(String(entry.topic));
  const who = `${entry.who || '—'}${entry.role ? `（${entry.role}）` : ''}`;
  const title = entry.title ? `《${entry.title}》` : '';
  const source = entry.item ? `${entry.date} ${entry.item}` : entry.url ? `原文 ${entry.url}` : '';
  const date = entry.date_precision === 'month' && typeof entry.date === 'string' ? entry.date.slice(0, 7) : entry.date;
  return `- ${date || '—'} · ${who}${tags.length > 0 ? `〔${tags.join(' · ')}〕` : ''}：${title}${entry.claim || ''}${source ? `（${source}）` : ''}`;
}

/** 公司总结状态的中文：说法变了，不是立场变了。 */
function companyStateLabel(state) {
  return { fresh: '最新', stale: '已过期（有新说法）', missing: '还没有总结' }[state] || state;
}

/** 按日期倒序。 */
function newestFirst(entries) {
  return list(entries).map((entry, index) => ({ entry, index }))
    .sort((a, b) => (String(b.entry.date ?? '') > String(a.entry.date ?? '') ? 1 : String(b.entry.date ?? '') < String(a.entry.date ?? '') ? -1 : a.index - b.index))
    .map(({ entry }) => entry);
}

/** 公司的显示名：四家固定的公司用看板词条。 */
function companyName(company, t) {
  return ['anthropic', 'openai', 'google-deepmind', 'nvidia'].includes(company.id) ? t(`board.coName.${company.id}`) : String(company.name || company.id);
}

/** 'companies'（不给 id）→ Markdown：四家公司的概况。 */
export function formatCompanies(value, { helpers }) {
  const { t } = helpers;
  if (!value.available) {
    return '# 公司追踪\n\n还没有 companies.json：数据目录上一级（briefing/）里没有公司追踪文件，或文件读不了。' +
      (value.warnings.length > 0 ? `\n\n${value.warnings.join('；')}` : '');
  }
  const lines = [`# 公司追踪（${value.total} 家公司；更新于 ${value.updated || '—'}）`, ''];
  lines.push('| id | 公司 | 自己说 | 别人说 | 对不上 | 最近一条 | 总结 |', '|---|---|---|---|---|---|---|');
  for (const company of value.companies) {
    const latest = newestFirst([...list(company.own), ...list(company.others)])[0];
    const { state } = helpers.companySummary(company);
    lines.push(`| ${cell(company.id)} | ${cell(companyName(company, t))} | ${list(company.own).length} | ${list(company.others).length} | ${list(company.tensions).length} | ${cell(latest ? `${latest.date} ${latest.who || ''}` : '')} | ${companyStateLabel(state)} |`);
  }
  lines.push('');
  for (const company of value.companies) {
    const { summary } = helpers.companySummary(company);
    if (summary && summary.stance) lines.push(`- **${companyName(company, t)}**：${summary.stance}`);
  }
  lines.push('', '看一家公司的全部说法、对不上的地方和 AI 总结：get_companies（id）。');
  return lines.join('\n');
}

/** 'companies'（给 id）→ Markdown：一家公司。 */
export function formatCompany(company, { helpers, updated, limit }) {
  const { t } = helpers;
  const own = newestFirst(company.own);
  const others = newestFirst(company.others);
  const tensions = list(company.tensions);
  const lines = [`# 公司追踪：${companyName(company, t)}`, ''];
  lines.push(`- 自己说 ${own.length} 条，别人说 ${others.length} 条，对不上 ${tensions.length} 处；公司表更新于 ${updated || '—'}`);
  if (list(company.aliases).length > 0) lines.push(`- 识别用的名字：${company.aliases.join('、')}`);
  lines.push('');

  const { state, summary } = helpers.companySummary(company);
  lines.push(`## AI 总结（${companyStateLabel(state)}${summary && summary.updated ? `，写于 ${summary.updated}` : ''}）`, '');
  if (summary) {
    if (summary.stance) lines.push(`- **${t('board.coStance')}**：${summary.stance}`);
    if (summary.shifts) lines.push(`- **${t('board.coShifts')}**：${summary.shifts}`);
    if (summary.watch.length > 0) {
      lines.push(`- **${t('board.coWatch')}**：`);
      for (const one of summary.watch) lines.push(`  - ${one}`);
    }
  } else {
    lines.push('还没有总结，下次日更时写好。');
  }
  if (state === 'stale') lines.push('', '有新的说法，总结将在下次日更时重写，上面仍是上一版。');
  lines.push('');

  for (const [side, entries, title] of [['own', own, t('board.coOwn')], ['others', others, t('board.coOthers')]]) {
    lines.push(`## ${title}（${entries.length} 条）`, '');
    if (entries.length === 0) lines.push(side === 'own' ? t('board.coOwnEmpty') : t('board.coOthersEmpty'));
    for (const entry of entries.slice(0, limit)) lines.push(companyLine(entry, { t, side }));
    if (entries.length > limit) lines.push('', `（另有 ${entries.length - limit} 条未列出，可加大 limit。）`);
    lines.push('');
  }

  lines.push(`## ${t('board.coTensions')}`, '');
  if (tensions.length === 0) lines.push(t('board.coTensionsNone'));
  for (const one of tensions) {
    const kind = one.kind === 'shift' ? 'shift' : 'vs_others';
    const refs = list(one.refs).map((ref) => [ref && ref.date, ref && (ref.item || ref.url)].filter(Boolean).join(' ')).filter(Boolean);
    lines.push(`- 【${t(`board.coTension.${kind}`)}】${one.text || ''}${refs.length > 0 ? `（出处：${refs.join('、')}）` : ''}`);
  }
  lines.push('', '看某一条的全文：get_brief（date, item_id）。');
  return lines.join('\n').trimEnd();
}
