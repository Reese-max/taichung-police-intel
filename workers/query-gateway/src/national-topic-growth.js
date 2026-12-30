import { asksTermGrowth } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { rankCouncilTopics } from "./national-topic-terms.js";

const DAY_MS = 86400000;
const shiftDay = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);

// 增減題還要指明在比「議題」才算主題增長；只問某詞筆數或答復內容的維持原行為。
export function asksTopicGrowth(question) {
  if (typeof question !== "string") return false;
  return asksTermGrowth(question) && !asksHowPoliceAnswered(question)
    && /議題|主題|話題|哪一?類|哪些問題|什麼問題/.test(question.replace(/\s+/g, ""));
}

// 把問句寫明的期間切成等長的前後兩段（含頭尾日期，UTC 計算）；
// 沒寫期間時以 `day` 往前各取 365 天。期間不足兩天回傳 null。
export function topicGrowthWindows({ from, to } = {}, day) {
  if (from === undefined) {
    return {
      older: { from: shiftDay(day, -729), to: shiftDay(day, -365) },
      newer: { from: shiftDay(day, -364), to: day },
    };
  }
  const end = to === undefined || to > day ? day : to;
  const n = Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY_MS) + 1;
  if (!Number.isFinite(n) || n < 2) return null;
  const h = Math.floor(n / 2);
  return {
    older: { from, to: shiftDay(from, h - 1) },
    newer: { from: shiftDay(from, h), to: end },
  };
}

// 對兩段等長期間各自抓到的全部紀錄比主題筆數；任一段沒抓完就不排名，照實說無法比較。
export function topicGrowthSentences(windows, older, newer, question) {
  if (windows === null) {
    return [{ text: "查詢期間太短，無法分成前後兩段比較議題增減。", record_ids: [] }];
  }
  if (older?.complete === false || newer?.complete === false) {
    return [{ text: "符合條件的紀錄太多或查詢未完成，無法可靠比較哪個議題增加最多；請縮短期間再問。", record_ids: [] }];
  }
  const olderRows = Array.isArray(older?.records) ? older.records : [];
  const newerRows = Array.isArray(newer?.records) ? newer.records : [];
  // 同一題的目錄列與答復列會同時落在期間內：兩段只用同一種 kind，避免一題算兩次。
  const kind = (typeof question === "string" && question.includes("書面質詢"))
    || ![...olderRows, ...newerRows].some(record => record?.kind === "council_qa")
    ? "council_written_interpellation" : "council_qa";
  const countable = (records, window) => {
    const seen = new Set(), pool = [];
    for (const record of records) {
      if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
        || record.kind !== kind || seen.has(record.id)
        || typeof record.title !== "string" || record.title.trim() === ""
        || typeof record.event_date !== "string") continue;
      const date = record.event_date.slice(0, 10);
      if (date < window.from || date > window.to) continue;
      seen.add(record.id);
      pool.push(record);
    }
    return pool;
  };
  const olderPool = countable(olderRows, windows.older);
  const newerPool = countable(newerRows, windows.newer);
  if (olderPool.length === 0 || newerPool.length === 0) {
    return [{ text: `本站收錄的質詢紀錄在 ${windows.older.from} 至 ${windows.older.to} 有 ${olderPool.length} 筆、${windows.newer.from} 至 ${windows.newer.to} 有 ${newerPool.length} 筆，其中一段沒有紀錄，無法比較哪個議題增加最多。`, record_ids: [] }];
  }
  const scope = { text: `以上統計前一段 ${olderPool.length} 筆、後一段 ${newerPool.length} 筆質詢標題，只計本站已收錄的紀錄；兩段收錄筆數不同也會影響增減，請以官方原文查證。`, record_ids: [] };
  const olderRanked = rankCouncilTopics(olderPool);
  const newerRanked = rankCouncilTopics(newerPool);
  const olderCount = new Map(olderRanked.map(entry => [entry.term, entry.count]));
  const olderMatches = new Map(olderRanked.map(entry => [entry.term, entry.matches]));
  const newerMatches = new Map(newerRanked.map(entry => [entry.term, entry.matches]));
  const grown = newerRanked
    .map(entry => ({ ...entry, older: olderCount.get(entry.term) ?? 0 }))
    .map(entry => ({ ...entry, growth: entry.count - entry.older }))
    .filter(entry => entry.growth > 0)
    .sort((a, b) => b.growth - a.growth || b.count - a.count || a.index - b.index);
  if (grown.length === 0) {
    return [{ text: `${windows.newer.from} 至 ${windows.newer.to} 與前一段 ${windows.older.from} 至 ${windows.older.to} 相比，沒有警政議題的質詢筆數增加。`, record_ids: [] }, scope];
  }
  const shown = grown.slice(0, 3);
  const items = shown.map(entry => `「${entry.term}」（${entry.older}→${entry.count} 筆）`).join("、");
  const newest = list => [...(list ?? [])].sort((a, b) => b.event_date.slice(0, 10).localeCompare(a.event_date.slice(0, 10)) || b.id - a.id);
  const seen = new Set();
  for (const { term } of shown) {
    for (const record of newest(newerMatches.get(term)).slice(0, 3)) seen.add(record.id);
    const oldSide = newest(olderMatches.get(term));
    if (oldSide.length > 0) seen.add(oldSide[0].id);
  }
  return [{ text: `${windows.newer.from} 至 ${windows.newer.to} 與前一段 ${windows.older.from} 至 ${windows.older.to} 相比，質詢筆數增加最多的警政議題是${items}。`, record_ids: [...seen] }, scope];
}
