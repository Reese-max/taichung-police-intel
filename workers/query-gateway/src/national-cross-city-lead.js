import { councilQaIntentPrefix, CROSS_CITY_PREFIX, CROSS_CITY_JURISDICTIONS } from "./national-forecast.js";
import { requestedTopicCount } from "./national-forecast-lead.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警"]);
const TERMS = POLICE_SUBTOPIC_TERMS.map((term, index) => ({ term, index }))
  .filter(({ term }) => !GENERIC_TERMS.has(term));
const TOPN_DIGITS = { "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10 };

export function requestedTopN(question, fallback = 1) {
  const match = question.replace(/\s+/g, "").match(/前([2-9]|[二兩三四五六七八九十])(?:名|大|個|項)/);
  if (match) {
    const value = TOPN_DIGITS[match[1]] ?? Number(match[1]);
    return Math.min(value, 5);
  }
  const count = requestedTopicCount(question);
  return count === null ? fallback : Math.min(count, 5);
}

export function crossCityLeadSentence(records, question) {
  if (typeof question !== "string" || councilQaIntentPrefix(question) !== CROSS_CITY_PREFIX
    || asksHowPoliceAnswered(question) || !Array.isArray(records)) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && typeof record.jurisdiction === "string"
    && CROSS_CITY_JURISDICTIONS.includes(record.jurisdiction.trim())
    && typeof record.title === "string" && record.title.trim());
  const cities = CROSS_CITY_JURISDICTIONS.map(city => {
    const pool = eligible.filter(record => record.jurisdiction.trim() === city);
    const ranked = TERMS.map(({ term, index }) => ({ term, index, count: pool.filter(record => record.title.includes(term)).length }))
      .filter(({ count }) => count > 0).sort((a, b) => b.count - a.count || a.index - b.index);
    return { city, ranked };
  }).filter(({ ranked }) => ranked.length > 0);
  if (cities.length < 2) return null;
  const topN = requestedTopN(question);
  const shared = TERMS.map(({ term, index }) => {
    const matches = cities.map(({ city, ranked }) => ({ city, count: ranked.find(entry => entry.term === term)?.count ?? 0 }))
      .filter(({ count }) => count > 0);
    return { term, index, cities: matches.map(({ city }) => city), total: matches.reduce((sum, entry) => sum + entry.count, 0) };
  }).filter(entry => entry.cities.length >= 2)
    .sort((a, b) => b.cities.length - a.cities.length || b.total - a.total || a.index - b.index).slice(0, 3);
  const cityItems = topN > 1
    ? cities.map(({ city, ranked }) => `${city}${ranked.slice(0, topN).map(entry => `「${entry.term}」${entry.count} 筆`).join("、")}`).join("；")
    : cities.map(({ city, ranked }) => `${city}「${ranked[0].term}」${ranked[0].count} 筆`).join("、");
  const cityLead = topN > 1 ? `各市最常被問的前 ${topN} 名：${cityItems}` : `各市最常被問的是${cityItems}`;
  const text = shared.length
    ? `本頁六都紀錄中，最多城市都有人問的警政議題是${shared.map(entry => `「${entry.term}」（${entry.cities.join("、")}，共 ${entry.total} 筆）`).join("、")}；${cityLead}。`
    : `本頁紀錄中沒有同一個警政議題出現在兩個以上城市；${cityLead}。`;
  const record_ids = [...new Set(eligible.filter(record => shared.some(entry => record.title.includes(entry.term))
    || cities.some(({ city, ranked }) => city === record.jurisdiction.trim()
      && ranked.slice(0, topN).some(entry => record.title.includes(entry.term))))
    .map(record => record.id))];
  return { text, record_ids };
}

export function applyCrossCityLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = crossCityLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) return [lead, ...sentences.slice(1)];
  return [lead, ...sentences];
}
