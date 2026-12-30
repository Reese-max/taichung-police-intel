import { councilQaIntentPrefix, IMPROVEMENT_PLEDGE_PREFIX, IMPROVEMENT_PLEDGE_PHRASES, meetingTypeFromQuestion } from "./national-forecast.js";
import { classifyCommitment, excludedCommitmentNote } from "./national-commitment-kind.js";
import { topicScopedCase, dropCaseSentences } from "./national-council-case-list.js";

export function improvementPledgeLeadSentence(records, question) {
  return topicScopedCase(records, question, IMPROVEMENT_PLEDGE_PREFIX, rows => buildImprovementPledgeLead(rows, question));
}

function buildImprovementPledgeLead(records, question) {
  if (typeof question !== "string" || !Array.isArray(records) || councilQaIntentPrefix(question) !== IMPROVEMENT_PLEDGE_PREFIX) return null;
  const qa = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.outcome === "string" && record.outcome.trim() !== "");
  if (qa.length === 0) return null;
  const entries = qa.map(record => {
    const classified = classifyCommitment(record.outcome, IMPROVEMENT_PLEDGE_PHRASES);
    return {
      record,
      classified,
      names: typeof record.proposer === "string"
        ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
        : [],
      phrases: classified === null ? [] : classified.phrases,
      day: typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : null,
    };
  });
  const matches = entries.filter(entry => entry.classified !== null);
  if (matches.length === 0) {
    return {
      text: `本頁 ${qa.length} 筆質詢問答的答復摘錄中，查不到「會加強」「將改善」等改善承諾用語；是否另有承諾或已辦理完成，市府後續書面答復與管考列管情形不在本站公開資料內。`,
      record_ids: qa.map(record => record.id),
    };
  }
  const compactQuestion = question.replace(/\s+/g, "");
  const found = entries.flatMap(entry => entry.names).find(name => compactQuestion.includes(name));
  let councilor = null;
  let pool = matches;
  if (found) {
    const own = matches.filter(entry => entry.names.includes(found));
    if (own.length > 0) {
      councilor = found;
      pool = own;
    }
  }
  const type = meetingTypeFromQuestion(question);
  let typed = false;
  if (typeof type === "string" && type !== "") {
    const subset = pool.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(type));
    if (subset.length > 0) {
      pool = subset;
      typed = true;
    }
  }
  const ranked = [...pool].sort((a, b) => a.day === b.day ? 0 : a.day === null ? 1 : b.day === null ? -1 : a.day < b.day ? 1 : -1);
  const scope = councilor !== null && typed ? `只計${councilor}議員、案號含「${type}」的紀錄，`
    : councilor !== null ? `只計${councilor}議員的紀錄，`
    : typed ? `只計案號含「${type}」的紀錄，` : "";
  const pledged = ranked.filter(entry => entry.classified.kind === "future");
  const note = excludedCommitmentNote(
    ranked.filter(entry => entry.classified.kind === "done").length,
    ranked.filter(entry => entry.classified.kind === "unclear").length);
  if (pledged.length === 0) {
    return {
      text: `${scope}本頁質詢問答的答復中，查不到尚待追蹤的承諾。` + note,
      record_ids: ranked.slice(0, 10).map(entry => entry.record.id),
    };
  }
  const shown = pledged.slice(0, 2);
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const item = (entry, titleLimit, quoteLimit) => {
    const record = entry.record;
    const date = entry.day ?? "日期未標示";
    const who = typeof record.authority === "string" && record.authority.trim() !== "" ? record.authority.trim() : "警察局";
    const asker = councilor ?? entry.names[0] ?? "";
    const title = cut(typeof record.title === "string" ? record.title : "", titleLimit);
    const askPart = title !== "" ? `${asker}議員問「${title}」時，` : `${asker}議員質詢時，`;
    return `${date} ${askPart}${who}答「${cut(record.outcome, quoteLimit)}」（承諾用語：${entry.phrases.join("、")}）`;
  };
  const build = (titleLimit, quoteLimit) =>
    `${scope}答復含改善或加強承諾的質詢問答有 ${pledged.length} 筆，最近的是：${shown.map(entry => item(entry, titleLimit, quoteLimit)).join("；")}。` + note;
  const text = build(20, 40);
  const full = build(60, 120);
  const record_ids = shown.map(entry => entry.record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyImprovementPledgeLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = improvementPledgeLeadSentence(records, question);
  if (lead === null) return sentences;
  sentences = dropCaseSentences(sentences, records, question, IMPROVEMENT_PLEDGE_PREFIX);
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) return [lead, ...sentences.slice(1)];
  return [lead, ...sentences];
}
