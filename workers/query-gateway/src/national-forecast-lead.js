import { councilQaIntentPrefix } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

const FORECAST_PREFIX = "依本頁質詢問答排序，議員較常問警察局的警政詞：";
const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警"]);
const TERMS = POLICE_SUBTOPIC_TERMS
  .map((term, index) => ({ term, index }))
  .filter(entry => !GENERIC_TERMS.has(entry.term));

// Forecast questions get a direct first sentence: the most-asked police topics
// in this page's council Q&A records, optionally scoped to a named councilor.
export function forecastLeadSentence(records, question) {
  if (councilQaIntentPrefix(question) !== FORECAST_PREFIX) return null;
  if (asksHowPoliceAnswered(question)) return null;
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.title === "string");
  if (qa.length === 0) return null;
  const compact = question.replace(/\s+/g, "");
  let councilor = null;
  for (const record of qa) {
    if (typeof record.proposer !== "string") continue;
    const found = record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
      .find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  const rank = pool => TERMS
    .map(({ term, index }) => ({ term, index, count: pool.filter(record => record.title.includes(term)).length }))
    .filter(entry => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.index - b.index);
  let pool = qa;
  if (councilor !== null) {
    pool = qa.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
  }
  let ranked = rank(pool);
  if (councilor !== null && ranked.length === 0) {
    pool = qa;
    councilor = null;
    ranked = rank(pool);
  }
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, count }) => `${term}（${count} 筆）`).join("、");
  const text = councilor !== null
    ? `依過去質詢次數推估，${councilor}議員最可能再問${items}。`
    : `依過去質詢次數推估，最可能再被問的警政議題是${items}。`;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !shownTerms.some(term => record.title.includes(term))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyForecastLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = forecastLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}
