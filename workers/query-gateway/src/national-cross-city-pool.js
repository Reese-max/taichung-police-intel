import { requestedTopN } from "./national-cross-city-lead.js";
import { councilQaIntentPrefix, CROSS_CITY_PREFIX, CROSS_CITY_JURISDICTIONS } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警"]);
const QUESTION_KINDS = new Set(["council_qa", "council_written_interpellation"]);
const MERGED_GROUPS = [
  { label: "詐騙", words: ["詐騙", "詐欺", "反詐", "打詐"] },
  { label: "酒駕", words: ["酒駕", "酒後駕車"] },
  { label: "監視器", words: ["監視器", "錄影監視"] },
  { label: "家暴", words: ["家暴", "家庭暴力"] },
  { label: "槍械", words: ["槍砲", "槍枝"] },
  { label: "科技執法", words: ["科技執法"] },
];
const MERGED_WORDS = new Set(MERGED_GROUPS.flatMap(group => group.words));
const GROUPS = Object.freeze([
  ...MERGED_GROUPS,
  ...POLICE_SUBTOPIC_TERMS
    .filter(term => !GENERIC_TERMS.has(term) && !MERGED_WORDS.has(term))
    .map(term => ({ label: term, words: [term] })),
]);

const dateOf = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
  ? record.event_date.slice(0, 10) : null;

// Dated records sort ahead of undated ones; equal dates take the larger id.
const newestFirst = (a, b) => {
  const dayA = dateOf(a), dayB = dateOf(b);
  if (dayA !== dayB) {
    if (dayA === null) return 1;
    if (dayB === null) return -1;
    return dayA < dayB ? 1 : -1;
  }
  return b.id - a.id;
};

const firstCouncilor = proposer => {
  if (typeof proposer !== "string" || proposer.trim() === "") return "";
  return (proposer.split(/[、，,；;\s]+/).filter(name => name !== "")[0] ?? "").replace(/議員$/, "");
};

const quoteOf = title => title
  .replace(/^[^：]*議員問警察局：/, "")
  .replace(/[「」\r\n]+/g, " ")
  .trim();

const clip = (text, limit) => {
  const chars = [...text];
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : text;
};

export function crossCityPoolSentences(pool, question, { more = false } = {}) {
  if (!Array.isArray(pool) || typeof question !== "string"
    || councilQaIntentPrefix(question) !== CROSS_CITY_PREFIX
    || asksHowPoliceAnswered(question)) return null;
  const eligible = pool.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id)
    && typeof record.jurisdiction === "string" && CROSS_CITY_JURISDICTIONS.includes(record.jurisdiction.trim())
    && typeof record.title === "string" && record.title.trim() !== ""
    && QUESTION_KINDS.has(record.kind));
  const cityGroups = new Map();
  for (const city of CROSS_CITY_JURISDICTIONS) {
    const records = eligible.filter(record => record.jurisdiction.trim() === city);
    const ranked = GROUPS.map((group, index) => ({
      label: group.label, index,
      records: records.filter(record => group.words.some(word => record.title.includes(word))),
    })).filter(entry => entry.records.length > 0)
      .sort((a, b) => b.records.length - a.records.length || a.index - b.index);
    if (ranked.length > 0) cityGroups.set(city, ranked);
  }
  const cities = CROSS_CITY_JURISDICTIONS.filter(city => cityGroups.has(city));
  if (cities.length < 2) return null;
  const shared = GROUPS.map((group, index) => {
    const hits = cities
      .map(city => ({ city, entry: cityGroups.get(city).find(item => item.label === group.label) }))
      .filter(item => item.entry !== undefined);
    return { label: group.label, index, hits, total: hits.reduce((sum, item) => sum + item.entry.records.length, 0) };
  }).filter(entry => entry.hits.length >= 2)
    .sort((a, b) => b.hits.length - a.hits.length || b.total - a.total || a.index - b.index)
    .slice(0, 3);
  const exampleSentences = [];
  const exampleIds = [];
  for (const { label, hits } of shared) {
    const parts = [], longer = [], ids = [];
    let cut = false;
    for (const { city, entry } of hits) {
      const record = [...entry.records].sort(newestFirst)[0];
      const day = dateOf(record) ?? "日期未標示";
      const name = firstCouncilor(record.proposer);
      const quote = quoteOf(record.title);
      const shown = clip(quote, 30);
      if (shown !== quote) cut = true;
      const named = name === "" ? "" : `${name}議員`;
      parts.push(`${city} ${day} ${named}「${shown}」`);
      longer.push(`${city} ${day} ${named}「${clip(quote, 60)}」`);
      ids.push(record.id);
    }
    const sentence = { text: `${label}各市最近一筆：${parts.join("；")}。`, record_ids: ids };
    if (cut) sentence.source_text = `${label}各市最近一筆：${longer.join("；")}。`;
    exampleSentences.push(sentence);
    exampleIds.push(...ids);
  }
  const sharedText = shared.length > 0
    ? `六都議會質詢紀錄中，最多城市都有人問的警政議題是${shared.map(({ label, hits, total }) => `${label}（${hits.map(item => item.city).join("、")}，共 ${total} 筆）`).join("、")}。`
    : "六都議會質詢紀錄中，沒有同一個警政議題出現在兩個以上城市。";
  const topN = requestedTopN(question, 3);
  const rankingIds = cities.map(city => [...cityGroups.get(city)[0].records].sort(newestFirst)[0].id);
  const cityItems = cities.map(city =>
    `${city} ${cityGroups.get(city).slice(0, topN).map(entry => `${entry.label} ${entry.records.length} 筆`).join("、")}`).join("；");
  const rankingText = `${topN > 1 ? `各市最常被問的前 ${topN} 名：` : "各市最常被問的是"}${cityItems}。`;
  const days = eligible.map(dateOf).filter(day => day !== null).sort();
  const rangeText = days.length === 0 ? "" : `（${days[0]} 至 ${days[days.length - 1]}）`;
  const scopeText = `以上統計 ${eligible.length} 筆議員質詢紀錄${rangeText}，同一筆可能涉及多個議題。`
    + (more ? "每市最多取最新 100 筆，更早的紀錄未計入。" : "");
  const missing = CROSS_CITY_JURISDICTIONS.filter(city => !cityGroups.has(city));
  const catalogCities = missing.filter(city =>
    !eligible.some(record => record.jurisdiction.trim() === city)
    && pool.some(record => record !== null && typeof record === "object"
      && record.kind === "council_transcript"
      && typeof record.jurisdiction === "string" && record.jurisdiction.trim() === city));
  const noRecordCities = missing.filter(city => !catalogCities.includes(city));
  const missingParts = [];
  if (catalogCities.length > 0) missingParts.push(`${catalogCities.join("、")}的官方目錄只有會議與議員名單，沒有題目，無法列出議題。`);
  if (noRecordCities.length > 0) missingParts.push(`${noRecordCities.join("、")}在這次查詢範圍內查不到提到警政議題的質詢紀錄。`);
  return [
    { text: sharedText, record_ids: [...new Set(exampleIds)] },
    { text: rankingText, record_ids: rankingIds },
    ...exampleSentences,
    { text: scopeText, record_ids: [] },
    ...(missingParts.length > 0 ? [{ text: missingParts.join(""), record_ids: [] }] : []),
  ];
}

export function applyCrossCityPool(sentences, added) {
  if (!Array.isArray(sentences) || added === null) return sentences;
  const list = Array.isArray(added) ? added : [added];
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [...list, ...sentences.slice(1)];
  }
  return [...list, ...sentences];
}
