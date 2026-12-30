import { councilQaIntentPrefix, UNCLEAR_REPLY_PREFIX, UNCLEAR_REPLY_PHRASES } from "./national-forecast.js";
import { topicScopedCase, dropCaseSentences } from "./national-council-case-list.js";

// Mirrors national-forecast.js
const UNCLEAR_COMMIT_PHRASES = ["會後提供", "會後補充", "書面資料", "書面答復", "書面回復", "專案報告"];
const ANSWER_FIGURE_RE = /[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/;

export function unclearReplyLeadSentence(records, question) {
  return topicScopedCase(records, question, UNCLEAR_REPLY_PREFIX, rows => buildUnclearReplyLead(rows, question));
}

function buildUnclearReplyLead(records, question) {
  if (typeof question !== "string" || councilQaIntentPrefix(question) !== UNCLEAR_REPLY_PREFIX || !Array.isArray(records)) return null;
  const eligible = records.filter(record => {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_qa" || typeof record.outcome !== "string" || !record.outcome.trim()) return false;
    const compact = record.outcome.replace(/\s+/g, "");
    return UNCLEAR_REPLY_PHRASES.some(phrase => compact.includes(phrase)) && !ANSWER_FIGURE_RE.test(compact)
      && !UNCLEAR_COMMIT_PHRASES.some(phrase => compact.includes(phrase));
  }).map(record => ({
    record,
    names: typeof record.proposer === "string" ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)) : [],
    day: typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : null,
  }));
  if (!eligible.length) return null;
  const compactQuestion = question.replace(/\s+/g, "");
  const councilor = eligible.flatMap(entry => entry.names).find(name => compactQuestion.includes(name)) ?? null;
  const pool = eligible.filter(entry => !councilor || entry.names.includes(councilor));
  pool.sort((a, b) => a.day === b.day ? 0 : a.day === null ? 1 : b.day === null ? -1 : a.day < b.day ? 1 : -1);
  const latest = pool[0];
  const names = [...new Set(pool.flatMap(entry => entry.names))];
  const shown = names.slice(0, 3);
  const namesText = shown.length ? `，提問議員包括${shown.join("、")}${names.length > 3 ? `等 ${names.length} 位` : ""}` : "";
  const who = typeof latest.record.authority === "string" && latest.record.authority.trim() || "警察局";
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const build = (titleLimit, quoteLimit) => {
    const title = cut(typeof latest.record.title === "string" ? latest.record.title : "", titleLimit);
    const askPart = title ? `問「${title}」` : "質詢";
    const start = councilor ? `${councilor}議員問過的事中，有 ${pool.length} 筆警察局答復只表示研議或評估、未提數字或時程` : `有 ${pool.length} 筆質詢問答的警察局答復只表示研議或評估、未提數字或時程${namesText}`;
    const asker = councilor ? "" : `${latest.names[0] ? `${latest.names[0]}議員` : "議員"}`;
    return `${start}；最近一筆是 ${latest.day ?? "日期未標示"} ${asker}${askPart}，${who}答「${cut(latest.record.outcome, quoteLimit)}」。`;
  };
  const text = build(20, 40);
  const full = build(60, 120);
  const record_ids = [...new Set([latest.record.id, ...(councilor ? [] : shown.map(name => pool.find(entry => entry.names.includes(name)).record.id))])];
  return text === full ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyUnclearReplyLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = unclearReplyLeadSentence(records, question);
  if (lead === null) return sentences;
  sentences = dropCaseSentences(sentences, records, question, UNCLEAR_REPLY_PREFIX);
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) return [lead, ...sentences.slice(1)];
  return [lead, ...sentences];
}
