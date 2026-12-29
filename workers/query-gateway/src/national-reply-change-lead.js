import { asksAboutReply } from "./national-reply-gap.js";

const cut = (value, limit) => {
  const chars = Array.from(value.trim().split(/[，,\r\n]/, 1)[0]);
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
};

export function replyChangeLeadSentence(records, question, keyword = "") {
  if (typeof question !== "string" || !asksAboutReply(question)) return null;
  if (!/一致|前後|改口|變化|改變/.test(question.replace(/\s+/g, ""))) return null;
  if (!Array.isArray(records)) return null;
  let candidates = records.filter(record => record !== null && typeof record === "object"
    && record.kind === "council_qa" && Number.isSafeInteger(record.id)
    && typeof record.outcome === "string" && record.outcome.trim() !== ""
    && typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date));
  if (typeof keyword === "string") {
    const k = keyword.trim();
    if (k !== "" && Array.from(k).length <= 10 && !/[「」。！？\r\n]/.test(k)) {
      const terms = k.split(/\s+/).filter(Boolean);
      const topical = candidates.filter(record => terms.every(term =>
        (typeof record.title === "string" && record.title.includes(term)) || record.outcome.includes(term)));
      if (topical.length > 0) candidates = topical;
    }
  }
  if (candidates.length === 0) return null;
  const days = new Set(candidates.map(record => record.event_date.slice(0, 10)));
  if (days.size === 1) {
    const first = candidates[0];
    const d = first.event_date.slice(0, 10);
    const who = (typeof first.authority === "string" ? first.authority.trim() : "") || "警察局";
    const build = limit => `${who}在本頁只有 ${d} 這一天的答復，無法比對前後說法是否一致；當天答「${cut(first.outcome, limit)}」。`;
    const text = build(24), full = build(120);
    const record_ids = candidates.map(record => record.id).slice(0, 5);
    return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
  }
  let earliest = candidates[0], latest = candidates[0];
  for (const record of candidates) {
    const date = record.event_date.slice(0, 10);
    if (date < earliest.event_date.slice(0, 10)) earliest = record;
    if (date > latest.event_date.slice(0, 10)) latest = record;
  }
  const d1 = earliest.event_date.slice(0, 10), d2 = latest.event_date.slice(0, 10);
  const who = (typeof latest.authority === "string" ? latest.authority.trim() : "") || "警察局";
  const build = limit => `${who}最早一次答復在 ${d1}，答「${cut(earliest.outcome, limit)}」；最近一次在 ${d2}，答「${cut(latest.outcome, limit)}」。`;
  const text = build(24), full = build(120);
  const record_ids = [earliest.id, latest.id];
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}
