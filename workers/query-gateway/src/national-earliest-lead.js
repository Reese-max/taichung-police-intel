import { asksHowPoliceAnswered } from "./national-lead.js";

const EARLIEST_KINDS = new Set(["council_qa", "council_written_interpellation"]);
const EARLIEST_QUESTION = /最早|第一次|首次|最先|頭一次|第一回/;
const LATEST_QUESTION = /最近一次|最新一次|最後一次|上一次|上次/;

// "When did councilor X / the council first ask about Y" questions get a direct
// first sentence: the earliest dated council question on the page and its titles.
export function earliestAskedLeadSentence(records, question, hasMore) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (!EARLIEST_QUESTION.test(compact)) return null;
  if (!/質詢|問|提/.test(compact)) return null;
  if (LATEST_QUESTION.test(compact)) return null;
  if (asksHowPoliceAnswered(question)) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && EARLIEST_KINDS.has(record.kind)
    && typeof record.title === "string" && record.title.trim() !== "")
    .map(record => ({ record, names: typeof record.proposer === "string"
      ? [...new Set(record.proposer.split(/[、，,；;\s]+/)
        .map(name => name.replace(/議員$/, ""))
        .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))]
      : [] }));
  let councilor = null;
  for (const entry of eligible) {
    const found = entry.names.find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  const pool = (councilor === null ? eligible : eligible.filter(entry => entry.names.includes(councilor)))
    .map(entry => entry.record);
  const dayOf = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const dated = pool.filter(record => dayOf(record) !== "");
  const undated = pool.length - dated.length;
  if (!dated.length) return null;
  const day = dated.map(dayOf).sort()[0];
  const sameDay = dated.filter(record => dayOf(record) === day);
  const seen = new Set();
  const shown = [];
  for (const record of sameDay) {
    const title = record.title.trim();
    if (seen.has(title)) continue;
    seen.add(title);
    shown.push(record);
    if (shown.length === 3) break;
  }
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const head = councilor !== null ? `${councilor}議員在本頁紀錄中` : "本頁紀錄中";
  const asker = councilor !== null ? "" : "議員";
  const build = limit => {
    const items = shown.map(record => `「${cut(record.title, limit)}」`).join("、");
    const more = sameDay.length > shown.length ? `等 ${sameDay.length} 筆` : "";
    const undatedText = undated > 0 ? `，另有 ${undated} 筆未標示日期、未列入比較` : "";
    const tail = hasMore === true
      ? "；本頁只列出部分符合條件的紀錄，更早的紀錄可能不在本頁，請到查詢頁載入更多再確認。"
      : "；這是依本站收錄紀錄判斷，本站收錄以前的質詢查不到。";
    return `${head}最早一次質詢是 ${day}，${asker}問了${items}${more}${undatedText}${tail}`;
  };
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(record => record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyEarliestAskedLead(sentences, records, question, hasMore) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = earliestAskedLeadSentence(records, question, hasMore);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}
