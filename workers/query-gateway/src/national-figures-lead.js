import { asksAboutReply } from "./national-reply-gap.js";

const FIGURE_SOURCE = /[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/;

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
      .matchAll(new RegExp(FIGURE_SOURCE.source, "g"))) {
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

export function noFiguresLeadSentence(records, question) {
  if (typeof question !== "string" || !asksAboutReply(question)) return null;
  if (!/數字|時程|進度/.test(question.replace(/\s+/g, ""))) return null;
  if (!Array.isArray(records)) return null;
  const replied = [];
  for (const record of records) {
    if (record === null || typeof record !== "object"
      || record.kind !== "council_qa" || !Number.isSafeInteger(record.id)
      || typeof record.outcome !== "string" || record.outcome.trim() === "") continue;
    replied.push(record);
  }
  if (replied.length === 0) return null;
  for (const record of replied) {
    if (FIGURE_SOURCE.test(record.outcome.replace(/\s+/g, ""))) return null;
  }
  const dated = replied.filter(record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date));
  let newest = dated.length ? dated[0] : replied[0];
  for (const record of dated) {
    if (record.event_date.slice(0, 10) > newest.event_date.slice(0, 10)) newest = record;
  }
  const who = (typeof newest.authority === "string" ? newest.authority.trim() : "") || "警察局";
  const quoteChars = Array.from(newest.outcome.trim().split(/[，,。\r\n「」]/, 1)[0]);
  const quote = quoteChars.length > 40 ? quoteChars.slice(0, 40).join("") : quoteChars.join("");
  const date = typeof newest.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(newest.event_date) ? newest.event_date.slice(0, 10) : "";
  const text = date
    ? `${who}在本頁的答復摘錄都沒有提到數字或時程；最近一次答復在 ${date}，答「${quote}」。`
    : `${who}在本頁的答復摘錄都沒有提到數字或時程；其中一筆未標示日期的答復答「${quote}」。`;
  return { text, record_ids: replied.map(record => record.id) };
}
