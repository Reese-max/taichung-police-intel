import { councilQaIntentPrefix, asksLatestFollowup, meetingTypeFromQuestion } from "./national-forecast.js";
import { FOLLOWUP_PHRASES } from "./national-answer.js";

export function followupCommitmentLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)
    || councilQaIntentPrefix(question) !== "答復中含會後追蹤承諾" || asksLatestFollowup(question)) return null;
  const qa = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.outcome === "string" && record.outcome.trim() !== "");
  if (qa.length === 0) return null;
  const entries = qa.map(record => {
    const compact = record.outcome.replace(/\s+/g, "");
    return {
      record,
      terms: FOLLOWUP_PHRASES.filter(phrase => compact.includes(phrase)),
      names: typeof record.proposer === "string"
        ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
        : [],
      day: typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : null,
    };
  });
  const matches = entries.filter(entry => entry.terms.length > 0);
  if (matches.length === 0) {
    return {
      text: `本頁 ${qa.length} 筆質詢問答的答復摘錄中，查不到會後提供、書面資料等追蹤承諾用語；市府後續書面答復與管考列管情形不在本站公開資料內。`,
      record_ids: qa.map(record => record.id),
    };
  }
  const compactQuestion = question.replace(/\s+/g, "");
  let councilor = null;
  for (const entry of entries) {
    const found = entry.names.find(name => compactQuestion.includes(name));
    if (found) {
      councilor = found;
      break;
    }
  }
  let pool = matches;
  if (councilor !== null) {
    const own = matches.filter(entry => entry.names.includes(councilor));
    if (own.length > 0) pool = own;
    else councilor = null;
  }
  let typed = false;
  const type = meetingTypeFromQuestion(question);
  if (typeof type === "string" && type !== "") {
    const typedPool = pool.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(type));
    if (typedPool.length > 0) {
      pool = typedPool;
      typed = true;
    }
  }
  pool.sort((a, b) => a.day === b.day ? 0 : a.day === null ? 1 : b.day === null ? -1 : a.day < b.day ? 1 : -1);
  const shown = pool.slice(0, 2);
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const scope = councilor !== null && typed
    ? `只計${councilor}議員、案號含「${type}」的紀錄，`
    : councilor !== null
      ? `只計${councilor}議員的紀錄，`
      : typed
        ? `只計案號含「${type}」的紀錄，`
        : "";
  const build = (titleLimit, quoteLimit) => {
    const items = shown.map(entry => {
      const date = entry.day ?? "日期未標示";
      const who = typeof entry.record.authority === "string" && entry.record.authority.trim() !== "" ? entry.record.authority.trim() : "警察局";
      const asker = councilor !== null ? councilor : (entry.names[0] ?? "");
      const title = cut(typeof entry.record.title === "string" ? entry.record.title : "", titleLimit);
      const askPart = title !== "" ? `${asker}議員問「${title}」時，` : `${asker}議員質詢時，`;
      return `${date} ${askPart}${who}答「${cut(entry.record.outcome, quoteLimit)}」（承諾用語：${entry.terms.join("、")}）`;
    });
    return `${scope}含會後追蹤承諾的答復有 ${pool.length} 筆，最近的是：${items.join("；")}。`;
  };
  const text = build(20, 40);
  const full = build(60, 120);
  const record_ids = shown.map(entry => entry.record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyFollowupCommitmentLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = followupCommitmentLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) return [lead, ...sentences.slice(1)];
  return [lead, ...sentences];
}
