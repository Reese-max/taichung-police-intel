import { councilQaIntentPrefix, IMPROVEMENT_PLEDGE_PREFIX, IMPROVEMENT_PLEDGE_PHRASES } from "./national-forecast.js";
import { FOLLOWUP_PHRASES } from "./national-answer.js";

export function pledgeLeadSentence(records, question) {
  if (!Array.isArray(records)) return null;
  const intent = councilQaIntentPrefix(question);
  let phrases, label;
  if (intent === "答復中含會後追蹤承諾") {
    phrases = FOLLOWUP_PHRASES;
    label = "會後追蹤";
  } else if (intent === IMPROVEMENT_PLEDGE_PREFIX) {
    phrases = IMPROVEMENT_PLEDGE_PHRASES;
    label = "改善";
  } else {
    return null;
  }

  const dated = [];
  const undated = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "council_qa") continue;
    if (typeof record.outcome !== "string" || record.outcome.trim() === "") continue;
    const compact = record.outcome.replace(/\s+/g, "");
    const terms = phrases.filter(p => compact.includes(p));
    if (terms.length === 0) continue;
    const entry = { record, terms };
    if (typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)) {
      dated.push(entry);
    } else {
      undated.push(entry);
    }
  }

  dated.sort((a, b) => b.record.event_date.slice(0, 10).localeCompare(a.record.event_date.slice(0, 10)));
  const sorted = [...dated, ...undated];
  if (sorted.length === 0) return null;

  const { record, terms } = sorted[0];

  const cut = (value, limit) => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    const before = trimmed.split(/, |\r|\n/, 1)[0];
    const chars = Array.from(before);
    if (chars.length > limit) {
      return chars.slice(0, limit - 1).join("") + "…";
    }
    return chars.join("");
  };

  const who = typeof record.authority === "string" && record.authority.trim() !== ""
    ? record.authority.trim()
    : "警察局";

  const date = typeof record.event_date === "string" ? record.event_date.slice(0, 10) : "日期未標示";

  const proposer = typeof record.proposer === "string" ? record.proposer.trim() : "";
  const name = proposer !== "" ? cut(proposer.replace(/議員$/, ""), 20) : "";

  const sentence = (titleLimit, quoteLimit) => {
    const quote = cut(record.outcome, quoteLimit);
    const title = cut(typeof record.title === "string" ? record.title : "", titleLimit);
    if (title !== "") {
      return `${who}最近一次答應${label}在 ${date}，${name ? name + "議員問" : "被問到"}「${title}」時答「${quote}」（承諾用語：${terms[0]}）。`;
    }
    return `${who}最近一次答應${label}在 ${date}，答「${quote}」（承諾用語：${terms[0]}）。`;
  };

  const text = sentence(20, 40);
  const full = sentence(60, 120);
  if (full === text) {
    return { text, record_ids: [record.id] };
  }
  return { text, source_text: full, record_ids: [record.id] };
}