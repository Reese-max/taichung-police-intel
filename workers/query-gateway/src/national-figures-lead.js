import { asksAboutReply } from "./national-reply-gap.js";

const cut = (value, limit) => {
  const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
};

export function figuresLeadSentence(records, question) {
  if (typeof question !== "string" || !asksAboutReply(question)) return null;
  if (!/數字|時程|進度/.test(question.replace(/\s+/g, ""))) return null;
  if (!Array.isArray(records)) return null;
  const candidates = [];
  for (const record of records) {
    if (record === null || typeof record !== "object"
      || record.kind !== "council_qa" || !Number.isSafeInteger(record.id)
      || typeof record.outcome !== "string" || record.outcome.trim() === ""
      || typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)) continue;
    const seen = new Set();
    const figures = [];
    for (const match of record.outcome.replace(/\s+/g, "")
      .matchAll(/[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/g)) {
      if (seen.has(match[0])) continue;
      seen.add(match[0]);
      figures.push(match[0]);
      if (figures.length >= 3) break;
    }
    if (figures.length === 0) continue;
    candidates.push({ record, figures });
  }
  if (candidates.length === 0) return null;
  let latest = candidates[0];
  for (const candidate of candidates) {
    if (candidate.record.event_date.slice(0, 10) > latest.record.event_date.slice(0, 10)) latest = candidate;
  }
  const { record, figures } = latest;
  const who = (typeof record.authority === "string" ? record.authority.trim() : "") || "警察局";
  const date = record.event_date.slice(0, 10);
  const build = limit => `${who}最近一次提到數字或時程的答復在 ${date}，答「${cut(record.outcome, limit)}」，提到「${figures.join("」「")}」。`;
  const text = build(40), full = build(120);
  return full === text ? { text, record_ids: [record.id] } : { text, source_text: full, record_ids: [record.id] };
}
