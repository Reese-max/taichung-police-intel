import { catalogMeetingKeywords, councilQaIntentPrefix, withoutReviewMeetings } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";

// Catalog-only councils (kind "council_transcript", e.g. the Kaohsiung catalog)
// get a councilor-scoped lead when the question names a listed councilor:
// how many catalog records list them, on which dates, and the latest meeting
// label — never record titles, per the Kaohsiung catalog rule.
export function catalogCouncilorLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (compact.includes("議案")) return null;
  if (records.some(record => record !== null && typeof record === "object"
    && (record.kind === "council_qa" || record.kind === "council_written_interpellation"))) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.proposer !== "string") continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    eligible.push({ id: record.id, event_date: record.event_date, case_number: record.case_number, names });
  }
  const councilor = eligible.flatMap(record => record.names).find(name => compact.includes(name));
  if (councilor === undefined) return null;
  const seen = new Set();
  const pool = eligible.filter(record => {
    if (seen.has(record.id) || !record.names.includes(councilor)) return false;
    seen.add(record.id);
    return true;
  });
  const day = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : null;
  const days = [...new Set(pool.map(record => day(record)).filter(value => value !== null))].sort();
  const note = "；本站只收目錄資料，質詢與答復內容請開官方原文查閱。";
  if (days.length === 0) {
    return { text: `${councilor}議員在本頁 ${pool.length} 筆議會目錄紀錄列名，紀錄都沒有標示日期${note}`, record_ids: pool.map(record => record.id) };
  }
  const earliest = days[0];
  const latest = days.at(-1);
  const range = earliest === latest ? `（${latest}）` : `（${earliest} 至 ${latest}）`;
  const labels = [...new Set(pool.filter(record => day(record) === latest)
    .map(record => typeof record.case_number === "string" ? record.case_number.trim() : "")
    .filter(label => label !== ""))];
  const labelText = labels.length <= 2 ? labels.join("、") : `${labels.slice(0, 2).join("、")}等 ${labels.length} 種場次`;
  const text = `${councilor}議員在本頁 ${pool.length} 筆議會目錄紀錄列名，共 ${days.length} 個質詢日${range}，最近一次是 ${latest}${labelText ? `，場次：${labelText}` : ""}${note}`;
  const record_ids = [
    ...pool.filter(record => day(record) === latest).map(record => record.id),
    ...pool.filter(record => day(record) !== latest).map(record => record.id),
  ];
  return { text, record_ids };
}

export function applyCatalogCouncilorLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogCouncilorLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("相關紀錄") || first.startsWith("本頁有 ") || first.startsWith("最近一次是 "))) {
    return [lead, ...sentences.slice(1)];
  }
  return sentences;
}

// Which-councilor questions on catalog-only councils get a direct first
// sentence: the councilors listed on the most meeting dates in this page's
// transcript records — never record titles, per the Kaohsiung catalog rule.
export function catalogCouncilorRankLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (!/哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/.test(compact)) return null;
  if (compact.includes("議案")) return null;
  if (records.some(record => record !== null && typeof record === "object"
    && (record.kind === "council_qa" || record.kind === "council_written_interpellation"))) return null;
  records = withoutReviewMeetings(records, question);
  const eligible = [];
  const seenIds = new Set();
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.proposer !== "string"
      || seenIds.has(record.id)) continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    seenIds.add(record.id);
    const day = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    eligible.push({ id: record.id, day, case_number: record.case_number, names });
  }
  if (eligible.length === 0) return null;
  if (eligible.some(record => record.names.some(name => compact.includes(name)))) return null;
  const keywords = catalogMeetingKeywords(compact);
  let pool = eligible;
  let scope = "";
  if (keywords.length > 0) {
    const typed = eligible.filter(record => typeof record.case_number === "string"
      && keywords.some(keyword => record.case_number.includes(keyword)));
    if (typed.length > 0) {
      pool = typed;
      scope = `場次含「${keywords.join("」或「")}」的 `;
    }
  }
  const stats = new Map();
  pool.forEach((record, index) => {
    for (const name of record.names) {
      let stat = stats.get(name);
      if (stat === undefined) {
        stat = { name, n: 0, days: new Set(), latest: null, first: index };
        stats.set(name, stat);
      }
      stat.n += 1;
      if (record.day !== null) {
        stat.days.add(record.day);
        if (stat.latest === null || record.day > stat.latest) stat.latest = record.day;
      }
    }
  });
  const ranked = [...stats.values()].sort((a, b) => b.days.size - a.days.size
    || b.n - a.n
    || (a.latest === null ? (b.latest === null ? 0 : 1) : b.latest === null ? -1 : b.latest.localeCompare(a.latest))
    || a.first - b.first);
  const shown = ranked.slice(0, 5);
  const items = shown.map(stat => stat.days.size > 0
    ? `${stat.name}（${stat.days.size} 個日期，最近 ${stat.latest}）`
    : `${stat.name}（${stat.n} 筆，日期未標示）`).join("、");
  const allDays = new Set(pool.map(record => record.day).filter(day => day !== null));
  const counts = `依本頁${scope === "" ? " " : ""}${scope}${pool.length} 筆議會目錄紀錄`;
  const header = allDays.size > 0 ? `${counts}（${allDays.size} 個質詢日）` : `${counts}（都沒有標示日期）`;
  const text = `${header}，共 ${stats.size} 位議員列名，列名日期最多的是${items}；本站只收目錄資料，質詢與答復內容請開官方原文查閱。`;
  const shownNames = new Set(shown.map(stat => stat.name));
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !record.names.some(name => shownNames.has(name))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyCatalogCouncilorRankLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogCouncilorRankLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("相關紀錄") || first.startsWith("本頁有 "))) {
    return [lead, ...sentences.slice(1)];
  }
  return sentences;
}

// Forecast questions on catalog-only councils (「下次可能會問警察局什麼？」)
// cannot be answered by topic — the catalog has no question text. The lead
// says so plainly and gives the only count-based forecast available: the
// councilors listed on the most meeting dates — never record titles.
export function catalogForecastLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (councilQaIntentPrefix(question) !== "依本頁質詢問答排序，議員較常問警察局的警政詞："
    || asksHowPoliceAnswered(question)
    || compact.includes("議案")
    || /哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/.test(compact)) return null;
  if (records.some(record => record !== null && typeof record === "object"
    && (record.kind === "council_qa" || record.kind === "council_written_interpellation"))) return null;
  const eligible = [];
  const seenIds = new Set();
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.proposer !== "string"
      || seenIds.has(record.id)) continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    seenIds.add(record.id);
    const day = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    eligible.push({ id: record.id, day, case_number: record.case_number, names });
  }
  if (eligible.length === 0) return null;
  if (eligible.some(record => record.names.some(name => compact.includes(name)))) return null;
  const keywords = catalogMeetingKeywords(compact);
  let pool = eligible;
  let scope = "";
  if (keywords.length > 0) {
    const typed = eligible.filter(record => typeof record.case_number === "string"
      && keywords.some(keyword => record.case_number.includes(keyword)));
    if (typed.length > 0) {
      pool = typed;
      scope = `場次含「${keywords.join("」或「")}」的 `;
    }
  }
  const stats = new Map();
  pool.forEach((record, index) => {
    for (const name of record.names) {
      let stat = stats.get(name);
      if (stat === undefined) {
        stat = { name, n: 0, days: new Set(), latest: null, first: index };
        stats.set(name, stat);
      }
      stat.n += 1;
      if (record.day !== null) {
        stat.days.add(record.day);
        if (stat.latest === null || record.day > stat.latest) stat.latest = record.day;
      }
    }
  });
  const ranked = [...stats.values()].sort((a, b) => b.days.size - a.days.size
    || b.n - a.n
    || (a.latest === null ? (b.latest === null ? 0 : 1) : b.latest === null ? -1 : b.latest.localeCompare(a.latest))
    || a.first - b.first);
  const shown = ranked.slice(0, 3);
  const items = shown.map(stat => stat.days.size > 0
    ? `${stat.name}（${stat.days.size} 個日期，最近 ${stat.latest}）`
    : `${stat.name}（${stat.n} 筆，日期未標示）`).join("、");
  const allDays = [...new Set(pool.map(record => record.day).filter(day => day !== null))].sort();
  const counts = `依本頁${scope === "" ? " " : ""}${scope}${pool.length} 筆議會目錄紀錄`;
  const header = allDays.length > 0
    ? `${counts}（${allDays.length} 個質詢日，最近 ${allDays.at(-1)}）`
    : `${counts}（都沒有標示日期）`;
  const text = `${header}，目錄只有日期、場次與列名議員，沒有質詢題目，無法依議題預測可能被問什麼；依列名日期次數，較常發言的議員是${items}；質詢內容請開官方原文查閱。`;
  const shownNames = new Set(shown.map(stat => stat.name));
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !record.names.some(name => shownNames.has(name))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyCatalogForecastLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogForecastLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("相關紀錄") || first.startsWith("本頁有 "))) {
    return [lead, ...sentences.slice(1)];
  }
  return sentences;
}
