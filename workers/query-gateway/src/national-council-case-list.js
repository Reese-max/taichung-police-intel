import {
  asksLatestFollowup,
  councilQaIntentPrefix,
  meetingTypeFromQuestion,
  IMPROVEMENT_PLEDGE_PHRASES,
  IMPROVEMENT_PLEDGE_PREFIX,
  OPEN_IMPROVEMENT_PHRASES,
  REASK_PREFIX,
  UNCLEAR_REPLY_PHRASES,
  UNCLEAR_REPLY_PREFIX,
} from "./national-forecast.js";
import { FOLLOWUP_PHRASES } from "./national-answer.js";
import { classifyCommitment, classifyTracked, excludedCommitmentNote, pendingReplyMatch } from "./national-commitment-kind.js";
import { councilTopicLabels, councilTopicTerms } from "./national-topic-terms.js";
import { councilSynonyms } from "./national-synonyms.js";

const FOLLOWUP_COMMITMENT_PREFIX = "答復中含會後追蹤承諾";
const CASE_LIST_PREFIXES = Object.freeze([REASK_PREFIX, UNCLEAR_REPLY_PREFIX, IMPROVEMENT_PLEDGE_PREFIX, FOLLOWUP_COMMITMENT_PREFIX]);

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;
// Mirrors national-unclear-reply-lead.js
const ANSWER_FIGURE_RE = /[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/;
const DEFERRED_PHRASES = Object.freeze(["會後提供", "會後補充", "書面資料", "書面答復", "書面回復", "專案報告", "再了解", "再確認", "無法回答", "沒有資料", "手上沒有"]);
const TRAFFIC_TERMS = ["違停", "違規停車", "酒駕", "酒測", "測速", "拖吊", "闖紅燈", "行人", "科技執法", "車禍", "飆車"];

export function splitCasesByTopic(records, question) {
  const topics = typeof question === "string" ? councilTopicTerms(question.replace(/\s+/g, "")) : [];
  const kept = [], excluded = [];
  const words = topics.flatMap(topic => [topic, ...councilSynonyms(topic), ...(topic === "交通" ? TRAFFIC_TERMS : [])]);
  const phrases = [...FOLLOWUP_PHRASES, ...IMPROVEMENT_PLEDGE_PHRASES, ...UNCLEAR_REPLY_PHRASES, ...DEFERRED_PHRASES];
  for (const record of records) {
    const marker = "議員問警察局：";
    const index = typeof record?.title === "string" ? record.title.indexOf(marker) : -1;
    const matches = text => words.some(word => text.includes(word));
    const outcome = typeof record?.outcome === "string" ? record.outcome.replace(/\s+/g, "") : "";
    const relevant = topics.length === 0 || record?.kind !== "council_qa" || index === -1
      || matches(record.title.slice(index + marker.length))
      || outcome.split(/[。！？；!?;]/).some(sentence => matches(sentence)
        && (phrases.some(phrase => sentence.includes(phrase)) || pendingReplyMatch(sentence) !== null));
    (relevant ? kept : excluded).push(record);
  }
  return { topics, kept, excluded };
}

export function topicScopedCase(records, question, prefix, build) {
  if (!Array.isArray(records) || councilQaIntentPrefix(question) !== prefix || asksLatestFollowup(question)) return build(records);
  const { topics, kept, excluded } = splitCasesByTopic(records, question);
  if (!excluded.length) return build(records);
  const topic = topics.join("、");
  const note = `另有 ${excluded.length} 筆答復的質詢摘錄與承諾用語所在句子都沒有提到「${topic}」，主題可能不同，未列入。`;
  const result = build(kept);
  if (result !== null) return { ...result, text: result.text + note, ...(result.source_text !== undefined ? { source_text: result.source_text + note } : {}) };
  const opening = prefix === UNCLEAR_REPLY_PREFIX ? `本次查詢查不到警察局對「${topic}」沒有明確答復的質詢。`
    : prefix === REASK_PREFIX ? `本次查詢查不到警察局對「${topic}」承諾後，同一議員又再追問的紀錄。`
      : `本次查詢查不到警察局針對「${topic}」的承諾。`;
  return { text: opening + note, record_ids: [] };
}

export function dropCaseSentences(sentences, records, question, prefix) {
  if (!Array.isArray(sentences) || !Array.isArray(records) || councilQaIntentPrefix(question) !== prefix
    || asksLatestFollowup(question) || !splitCasesByTopic(records, question).excluded.length) return sentences;
  return sentences.filter(sentence => !CASE_LIST_PREFIXES.some(item => typeof sentence?.text === "string" && sentence.text.startsWith(item)));
}
const DEFERRED_RE = /再查(?![獲緝扣處])/;
const PRECINCT_RE = /[一-鿿]{2}分局/g;
const PRECINCT_SKIP = new Set(["警察", "我們", "他們", "各個", "這個"]);
const QUOTE_PUNCT = "。！？；";
const innerBrackets = value => value.replace(/「/g, "『").replace(/」/g, "』");

const eligibleOf = records => records
  .filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.title === "string"
    && typeof record.proposer === "string" && record.proposer.trim() !== ""
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date))
  .map(record => {
    const title = record.title.trim();
    const colon = title.indexOf("：");
    return {
      record,
      name: record.proposer.trim().replace(/議員$/, ""),
      day: record.event_date.slice(0, 10),
      excerpt: (colon === -1 ? title : title.slice(colon + 1)).trim(),
      outcome: typeof record.outcome === "string" && record.outcome.trim() !== ""
        ? record.outcome.replace(/\s+/g, "") : null,
      who: typeof record.authority === "string" && record.authority.trim() !== ""
        ? record.authority.trim() : "警察局",
    };
  });

// Position of the first-occurring phrase (and a deferred regex) in code points,
// so the quote window can center on it even in long answers.
export const firstMatch = (compact, phrases, extraRe) => {
  let best = null;
  const consider = (utf16Index, length) => {
    if (best === null || utf16Index < best.utf16) {
      best = { utf16: utf16Index, index: Array.from(compact.slice(0, utf16Index)).length, length };
    }
  };
  for (const phrase of phrases) {
    const index = compact.indexOf(phrase);
    if (index !== -1) consider(index, Array.from(phrase).length);
  }
  if (extraRe !== undefined) {
    const match = extraRe.exec(compact);
    if (match !== null) consider(match.index, Array.from(match[0]).length);
  }
  return best;
};

export function quoteAround(compact, matchIndex, matchLength, limit) {
  const chars = Array.from(compact);
  let start = 0;
  for (let i = matchIndex - 1; i >= 0; i--) {
    if (QUOTE_PUNCT.includes(chars[i])) { start = i + 1; break; }
  }
  if (matchIndex + matchLength - start > limit) start = Math.max(0, matchIndex - Math.floor(limit / 2));
  const piece = innerBrackets(chars.slice(start, start + limit).join(""));
  return (start === 0 ? "" : "…") + piece + (start + limit < chars.length ? "…" : "");
}

export function quoteFromStart(compact, limit) {
  const chars = Array.from(compact);
  return innerBrackets(chars.slice(0, limit).join("")) + (chars.length > limit ? "…" : "");
}

export function clipExcerpt(excerpt, limit) {
  const chars = Array.from(excerpt);
  return innerBrackets(chars.slice(0, limit).join("")) + (chars.length > limit ? "…" : "");
}

// First case of each councilor, then the leftovers in the same order.
function pickShown(sorted, cap) {
  const seen = new Set(), first = [], rest = [];
  for (const entry of sorted) (seen.has(entry.name) ? rest : (seen.add(entry.name), first)).push(entry);
  return [...first, ...rest].slice(0, cap);
}

const byDayDesc = (a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : 0;

function topicsOf(excerpt) {
  const topics = councilTopicLabels(excerpt);
  if (excerpt.includes("志工")) topics.push("志工");
  for (const match of excerpt.matchAll(PRECINCT_RE)) {
    if (!PRECINCT_SKIP.has(match[0].slice(0, 2)) && !topics.includes(match[0])) topics.push(match[0]);
  }
  return topics;
}

function finish(text, full, record_ids) {
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

function listSentence(eligible, question, prefix) {
  const isCommitment = prefix === IMPROVEMENT_PLEDGE_PREFIX || prefix === FOLLOWUP_COMMITMENT_PREFIX;
  const mixed = prefix === FOLLOWUP_COMMITMENT_PREFIX && /改善|加強|改進/.test(question.replace(/\s+/g, ""));
  const phrases = prefix === IMPROVEMENT_PLEDGE_PREFIX ? IMPROVEMENT_PLEDGE_PHRASES
    : mixed ? [...new Set([...FOLLOWUP_PHRASES, ...OPEN_IMPROVEMENT_PHRASES])] : FOLLOWUP_PHRASES;
  const cases = [];
  for (const entry of eligible) {
    if (entry.outcome === null) continue;
    if (prefix === UNCLEAR_REPLY_PREFIX) {
      const deferred = firstMatch(entry.outcome, DEFERRED_PHRASES, DEFERRED_RE);
      if (deferred !== null) { cases.push({ ...entry, group: 0, match: deferred }); continue; }
      const study = ANSWER_FIGURE_RE.test(entry.outcome) ? null : firstMatch(entry.outcome, UNCLEAR_REPLY_PHRASES);
      if (study !== null) cases.push({ ...entry, group: 1, match: study });
      continue;
    }
    if (!isCommitment) {
      const match = firstMatch(entry.outcome, phrases);
      if (match !== null) cases.push({ ...entry, group: 0, match });
      continue;
    }
    const classified = prefix === FOLLOWUP_COMMITMENT_PREFIX
      ? classifyTracked(entry.outcome, phrases)
      : classifyCommitment(entry.outcome, phrases);
    if (classified !== null) {
      cases.push({ ...entry, group: 0, match: firstMatch(entry.outcome, classified.phrases), kind: classified.kind });
    }
  }
  const type = meetingTypeFromQuestion(question);
  if (type !== null) {
    const typed = cases.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(type));
    if (typed.length > 0) cases.splice(0, cases.length, ...typed);
  }
  let routine = [];
  if (mixed) {
    const routinePhrases = IMPROVEMENT_PLEDGE_PHRASES.filter(phrase => !OPEN_IMPROVEMENT_PHRASES.includes(phrase));
    routine = eligible.filter(entry => entry.outcome !== null
      && classifyTracked(entry.outcome, phrases) === null
      && routinePhrases.some(phrase => entry.outcome.includes(phrase)));
    if (type !== null) {
      const typed = routine.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(type));
      if (typed.length > 0) routine = typed;
    }
  }
  const routineNote = routine.length > 0
    ? `另有 ${routine.length} 筆只是持續加強等一般措施，沒有承諾後續提供或改善事項，未列入。`
    : "";
  if (cases.length === 0) {
    if (routine.length === 0) return null;
    return {
      text: "本次查詢的警察局答復中，查不到尚待追蹤的承諾。" + routineNote,
      record_ids: routine.slice(0, 5).map(entry => entry.record.id),
    };
  }
  cases.sort((a, b) => a.group - b.group || byDayDesc(a, b));
  const listed = isCommitment ? cases.filter(entry => entry.kind === "future") : cases;
  const note = isCommitment
    ? excludedCommitmentNote(
      cases.filter(entry => entry.kind === "done").length,
      cases.filter(entry => entry.kind === "unclear").length)
    : "";
  if (isCommitment && listed.length === 0) {
    return {
      text: "本次查詢的警察局答復中，查不到尚待追蹤的承諾。" + note + routineNote,
      record_ids: cases.slice(0, 5).map(entry => entry.record.id),
    };
  }
  const shown = pickShown(listed, 5);
  const opening = prefix === UNCLEAR_REPLY_PREFIX
    ? `警察局當場沒有明確答復的質詢，本次查詢找到 ${cases.length} 筆，列出 ${shown.length} 筆：`
    : prefix === IMPROVEMENT_PLEDGE_PREFIX
      ? `警察局答復中承諾改善或加強的事項，本次查詢找到 ${listed.length} 筆，列出 ${shown.length} 筆：`
      : `警察局答復中承諾會後提供或後續辦理的事項，本次查詢找到 ${listed.length} 筆，列出 ${shown.length} 筆：`;
  const closing = prefix === UNCLEAR_REPLY_PREFIX
    ? "。只依答復摘錄的用語判斷，會後是否已補答，本站公開資料查不到。"
    : "。以上均未找到公開結案證據，不代表尚未辦理。" + note + routineNote;
  const build = (excerptLimit, quoteLimit) => opening + shown.map(entry =>
    `${entry.day} ${entry.name}議員問「${clipExcerpt(entry.excerpt, excerptLimit)}」，` +
    `${entry.who}答「${quoteAround(entry.outcome, entry.match.index, entry.match.length, quoteLimit)}」`
  ).join("；") + closing;
  const seen = new Set();
  const record_ids = shown.map(entry => entry.record.id).filter(id => !seen.has(id) && seen.add(id));
  return finish(build(24, 40), build(40, 90), record_ids);
}

function reaskSentence(eligible) {
  const promisePhrases = [...FOLLOWUP_PHRASES, ...IMPROVEMENT_PLEDGE_PHRASES];
  const topics = new Map(eligible.map(entry => [entry, topicsOf(entry.excerpt)]));
  const byName = new Map();
  for (const entry of eligible) {
    const group = byName.get(entry.name);
    if (group === undefined) byName.set(entry.name, [entry]);
    else group.push(entry);
  }
  const promises = eligible
    .filter(entry => entry.outcome !== null)
    .map(entry => {
      const classified = classifyTracked(entry.outcome, promisePhrases);
      return {
        ...entry,
        classified,
        match: classified === null ? null : firstMatch(entry.outcome, classified.phrases),
        topics: topics.get(entry),
      };
    })
    .filter(entry => entry.match !== null && entry.classified.kind === "future" && entry.topics.length > 0)
    .sort(byDayDesc);
  const pairs = [];
  for (const promise of promises) {
    const later = (byName.get(promise.name) ?? [])
      .filter(entry => entry.day > promise.day)
      .map(entry => ({ entry, shared: promise.topics.filter(term => topics.get(entry).includes(term)) }))
      .filter(candidate => candidate.shared.length > 0)
      .sort((a, b) => byDayDesc(a.entry, b.entry));
    if (later.length > 0) pairs.push({ promise, later: later[0].entry, shared: later[0].shared });
  }
  const byKey = new Map();
  for (const pair of pairs) {
    const key = pair.promise.name + "" + pair.shared[0];
    const previous = byKey.get(key);
    if (previous === undefined || pair.promise.day > previous.promise.day) byKey.set(key, pair);
  }
  const all = [...byKey.values()].sort((a, b) => byDayDesc(a.later, b.later));
  if (all.length === 0) return null;
  const seenNames = new Set(), first = [], rest = [];
  for (const pair of all) (seenNames.has(pair.promise.name) ? rest : (seenNames.add(pair.promise.name), first)).push(pair);
  const shown = [...first, ...rest].slice(0, 3);
  const build = (excerptLimit, quoteLimit) => {
    const items = shown.map(({ promise, later }) => {
      const reply = later.outcome === null
        ? "，該次議事錄未見警察局答復"
        : `，${later.who}答「${quoteFromStart(later.outcome, quoteLimit)}」`;
      return `${promise.name}議員 ${promise.day} 問「${clipExcerpt(promise.excerpt, excerptLimit)}」，`
        + `${promise.who}答「${quoteAround(promise.outcome, promise.match.index, promise.match.length, quoteLimit)}」`
        + `；${later.day} 再問「${clipExcerpt(later.excerpt, excerptLimit)}」${reply}`;
    });
    return `有。警察局承諾後，同一議員又再問同一主題的，本次查詢找到 ${all.length} 組，列出 ${shown.length} 組：`
      + items.join("；") + "。再問不代表承諾沒有辦理，後續辦理情形本站公開資料查不到。";
  };
  const seen = new Set();
  const record_ids = shown.flatMap(pair => [pair.promise.record.id, pair.later.record.id])
    .filter(id => !seen.has(id) && seen.add(id));
  return finish(build(24, 40), build(40, 90), record_ids);
}

export function councilCaseListSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const prefix = councilQaIntentPrefix(question);
  if (!CASE_LIST_PREFIXES.includes(prefix) || asksLatestFollowup(question)) return null;
  return topicScopedCase(records, question, prefix, rows => {
    let eligible = eligibleOf(rows);
    const compact = question.replace(/\s+/g, "");
    const councilor = eligible.map(entry => entry.name)
      .find(name => name !== "" && compact.includes(name)) ?? null;
    if (councilor !== null) eligible = eligible.filter(entry => entry.name === councilor);
    return prefix === REASK_PREFIX ? reaskSentence(eligible) : listSentence(eligible, question, prefix);
  });
}
