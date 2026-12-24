import { councilQaIntentPrefix } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";

const COUNCILOR_RANK_PREFIX = "依本頁質詢問答，提問議員與質詢日期：";
const COUNCILOR_COUNT_KINDS = new Set(["council_qa", "council_written_interpellation"]);
const COUNCILOR_RANK_QUESTION = /哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/;
const COUNT_QUESTION = /幾次|多少次|幾回|幾筆|多少筆|幾件|多少件|次數|筆數/;

// "How many times did councilor X ask about Y" questions get a direct first
// sentence: the count, the date spread, and the newest matching record.
export function councilorAskedCountLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (!COUNT_QUESTION.test(compact)) return null;
  if (!/質詢|問|提/.test(compact)) return null;
  if (/什麼|哪些|哪幾|哪方面/.test(compact)) return null;
  if (/有沒有|有無|是否|曾否|嗎/.test(compact)) return null;
  if (COUNCILOR_RANK_QUESTION.test(compact)) return null;
  if (asksHowPoliceAnswered(question)) return null;
  const prefix = councilQaIntentPrefix(question);
  if (prefix !== null && prefix !== COUNCILOR_RANK_PREFIX) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && COUNCILOR_COUNT_KINDS.has(record.kind)
    && typeof record.title === "string" && record.title.trim() !== ""
    && typeof record.proposer === "string")
    .map(record => ({ record, names: [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))] }));
  let councilor = null;
  for (const entry of eligible) {
    const found = entry.names.find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  if (councilor === null) return null;
  const pool = eligible.filter(entry => entry.names.includes(councilor)).map(entry => entry.record);
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const dates = [...new Set(pool.map(date).filter(day => day !== ""))].sort();
  const days = dates.length;
  const earliest = dates[0];
  const latest = dates.at(-1);
  const undated = pool.filter(record => date(record) === "").length;
  const newest = [...pool].sort((a, b) => date(b).localeCompare(date(a)))[0];
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  let spread = days === 0 ? "，都未標示日期"
    : days === 1 ? `，質詢日期 ${latest}`
    : `，分布在 ${days} 個質詢日期（${earliest} 至 ${latest}）`;
  if (days > 0 && undated > 0) spread += `，另 ${undated} 筆未標示日期`;
  const item = limit => date(newest) !== ""
    ? `${date(newest)}「${cut(newest.title, limit)}」`
    : `「${cut(newest.title, limit)}」（日期未標示）`;
  const build = limit => `${councilor}議員在本頁符合條件的紀錄中有 ${pool.length} 筆質詢紀錄${spread}，最近一筆是 ${item(limit)}；這是本頁紀錄筆數，不是議會官方統計。`;
  const text = build(30);
  const full = build(120);
  const record_ids = [newest.id, ...pool.filter(record => record !== newest).map(record => record.id)].slice(0, 10);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyCouncilorAskedCountLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorAskedCountLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}
