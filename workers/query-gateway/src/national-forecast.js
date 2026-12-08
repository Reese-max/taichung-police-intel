import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

export const FORECAST_NOTE = "排序只依本頁質詢問答的出現次數，不代表一定會被問；請以各紀錄官方連結查證原文。";

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

// Council_qa titles look like "王明哲議員問警察局：…"; the question text is the part
// after the first "：" so the generic word 警察 in the prefix is not counted.
const questionOf = record => {
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const colon = title.indexOf("：");
  return colon === -1 ? title : title.slice(colon + 1);
};

export function councilQaTopicSentence(records) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa");
  const ranked = POLICE_SUBTOPIC_TERMS
    .map((term, index) => ({ term, index, matches: qa.filter(record => questionOf(record).includes(term)) }))
    .filter(entry => entry.matches.length > 0)
    .sort((a, b) => b.matches.length - a.matches.length || a.index - b.index);
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, matches }) => {
    const latest = matches.reduce((max, record) => {
      const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
        ? record.event_date.slice(0, 10) : null;
      return day !== null && (max === null || day > max) ? day : max;
    }, null);
    return latest === null ? `${term} ${matches.length} 筆` : `${term} ${matches.length} 筆（最近 ${latest}）`;
  });
  const text = "依本頁質詢問答排序，議員較常問警察局的警政詞：" + items.join("、")
    + (ranked.length > 3 ? `等 ${ranked.length} 個詞` : "") + "。" + FORECAST_NOTE;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of qa) {
    if (seen.has(record.id)) continue;
    const question = questionOf(record);
    if (shownTerms.some(term => question.includes(term))) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}
