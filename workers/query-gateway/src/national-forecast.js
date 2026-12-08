import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

export const FORECAST_NOTE = "排序只依本頁質詢問答的出現次數，不代表一定會被問；請以各紀錄官方連結查證原文。";
export const COUNCILOR_NOTE = "只統計本頁列出的質詢問答，不代表該議員全部質詢紀錄；請以各紀錄官方連結查證原文。";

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

export function councilQaCouncilorSentence(records) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.proposer === "string" && record.proposer.trim() !== "");
  if (qa.length === 0) return null;
  const groups = new Map();
  qa.forEach((record, index) => {
    const name = record.proposer.trim();
    let group = groups.get(name);
    if (!group) {
      group = { name, count: 0, dates: new Set(), firstIndex: index };
      groups.set(name, group);
    }
    group.count++;
    if (typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)) {
      group.dates.add(record.event_date.slice(0, 10));
    }
  });
  const ranked = [...groups.values()]
    .map(group => ({ name: group.name, count: group.count, firstIndex: group.firstIndex,
      dates: [...group.dates].sort().reverse() }))
    .sort((a, b) => {
      if (a.count !== b.count) return b.count - a.count;
      const aNewest = a.dates.length ? a.dates[0] : null;
      const bNewest = b.dates.length ? b.dates[0] : null;
      if (aNewest !== null && bNewest !== null && aNewest !== bNewest) return aNewest < bNewest ? 1 : -1;
      if ((aNewest === null) !== (bNewest === null)) return aNewest === null ? 1 : -1;
      return a.firstIndex - b.firstIndex;
    });
  const shown = ranked.slice(0, 5);
  const items = shown.map(group => group.dates.length === 0
    ? `${group.name} ${group.count} 筆（日期未標示）`
    : `${group.name} ${group.count} 筆（${group.dates.slice(0, 3).join("、")}${group.dates.length > 3 ? `等 ${group.dates.length} 個日期` : ""}）`);
  const text = "依本頁質詢問答，提問議員與質詢日期：" + items.join("、")
    + (ranked.length > 5 ? `等 ${ranked.length} 位議員` : "") + "。" + COUNCILOR_NOTE;
  const shownNames = new Set(shown.map(group => group.name));
  const seen = new Set();
  const record_ids = [];
  for (const record of qa) {
    if (seen.has(record.id) || !shownNames.has(record.proposer.trim())) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}
