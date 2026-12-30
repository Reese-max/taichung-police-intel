import { councilQaIntentPrefix, REASK_PREFIX, IMPROVEMENT_PLEDGE_PHRASES } from "./national-forecast.js";
import { FOLLOWUP_PHRASES } from "./national-answer.js";
import { councilTopicLabels } from "./national-topic-terms.js";
import { classifyCommitment } from "./national-commitment-kind.js";
import { topicScopedCase, dropCaseSentences } from "./national-council-case-list.js";

export function reaskLeadSentence(records, question) {
  return topicScopedCase(records, question, REASK_PREFIX, rows => buildReaskLead(rows, question));
}

function buildReaskLead(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)
    || councilQaIntentPrefix(question) !== REASK_PREFIX) return null;
  const qa = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.title === "string"
    && typeof record.proposer === "string" && record.proposer.trim() !== ""
    && typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date))
    .map(record => {
      const title = record.title.trim();
      return {
        record,
        name: record.proposer.trim().replace(/議員$/, ""),
        day: record.event_date.slice(0, 10),
        topic: title,
      };
    });
  let commitments = qa
    .filter(entry => {
      const classified = classifyCommitment(entry.record.outcome, [...FOLLOWUP_PHRASES, ...IMPROVEMENT_PLEDGE_PHRASES]);
      return classified !== null && classified.kind === "future";
    })
    .map(entry => ({ ...entry, terms: councilTopicLabels(entry.topic) }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  if (commitments.length === 0) return null;
  const compact = question.replace(/\s+/g, "");
  const councilor = commitments.map(entry => entry.name)
    .find(name => /^[\p{Script=Han}]{2,5}$/u.test(name) && compact.includes(name)) ?? null;
  let scope = "";
  if (councilor !== null) {
    commitments = commitments.filter(entry => entry.name === councilor);
    scope = `只計${councilor}議員，`;
  }
  const comparable = commitments.filter(entry => entry.terms.length > 0);
  const unrecognized = commitments.length - comparable.length;
  const pairs = comparable.map(commitment => ({
    commitment,
    later: qa.filter(candidate => candidate.name === commitment.name
      && candidate.day > commitment.day
      && commitment.terms.some(term => councilTopicLabels(candidate.topic).includes(term))),
  })).filter(pair => pair.later.length > 0);
  if (pairs.length === 0) {
    if (comparable.length === 0) return {
      text: `依本頁紀錄無法判斷：${scope}${commitments.length} 筆含承諾用語的答復，質詢摘錄沒有可辨識的警政主題，無法比對同一議員是否再追問；市府後續辦理情形不在本站公開資料內。`,
      record_ids: commitments.slice(0, 3).map(entry => entry.record.id),
    };
    return {
      text: `依本頁紀錄查不到：${scope}${comparable.length} 筆含承諾用語的答復之後，都沒有同一議員再問同一警政詞的紀錄；市府後續辦理情形不在本站公開資料內。`
        + (unrecognized ? `另有 ${unrecognized} 筆承諾的質詢摘錄沒有可辨識的警政主題，無法判斷是否再追問。` : ""),
      record_ids: comparable.slice(0, 3).map(entry => entry.record.id),
    };
  }
  const { commitment, later } = pairs[0];
  const laterDates = [...new Set(later.map(entry => entry.day))].sort();
  const shared = commitment.terms.filter(term => later.some(entry => councilTopicLabels(entry.topic).includes(term)));
  const cut = (value, limit) => {
    const chars = Array.from(value.split(/[「」\r\n]/, 1)[0].trim());
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const build = limit => `有，${scope}本頁 ${pairs.length} 筆含承諾用語的答復之後，同一議員又再問了同一警政詞；最近一筆是${commitment.name}議員 ${commitment.day} 獲答「${cut(commitment.record.outcome, limit)}」後，${laterDates.slice(0, 3).join("、")}${laterDates.length > 3 ? `等 ${laterDates.length} 個日期` : ""}再問「${shared.join("、")}」。`;
  const text = build(40);
  const full = build(120);
  const seen = new Set();
  const record_ids = [];
  for (const entry of [commitment, ...later]) {
    if (seen.has(entry.record.id)) continue;
    seen.add(entry.record.id);
    record_ids.push(entry.record.id);
  }
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyReaskLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = reaskLeadSentence(records, question);
  if (lead === null) return sentences;
  sentences = dropCaseSentences(sentences, records, question, REASK_PREFIX);
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) return [lead, ...sentences.slice(1)];
  return [lead, ...sentences];
}
