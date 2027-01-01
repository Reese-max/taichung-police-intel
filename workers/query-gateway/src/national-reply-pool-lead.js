import { councilSynonyms } from "./national-synonyms.js";
import { councilTopicTerms } from "./national-topic-terms.js";
import { councilQaIntentPrefix, COUNCIL_QA_FIGURES_PREFIX, TERM_ANSWER_PREFIX } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { firstMatch, quoteAround, quoteFromStart, clipExcerpt } from "./national-council-case-list.js";

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;
const TIMELINE_PREFIX = "警察局答復時間軸";
const QA_LIST_PREFIX = "質詢問答（依日期由新到舊）：";
const GENERIC_TERMS = new Set(["警政", "警察", "治安", "警察局", "警局", "警方", "警察局長"]);
// 個月 must precede 個 so "3個月" is kept whole instead of stopping at 個.
const NUMBER = "[0-9０-９]+(?:[.,，][0-9０-９]+)*";
const FIGURE_SOURCE = `${NUMBER}(?:年底|年度|個月|年|月底|月|日|天|週|名|人|位|個|件|處|支|座|輛|部|間|組|次|萬|億|元|%|％)`;
const SCHEDULE_SOURCE = `(?:${NUMBER}|[一二三四五六七八九十百千兩]+)(?:年底|年度|個月|年|月底|月|日)|明年|後年|年底|月底|上半年|下半年|預計|期程|完工`;

const MODES = new Map([
  [COUNCIL_QA_FIGURES_PREFIX, "figures"],
  [TERM_ANSWER_PREFIX, "terms"],
  [TIMELINE_PREFIX, "timeline"],
  [QA_LIST_PREFIX, "how"],
]);

// How-police-answered intents (timeline, term comparison, figures, plain listing)
// answer from up to 1,020 pooled records, like the follow-up intents in
// national-council-pool.js; every other intent keeps the page-level leads.
export function usesReplyPool(question) {
  return asksHowPoliceAnswered(question) && MODES.has(councilQaIntentPrefix(question));
}

const proposerNames = record => typeof record?.proposer === "string"
  ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => name !== "")
  : [];

// The named councilor, if the question contains a proposer name seen in these
// council_qa records; same matching everywhere a reply pool is filtered.
const councilorIn = (records, compact) => {
  const names = new Set();
  for (const record of records) {
    if (record === null || typeof record !== "object" || record.kind !== "council_qa") continue;
    for (const name of proposerNames(record)) names.add(name);
  }
  return [...names].find(name => compact.includes(name)) ?? null;
};

const dayOf = record => record.event_date.slice(0, 10);
const byDay = (a, b) => dayOf(a).localeCompare(dayOf(b));

const recordDay = record => {
  const day = typeof record?.event_date === "string" ? record.event_date.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const parsed = Date.parse(day + "T00:00:00Z");
  return Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== day ? "" : day;
};

const termOf = record => {
  const match = typeof record.case_number === "string" ? record.case_number.match(/第\s*(\d+)\s*屆/) : null;
  return match === null ? null : Number.parseInt(match[1]);
};

function finish(text, full, record_ids) {
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

// A pooled reply counts as on-topic when its title's subject (after the first
// 「：」, or the whole title without one) covers every topic extracted from the
// keywords — or every keyword itself — either verbatim or via a synonym.
export function isReplyOnTopic(record, terms) {
  if (!Array.isArray(terms) || terms.length === 0) return true;
  if (typeof record?.title !== "string") return false;
  const title = record.title;
  const colon = title.indexOf("：");
  const text = colon === -1 ? title : title.slice(colon + 1);
  const found = councilTopicTerms(terms.join(" "));
  const topics = found.length === 0 ? terms : found;
  const covers = words => words.every(word => [word, ...councilSynonyms(word)].some(candidate => text.includes(candidate)));
  return covers(topics) || covers(terms);
}

// Splits an eligible pool into on-topic / off-topic groups by isReplyOnTopic,
// deduplicates each group by outcome text (newest wins), drops off-topic
// records whose reply already appears in the on-topic group, then picks:
// on-topic first, off-topic only when nothing on-topic can answer. In figures
// mode: on-topic figures > off-topic figures > on-topic > off-topic.
const splitReplyPool = (records, terms, wantedRe, mode) => {
  const deduped = list => {
    const byOutcome = new Map();
    for (const record of list) {
      const outcome = record.outcome.replace(/\s+/g, "");
      const prev = byOutcome.get(outcome);
      if (prev === undefined || dayOf(record) > dayOf(prev)) byOutcome.set(outcome, record);
    }
    return [...byOutcome.values()];
  };
  if (terms.length === 0) {
    let pool = deduped(records);
    let noFigures = false;
    if (mode === "figures") {
      const matched = pool.filter(record => figureStringsOf(wantedRe, record.outcome.replace(/\s+/g, "")).length > 0);
      if (matched.length > 0) pool = matched;
      else noFigures = true;
    }
    return { pool, noFigures, offPicked: false, offHasFigures: false, offTopicCount: 0 };
  }
  const onTopic = deduped(records.filter(record => isReplyOnTopic(record, terms)));
  const onOutcomes = new Set(onTopic.map(record => record.outcome.replace(/\s+/g, "")));
  const offTopic = deduped(records.filter(record => !isReplyOnTopic(record, terms)))
    .filter(record => !onOutcomes.has(record.outcome.replace(/\s+/g, "")));
  const offTopicCount = offTopic.length;
  if (mode !== "figures") {
    return onTopic.length > 0
      ? { pool: onTopic, noFigures: false, offPicked: false, offHasFigures: false, offTopicCount }
      : { pool: offTopic, noFigures: false, offPicked: true, offHasFigures: false, offTopicCount };
  }
  const hasFigure = record => figureStringsOf(wantedRe, record.outcome.replace(/\s+/g, "")).length > 0;
  const onMatched = onTopic.filter(hasFigure);
  if (onMatched.length > 0) return { pool: onMatched, noFigures: false, offPicked: false, offHasFigures: false, offTopicCount };
  const offMatched = offTopic.filter(hasFigure);
  if (offMatched.length > 0) return { pool: offMatched, noFigures: false, offPicked: true, offHasFigures: true, offTopicCount };
  return onTopic.length > 0
    ? { pool: onTopic, noFigures: true, offPicked: false, offHasFigures: false, offTopicCount }
    : { pool: offTopic, noFigures: true, offPicked: true, offHasFigures: false, offTopicCount };
};

const wantedReFor = compact => {
  const parts = [];
  if (/數字/.test(compact)) parts.push(FIGURE_SOURCE);
  if (/時程|進度/.test(compact)) parts.push(SCHEDULE_SOURCE);
  return parts.length === 0 ? null : new RegExp(parts.map(source => `(?:${source})`).join("|"), "g");
};

const figureStringsOf = (wantedRe, outcome) => {
  if (wantedRe === null) return [];
  wantedRe.lastIndex = 0;
  const found = [], seen = new Set();
  for (const match of outcome.matchAll(wantedRe)) {
    if (seen.has(match[0])) continue;
    seen.add(match[0]);
    found.push(match[0]);
    if (found.length >= 3) break;
  }
  return found;
};

// One quoted item "YYYY-MM-DD 某某議員問「…」，某某答「…」"; figures mode quotes
// around a requested figure and appends the found strings.
const qaItemText = ({ record, term }, excerptLimit, quoteLimit, { mode, noFigures, wantedRe, terms }) => {
  const name = typeof record.proposer === "string" ? record.proposer.trim().replace(/議員$/, "") : "";
  const title = (typeof record.title === "string" ? record.title : "").trim();
  const colon = title.indexOf("：");
  const excerpt = (colon === -1 ? title : title.slice(colon + 1)).trim();
  const who = typeof record.authority === "string" && record.authority.trim() !== "" ? record.authority.trim() : "警察局";
  const outcome = record.outcome.replace(/\s+/g, "");
  let quote, tail = "";
  if (mode === "figures" && !noFigures) {
    wantedRe.lastIndex = 0;
    const match = wantedRe.exec(outcome);
    quote = match === null
      ? quoteFromStart(outcome, quoteLimit)
      : quoteAround(outcome, Array.from(outcome.slice(0, match.index)).length, Array.from(match[0]).length, quoteLimit);
    const strings = figureStringsOf(wantedRe, outcome);
    if (strings.length > 0) tail = `，提到「${strings.join("」「")}」`;
  } else {
    const hit = firstMatch(outcome, terms.flatMap(term => [term, ...councilSynonyms(term)]));
    quote = hit === null ? quoteFromStart(outcome, quoteLimit) : quoteAround(outcome, hit.index, hit.length, quoteLimit);
  }
  return `${term === undefined ? "" : `第${term}屆 `}${dayOf(record)} ${name !== "" ? `${name}議員問` : "被問到"}「${clipExcerpt(excerpt, excerptLimit)}」，${who}答「${quote}」${tail}`;
};

const buildReplyPoolLead = (records, question, keyword) => {
  const none = { lead: null, offTopicCount: 0 };
  if (!usesReplyPool(question) || !Array.isArray(records)) return none;
  const mode = MODES.get(councilQaIntentPrefix(question));
  const compact = question.replace(/\s+/g, "");
  let pool = records.filter(record => record !== null && typeof record === "object"
    && record.kind === "council_qa" && Number.isSafeInteger(record.id)
    && typeof record.outcome === "string" && record.outcome.trim() !== ""
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));

  const councilor = councilorIn(records, compact);
  if (councilor !== null) {
    pool = pool.filter(record => proposerNames(record).includes(councilor));
    if (pool.length === 0) return none;
  }

  const terms = (typeof keyword === "string" ? keyword : "").split(/\s+/)
    .filter(term => term !== "" && term.replace(/議員$/, "") !== councilor && !GENERIC_TERMS.has(term));
  if (terms.length === 0 && councilor === null) return none;

  const wantedRe = wantedReFor(compact);
  const picked = splitReplyPool(pool, terms, wantedRe, mode);
  pool = picked.pool;
  const { noFigures, offPicked, offHasFigures, offTopicCount } = picked;
  if (pool.length === 0) return none;

  const n = pool.length;
  const asc = [...pool].sort(byDay);
  const desc = [...pool].sort((a, b) => byDay(b, a));
  const timelinePick = () => {
    if (n <= 5) return asc.map(record => ({ record }));
    const picks = [];
    for (let i = 0; i < 5; i++) picks.push({ record: asc[Math.round(i * (n - 1) / 4)] });
    return picks;
  };
  let shown;
  let singleTerm = null;
  if (mode === "how" || mode === "figures") {
    shown = desc.slice(0, noFigures ? 3 : 5).map(record => ({ record }));
  } else if (mode === "terms") {
    const groups = new Map();
    for (const record of pool) {
      const term = termOf(record);
      if (term === null) continue;
      if (!groups.has(term)) groups.set(term, []);
      groups.get(term).push(record);
    }
    if (groups.size === 1) singleTerm = [...groups.keys()][0];
    if (groups.size >= 2) {
      shown = [];
      const topTerms = [...groups.keys()].sort((a, b) => b - a).slice(0, 3).sort((a, b) => a - b);
      for (const term of topTerms) {
        const group = [...groups.get(term)].sort(byDay);
        shown.push({ record: group[0], term });
        if (group.length > 1) shown.push({ record: group[group.length - 1], term });
      }
    } else {
      shown = timelinePick();
    }
  } else {
    shown = timelinePick();
  }

  const label = terms.length > 0 ? `對「${terms.join("、")}」` : "";
  let opening;
  if (offPicked) {
    const topic = terms.join("、");
    const order = mode === "how" || mode === "figures" ? "由新到舊" : "由舊到新";
    opening = mode !== "figures"
      ? `本次查詢查不到質詢摘錄提到「${topic}」的警察局答復。以下 ${n} 筆的質詢摘錄沒有提到「${topic}」，主題可能不同，${order}列出 ${shown.length} 筆：`
      : offHasFigures
        ? `本次查詢查不到質詢摘錄提到「${topic}」、答復又有數字或時程的紀錄。以下 ${n} 筆答復有數字或時程，但質詢摘錄沒有提到「${topic}」，主題可能不同，${order}列出 ${shown.length} 筆：`
        : `本次查詢查不到質詢摘錄提到「${topic}」的警察局答復。以下 ${n} 筆的質詢摘錄沒有提到「${topic}」，主題可能不同，也都沒有提到數字或時程，${order}列出 ${shown.length} 筆：`;
  } else {
    opening = mode === "figures"
      ? (noFigures
        ? `警察局${label}的答復摘錄，本次查詢找到 ${n} 筆，都沒有提到數字或時程，最近的 ${shown.length} 筆是：`
        : `警察局${label}的答復中提到數字或時程的，本次查詢找到 ${n} 筆，由新到舊列出 ${shown.length} 筆：`)
      : `警察局${label}的答復，本次查詢找到 ${n} 筆，${mode === "how" ? "由新到舊" : "由舊到新"}列出 ${shown.length} 筆：`;
  }

  const item = (entry, excerptLimit, quoteLimit) => qaItemText(entry, excerptLimit, quoteLimit, { mode, noFigures, wantedRe, terms });

  let closing;
  if (offPicked) {
    closing = mode === "how" || mode === "figures" ? "。" : "。主題不同的答復不能用來比對前後說法。";
  } else if (mode === "how" || mode === "figures") {
    closing = "。";
  } else {
    const note = new Set(pool.map(dayOf)).size === 1
      ? "只查到這一天的答復，無法比對前後說法。"
      : (mode === "terms" && singleTerm !== null ? `查到的答復都在第${singleTerm}屆，查不到其他屆的答復可比較。` : "");
    closing = `。${note}說法是否改變，本站不判斷，請比對各筆官方原文。`;
  }
  const skipped = offPicked || offTopicCount === 0 ? ""
    : `另有 ${offTopicCount} 筆答復的質詢摘錄沒有提到「${terms.join("、")}」，主題可能不同，未列入。`;

  const build = (excerptLimit, quoteLimit) => opening + shown.map(entry => item(entry, excerptLimit, quoteLimit)).join("；") + closing + skipped;
  const seen = new Set();
  const record_ids = shown.map(entry => entry.record.id).filter(id => !seen.has(id) && seen.add(id));
  return { lead: finish(build(24, 40), build(40, 90), record_ids), offTopicCount };
};

export function replyPoolLeadSentence(records, question, keyword) {
  return buildReplyPoolLead(records, question, keyword).lead;
}

const DROP_CONTAINS = Object.freeze([
  "最近一次答復在 ",
  "最早一次答復在 ",
  "最近一次提到數字或時程的答復在 ",
  "在本頁的答復摘錄都沒有提到數字或時程",
  "這一天的答復，無法比對前後說法是否一致",
  "未收錄警察局對這些議案的說明或答復內容",
]);
const DROP_PREFIXES = Object.freeze([
  "較早的答復還有：",
  "其他提到數字或時程的答復：",
  TIMELINE_PREFIX,
  COUNCIL_QA_FIGURES_PREFIX,
  TERM_ANSWER_PREFIX,
]);

export function applyReplyPool(sentences, pageRecords, pool, question, keyword, { more } = {}) {
  const unchanged = { sentences, extras: [] };
  if (!usesReplyPool(question) || !Array.isArray(sentences) || !Array.isArray(pool)) return unchanged;
  const { lead, offTopicCount } = buildReplyPoolLead(pool, question, keyword);
  if (lead === null) return unchanged;
  const pageIds = new Set((Array.isArray(pageRecords) ? pageRecords : []).map(record => record?.id));
  const cited = Array.isArray(lead.record_ids) ? lead.record_ids : [];
  if (offTopicCount === 0 && cited.length === 1 && pageIds.has(cited[0])) return unchanged;
  const kept = sentences.filter(sentence => {
    const text = typeof sentence?.text === "string" ? sentence.text : "";
    return !DROP_CONTAINS.some(part => text.includes(part)) && !DROP_PREFIXES.some(prefix => text.startsWith(prefix));
  });
  const days = pool.map(recordDay).filter(day => day !== "").sort();
  const range = days.length === 0 ? "" : `（${days[0]} 至 ${days[days.length - 1]}）`;
  const scope = { text: `以上依本次查詢 ${pool.length} 筆紀錄整理${range}${more === true ? "，更早的紀錄未計入。" : "。"}`, record_ids: [] };
  const wanted = new Set(cited.filter(id => !pageIds.has(id)));
  const extras = [];
  const seen = new Set();
  for (const record of pool) {
    if (record === null || typeof record !== "object" || !wanted.has(record.id) || seen.has(record.id)) continue;
    seen.add(record.id);
    extras.push(record);
  }
  return { sentences: [lead, scope, ...kept], extras };
}

// A reply question naming several council terms lists each term's own replies.
// The term comes only from the searched date range, never from case_number.
export function replyTermSentences(groups, question, keyword) {
  if (!Array.isArray(groups)) return [];
  const compact = typeof question === "string" ? question.replace(/\s+/g, "") : "";
  const mode = MODES.get(councilQaIntentPrefix(question));
  const councilor = councilorIn(
    groups.flatMap(group => Array.isArray(group?.records) ? group.records : []), compact);
  const terms = (typeof keyword === "string" ? keyword : "").split(/\s+/)
    .filter(term => term !== "" && term.replace(/議員$/, "") !== councilor && !GENERIC_TERMS.has(term));
  const label = terms.length > 0 ? `對「${terms.join("、")}」` : "";
  const wantedRe = wantedReFor(compact);
  const withReplies = [];
  const offTopicTerms = [];
  const topicLabel = terms.join("、");
  const sentences = groups.map(group => {
    const { term, from, to, more } = group ?? {};
    const seen = new Set();
    let pool = [];
    for (const record of Array.isArray(group?.records) ? group.records : []) {
      if (record === null || typeof record !== "object" || record.kind !== "council_qa"
        || !Number.isSafeInteger(record.id)
        || typeof record.outcome !== "string" || record.outcome.trim() === ""
        || typeof record.event_date !== "string" || !DATE_PREFIX.test(record.event_date)
        || seen.has(record.id)) continue;
      const day = record.event_date.slice(0, 10);
      if (day < from || day > to) continue;
      seen.add(record.id);
      pool.push(record);
    }
    if (councilor !== null) pool = pool.filter(record => proposerNames(record).includes(councilor));
    const picked = splitReplyPool(pool, terms, wantedRe, mode);
    pool = picked.pool;
    const { noFigures, offPicked, offHasFigures, offTopicCount } = picked;
    if (pool.length === 0) {
      return { text: `第${term}屆（${from} 至 ${to}）本站查不到警察局${label}的答復，不能據此認定這一屆警察局沒有答復。`, record_ids: [] };
    }
    (offPicked ? offTopicTerms : withReplies).push(term);
    const shown = [...pool].sort((a, b) => byDay(b, a)).slice(0, 3);
    const n = pool.length;
    const items = (excerptLimit, quoteLimit) =>
      shown.map(record => qaItemText({ record }, excerptLimit, quoteLimit, { mode, noFigures, wantedRe, terms })).join("；");
    let build;
    if (offPicked) {
      const firstClause = mode === "figures" && offHasFigures
        ? `本站查不到質詢摘錄提到「${topicLabel}」、答復又有數字或時程的紀錄`
        : `本站查不到質詢摘錄提到「${topicLabel}」的警察局答復`;
      build = (excerptLimit, quoteLimit) =>
        `第${term}屆（${from} 至 ${to}）${firstClause}；以下 ${n} 筆${more === true ? "以上" : ""}的質詢摘錄沒有提到「${topicLabel}」，主題可能不同，由新到舊列出 ${shown.length} 筆：`
        + items(excerptLimit, quoteLimit) + "。";
    } else {
      const skipped = offTopicCount === 0 ? ""
        : `另有 ${offTopicCount} 筆答復的質詢摘錄沒有提到「${topicLabel}」，主題可能不同，未列入。`;
      build = (excerptLimit, quoteLimit) =>
        `第${term}屆（${from} 至 ${to}）警察局${label}的答復查到 ${n} 筆${more === true ? "以上" : ""}，由新到舊列出 ${shown.length} 筆：`
        + items(excerptLimit, quoteLimit) + "。" + skipped;
    }
    const seenIds = new Set();
    const record_ids = shown.map(record => record.id).filter(id => !seenIds.has(id) && seenIds.add(id));
    return finish(build(24, 40), build(40, 90), record_ids);
  });
  if (withReplies.length >= 2) {
    sentences.push({ text: "說法是否改變，本站不判斷，請比對各筆官方原文。", record_ids: [] });
  } else if (withReplies.length === 1 && offTopicTerms.length === 0) {
    sentences.push({ text: `只有第${withReplies[0]}屆查得到答復，無法比對前後說法。`, record_ids: [] });
  } else if (withReplies.length === 1) {
    sentences.push({ text: `只有第${withReplies[0]}屆查得到質詢摘錄提到「${topicLabel}」的答復，無法比對前後說法。`, record_ids: [] });
  } else if (offTopicTerms.length > 0) {
    sentences.push({ text: `各屆都查不到質詢摘錄提到「${topicLabel}」的答復，無法比對前後說法。`, record_ids: [] });
  }
  return sentences;
}
