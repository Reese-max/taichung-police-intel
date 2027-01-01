import { POLICE_SUBTOPIC_TERMS, FOLLOWUP_PHRASES } from "./national-answer.js";
import { classifyCommitment, classifyTracked, excludedCommitmentNote } from "./national-commitment-kind.js";
import { COUNCIL_TOPIC_LABELS, councilTopicLabels, rankCouncilTopics } from "./national-topic-terms.js";

export const FORECAST_NOTE = "排序只依本頁質詢問答的出現次數，不代表一定會被問；請以各紀錄官方連結查證原文。";
export const COUNCILOR_NOTE = "只統計本頁列出的質詢問答，不代表該議員全部質詢紀錄；請以各紀錄官方連結查證原文。";
export const TIMELINE_NOTE = "時間軸只依本頁質詢問答排列，說法是否前後一致請比對各紀錄官方原文；本站不判斷說法是否改變。";
export const REPEAT_NOTE = "只比對本頁質詢問答標題中的警政詞，重複提問不代表前次答復未辦結；請以各紀錄官方連結查證原文。";
export const REPEAT_PREFIX = "依本頁質詢問答，同一議員在不同日期重複問的警政詞：";
export const REASK_PREFIX = "承諾後同一議員再追問：";
export const REASK_NOTE = "只比對本頁質詢問答標題中的警政詞與答復中的承諾用語；再追問不代表承諾未辦結，市府後續辦理情形不在本站公開資料內。";
export const CATALOG_COUNCILOR_NOTE = "議員名單取自官方會議目錄或附錄標題，只統計本頁列出的紀錄，不代表全部發言或質詢紀錄；請以各紀錄官方連結查證原文。";
export const COUNCIL_QA_FIGURES_PREFIX = "答復摘錄中提到的數字與時程";
export const FIGURES_NOTE = "只摘出答復引文中的數字與時程用語，前後文與是否兌現請以各紀錄官方原文查證。";
export const CROSS_CITY_JURISDICTIONS = Object.freeze(["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"]);
export const CROSS_CITY_PREFIX = "依本頁六都紀錄，各市標題較常出現的警政詞：";
export const CROSS_CITY_NOTE = "只比對本頁紀錄標題（質詢問答取提問摘錄）中的警政詞，一筆可能涉及多個詞，不代表各市全部質詢；請以各紀錄官方連結查證原文。";
export const UNCLEAR_REPLY_PREFIX = "答復只表示研議或評估、未提數字或時程";
export const UNCLEAR_REPLY_NOTE = "只比對答復摘錄中的研議、評估等用語且摘錄內沒有數字或時程；不代表警察局後續沒有具體答復，市府書面答復與管考列管情形不在本站公開資料內；請以各紀錄官方連結查證原文。";
export const UNCLEAR_REPLY_PHRASES = Object.freeze(["研議", "評估", "研究", "檢討", "審慎", "考量"]);
export const IMPROVEMENT_PLEDGE_PREFIX = "答復中含改善或加強承諾";
export const IMPROVEMENT_PLEDGE_NOTE = "只比對答復摘錄中的「會加強」「將改善」等用語；是否已辦理完成，市府後續書面答復與管考列管情形不在本站公開資料內，查不到；請以各紀錄官方連結查證原文。";
export const IMPROVEMENT_PLEDGE_PHRASES = Object.freeze(["會加強", "將加強", "持續加強", "會改善", "將改善", "儘速改善", "會改進", "將改進", "會強化", "將強化", "持續強化", "會增設", "將增設", "會再加強", "將再加強", "會再改善", "將再改善", "會再強化", "將再強化", "持續改善", "積極改善"]);
// These name a concrete future change; the other pledge phrases are routine measures.
export const OPEN_IMPROVEMENT_PHRASES = Object.freeze(["會改善", "將改善", "儘速改善", "會改進", "將改進", "會增設", "將增設", "會再改善", "將再改善"]);

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

export const WRITTEN_TOPIC_PREFIX = "依本頁書面質詢標題排序，議員較常問的警政詞：";
export const WRITTEN_TOPIC_NOTE = "只比對本頁書面質詢標題中的警政詞，一筆可能涉及多個詞；排序只依出現次數，不代表一定會被問；請以各紀錄官方連結查證原文。";

export function councilWrittenTopicSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  let pool = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_written_interpellation"
    && typeof record.title === "string" && record.title.trim() !== "");
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let scopeNote = "";
  if (councilor !== "") {
    const own = pool.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (own.length > 0) {
      pool = own;
      scopeNote = `（只計${councilor}議員的 ${own.length} 筆）`;
    }
  }
  const ranked = rankCouncilTopics(pool);
  if (ranked.length === 0) return null;
  const dayOf = record => typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
    ? record.event_date.slice(0, 10) : null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, matches }) => {
    const latest = matches.reduce((max, record) => {
      const day = dayOf(record);
      return day !== null && (max === null || day > max) ? day : max;
    }, null);
    return `${term} ${matches.length} 筆${latest === null ? "" : `（最近 ${latest}）`}`;
  });
  const top = shown[0];
  let basis = top.matches[0], basisDay = dayOf(basis);
  for (const record of top.matches.slice(1)) {
    const day = dayOf(record);
    if (day !== null && (basisDay === null || day > basisDay)) {
      basis = record;
      basisDay = day;
    }
  }
  const title = clip120(basis.title.trim());
  const basisText = basisDay === null
    ? `最常見的「${top.term}」依據：「${title}」（日期未標示）。`
    : `最常見的「${top.term}」最近一筆依據：${basisDay}「${title}」。`;
  const text = WRITTEN_TOPIC_PREFIX + scopeNote + items.join("、")
    + (ranked.length > 3 ? `等 ${ranked.length} 個詞` : "") + "。" + basisText + WRITTEN_TOPIC_NOTE;
  const record_ids = [...new Set(pool.filter(record => shown.some(entry => councilTopicLabels(record.title).includes(entry.term)))
    .map(record => record.id))];
  return { text, record_ids };
}

export const BILL_REVIEW_DATES_PREFIX = "臺中市議案官方資料未附日期，";
export const BILL_REVIEW_DATES_NOTE = "日期取自本站收錄、含警察局問答的同會期審查議案議事錄，不是逐案審查日；請以各紀錄官方連結確認。";
export const BILL_SESSION_DATES_NOTE = "日期取自本站收錄、含警察局問答的同會期其他議事錄（市政總質詢、業務質詢等），只代表會期內的開會日，不是議案審查日；請以各紀錄官方連結確認。";

export function txgBillReviewSession(records) {
  if (!Array.isArray(records)) return null;
  const groups = new Map();
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.source_id !== "N-COUNCIL-TXG" || record.kind !== "bill"
      || (typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date))
      || typeof record.case_number !== "string") continue;
    const match = record.case_number.match(/^第\s*(\d+)\s*屆\s*第\s*(\d+)\s*次\s*(定期會|臨時會)/);
    if (!match) continue;
    const session = `第${match[1]}屆第${match[2]}次${match[3]}`;
    if (!groups.has(session)) groups.set(session, []);
    groups.get(session).push(record.id);
  }
  let target = null;
  for (const [session, record_ids] of groups) {
    if (target === null || record_ids.length > target.record_ids.length) target = { session, record_ids };
  }
  return target;
}

export function councilBillReviewDatesSentence(target, rows, options = {}) {
  if (target === null || typeof target !== "object" || typeof target.session !== "string"
    || !Array.isArray(target.record_ids) || !Array.isArray(rows)) return null;
  const idsByDay = new Map();
  for (const row of rows) {
    if (row === null || typeof row !== "object" || !Number.isSafeInteger(row.id)
      || typeof row.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue;
    if (!idsByDay.has(row.day) || row.id < idsByDay.get(row.day)) idsByDay.set(row.day, row.id);
  }
  const dates = [...idsByDay.keys()].sort();
  if (!dates.length) return null;
  const first = dates[0], last = dates[dates.length - 1], days = dates.length;
  const range = days >= 2 ? `${first} 至 ${last}（共 ${days} 個會議日）` : first;
  const text = options?.fallback === true
    ? `${BILL_REVIEW_DATES_PREFIX}本頁 ${target.record_ids.length} 筆${target.session}議案所屬會期未見本站收錄的「各委員會審查議案」議事錄；同會期其他質詢議事錄日期為 ${range}。${BILL_SESSION_DATES_NOTE}`
    : `${BILL_REVIEW_DATES_PREFIX}本頁 ${target.record_ids.length} 筆${target.session}議案可參考同會期審查場次：本站收錄的「各委員會審查議案」議事錄日期為 ${range}。${BILL_REVIEW_DATES_NOTE}`;
  return { text, record_ids: [...new Set([...target.record_ids, idsByDay.get(first), idsByDay.get(last)])] };
}

// Council_qa titles look like "王明哲議員問警察局：…"; the question text is the part
// after the first "：" so the generic word 警察 in the prefix is not counted.
const questionOf = record => {
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const colon = title.indexOf("：");
  return colon === -1 ? title : title.slice(colon + 1);
};

export function councilQaTopicSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa");
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  let pool = qa, scopeNote = "", scopedByCouncilor = false;
  if (councilor !== "") {
    const own = qa.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (own.length > 0) {
      pool = own;
      scopeNote = `（只計${councilor}議員的 ${own.length} 筆）`;
      scopedByCouncilor = true;
    }
  }
  let ranked = rankCouncilTopics(pool);
  if (meetingType !== "") {
    const typed = pool.filter(record => typeof record.case_number === "string" && record.case_number.includes(meetingType));
    const typedRanked = rankCouncilTopics(typed);
    if (typedRanked.length > 0) {
      pool = typed;
      ranked = typedRanked;
      scopeNote = scopedByCouncilor
        ? `（只計${councilor}議員、案號含「${meetingType}」的 ${typed.length} 筆）`
        : `（只計案號含「${meetingType}」的 ${typed.length} 筆）`;
    }
  }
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
  const top = shown[0];
  let basis = null, basisDay = null;
  for (const record of top.matches) {
    const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    if (day !== null && (basisDay === null || day > basisDay)) {
      basis = record;
      basisDay = day;
    }
  }
  if (basis === null) basis = top.matches[0];
  const basisTitle = clip120(basis.title.trim());
  const hasOutcome = typeof basis.outcome === "string" && basis.outcome.trim() !== "";
  const who = typeof basis.authority === "string" && basis.authority.trim() !== ""
    ? basis.authority.trim() : "警察局";
  const reply = hasOutcome ? clip120(basis.outcome.trim()) : "";
  const basisText = basisDay === null
    ? `最常見的「${top.term}」依據：「${basisTitle}」（日期未標示）${hasOutcome ? `，${who}答「${reply}」` : ""}。`
    : `最常見的「${top.term}」最近一筆依據：${basisDay}「${basisTitle}」${hasOutcome ? `，${who}答「${reply}」` : ""}。`;
  const text = "依本頁質詢問答排序，議員較常問警察局的警政詞：" + scopeNote + items.join("、")
    + (ranked.length > 3 ? `等 ${ranked.length} 個詞` : "") + "。" + basisText + FORECAST_NOTE;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id)) continue;
    if (shownTerms.some(term => councilTopicLabels(record.title).includes(term))) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export function councilQaCouncilorSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.proposer === "string" && record.proposer.trim() !== "");
  if (qa.length === 0) return null;
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let pool = qa;
  let scopedByCouncilor = false;
  let scopedByType = false;
  if (councilor !== "") {
    const own = qa.filter(record => record.proposer.includes(councilor));
    if (own.length > 0) {
      pool = own;
      scopedByCouncilor = true;
    }
  }
  if (meetingType !== "") {
    const typed = pool.filter(record =>
      typeof record.case_number === "string" && record.case_number.includes(meetingType));
    if (typed.length > 0) {
      pool = typed;
      scopedByType = true;
    }
  }
  const scopeNote = scopedByCouncilor
    ? scopedByType
      ? `（只計${councilor}議員、案號含「${meetingType}」的 ${pool.length} 筆）`
      : `（只計${councilor}議員的 ${pool.length} 筆）`
    : scopedByType
      ? `（只計案號含「${meetingType}」的 ${pool.length} 筆）`
      : "";
  const groups = new Map();
  pool.forEach((record, index) => {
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
  const text = "依本頁質詢問答，提問議員與質詢日期：" + scopeNote + items.join("、")
    + (ranked.length > 5 ? `等 ${ranked.length} 位議員` : "") + "。" + COUNCILOR_NOTE;
  const shownNames = new Set(shown.map(group => group.name));
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !shownNames.has(record.proposer.trim())) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

const clip40 = value => {
  const chars = Array.from(value);
  return chars.length > 40 ? chars.slice(0, 40).join("") + "…" : value;
};

const clip120 = value => {
  const chars = Array.from(value);
  return chars.length > 120 ? chars.slice(0, 120).join("") + "…" : value;
};

export function councilQaAnswerTimelineSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.outcome === "string" && record.outcome.trim() !== ""
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let pool = qa;
  let byCouncilor = false;
  if (councilor !== "") {
    const own = qa.filter(record =>
      typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (new Set(own.map(record => record.event_date.slice(0, 10))).size >= 2) {
      pool = own;
      byCouncilor = true;
    }
  }
  let scoped = false;
  if (meetingType !== "") {
    const typed = pool.filter(record =>
      typeof record.case_number === "string" && record.case_number.includes(meetingType));
    if (new Set(typed.map(record => record.event_date.slice(0, 10))).size >= 2) {
      pool = typed;
      scoped = true;
    }
  }
  if (new Set(pool.map(record => record.event_date.slice(0, 10))).size < 2) return null;
  const sorted = [...pool].sort((a, b) => {
    const aDay = a.event_date.slice(0, 10), bDay = b.event_date.slice(0, 10);
    return aDay < bDay ? -1 : aDay > bDay ? 1 : 0;
  });
  const n = sorted.length;
  const item = record => {
    const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
      ? `${record.proposer.trim()}議員問，` : "";
    const who = typeof record.authority === "string" && record.authority.trim() !== ""
      ? record.authority.trim() : "警察局";
    return `${record.event_date.slice(0, 10)} ${asker}${who}答「${clip120(record.outcome.trim())}」`;
  };
  const shown = n <= 4 ? sorted : [...sorted.slice(0, 2), ...sorted.slice(-2)];
  const text = (byCouncilor
    ? (scoped
      ? `警察局答復時間軸（依日期由舊到新，只計${councilor}議員、案號含「${meetingType}」的 ${n} 筆）：`
      : `警察局答復時間軸（依日期由舊到新，只計${councilor}議員的 ${n} 筆）：`)
    : (scoped
      ? `警察局答復時間軸（依日期由舊到新，只計案號含「${meetingType}」的 ${n} 筆）：`
      : `警察局答復時間軸（依日期由舊到新，共 ${n} 筆）：`))
    + (n <= 4 ? shown.map(item).join("；")
      : sorted.slice(0, 2).map(item).join("；") + `；…中間另有 ${n - 4} 筆…；` + sorted.slice(-2).map(item).join("；"))
    + "。" + TIMELINE_NOTE;
  return { text, record_ids: shown.map(record => record.id) };
}

export const TERM_ANSWER_PREFIX = "各屆警察局答復比較（依屆別由舊到新）：";
export const TERM_ANSWER_NOTE = "只依本頁質詢問答的會期屆別分組、列出各屆最新一筆答復摘錄，本站不判斷說法是否改變；請以各紀錄官方連結查證原文。";

export function councilQaTermAnswerSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const eligible = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.outcome === "string" && record.outcome.trim() !== ""
    && typeof record.case_number === "string");
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const groupByTerm = list => {
    const map = new Map();
    for (const record of list) {
      const match = record.case_number.trim().match(/^第\s*(\d+)\s*屆/);
      if (!match) continue;
      const term = Number.parseInt(match[1]);
      if (!map.has(term)) map.set(term, []);
      map.get(term).push(record);
    }
    return map;
  };
  let pool = eligible;
  let byCouncilor = false;
  let scopeNote = "";
  if (councilor !== "") {
    const own = pool.filter(record =>
      typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (groupByTerm(own).size >= 1) {
      pool = own;
      byCouncilor = true;
    }
  }
  let groups = groupByTerm(pool);
  if (byCouncilor) {
    let n = 0;
    for (const list of groups.values()) n += list.length;
    scopeNote = `（只計${councilor}議員的 ${n} 筆）`;
  }
  if (meetingType !== "") {
    const typedGroups = groupByTerm(pool.filter(record => record.case_number.includes(meetingType)));
    if (typedGroups.size >= 2) {
      let n = 0;
      for (const list of typedGroups.values()) n += list.length;
      groups = typedGroups;
      scopeNote = byCouncilor
        ? `（只計${councilor}議員、案號含「${meetingType}」的 ${n} 筆）`
        : `（只計案號含「${meetingType}」的 ${n} 筆）`;
    }
  }
  if (groups.size === 0) return null;
  const terms = [...groups.keys()].sort((a, b) => a - b);
  const dayOf = record => typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
    ? record.event_date.slice(0, 10) : null;
  const items = [];
  const record_ids = [];
  for (const term of terms) {
    const group = groups.get(term);
    let latest = null, latestDay = null;
    for (const record of group) {
      const day = dayOf(record);
      if (day !== null && (latestDay === null || day > latestDay)) {
        latest = record;
        latestDay = day;
      }
    }
    if (latest === null) latest = group[0];
    const asker = typeof latest.proposer === "string" && latest.proposer.trim() !== ""
      ? `${latest.proposer.trim()}議員問，` : "";
    const who = typeof latest.authority === "string" && latest.authority.trim() !== ""
      ? latest.authority.trim() : "警察局";
    items.push(`第${term}屆 ${group.length} 筆，最新一筆 ${latestDay ?? "日期未標示"} ${asker}${who}答「${clip120(latest.outcome.trim())}」`);
    record_ids.push(latest.id);
  }
  const text = TERM_ANSWER_PREFIX + scopeNote + items.join("；") + "。"
    + (terms.length === 1
      ? (byCouncilor
        ? `本頁${councilor}議員的質詢問答只涵蓋第${terms[0]}屆，查不到其他屆的答復可比較。`
        : `本頁質詢問答只涵蓋第${terms[0]}屆，查不到其他屆的答復可比較。`)
      : "")
    + TERM_ANSWER_NOTE;
  return { text, record_ids };
}

export function councilQaRepeatSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.proposer === "string" && record.proposer.trim() !== ""
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const rankRepeats = pool => {
    const groups = new Map();
    pool.forEach((record, index) => {
      const name = record.proposer.trim();
      councilTopicLabels(record.title).forEach(term => {
        const termIndex = COUNCIL_TOPIC_LABELS.indexOf(term);
        const key = JSON.stringify([name, term]);
        let group = groups.get(key);
        if (!group) {
          group = { name, term, termIndex, dates: new Set(), firstIndex: index };
          groups.set(key, group);
        }
        group.dates.add(record.event_date.slice(0, 10));
      });
    });
    return [...groups.values()]
      .filter(group => group.dates.size >= 2)
      .map(group => ({ ...group, dates: [...group.dates].sort().reverse() }))
      .sort((a, b) =>
        b.dates.length - a.dates.length
        || (a.dates[0] < b.dates[0] ? 1 : a.dates[0] > b.dates[0] ? -1 : 0)
        || a.termIndex - b.termIndex
        || a.firstIndex - b.firstIndex);
  };
  let base = qa, scopedByCouncilor = false, scopeNote = "";
  if (councilor !== "") {
    const own = qa.filter(record => record.proposer.includes(councilor));
    if (rankRepeats(own).length > 0) {
      base = own;
      scopedByCouncilor = true;
      scopeNote = `（只計${councilor}議員的 ${own.length} 筆）`;
    }
  }
  let pool = base, ranked = rankRepeats(base);
  if (meetingType !== "") {
    const typed = base.filter(record =>
      typeof record.case_number === "string" && record.case_number.includes(meetingType));
    const typedRanked = rankRepeats(typed);
    if (typedRanked.length > 0) {
      pool = typed;
      ranked = typedRanked;
      scopeNote = scopedByCouncilor
        ? `（只計${councilor}議員、案號含「${meetingType}」的 ${typed.length} 筆）`
        : `（只計案號含「${meetingType}」的 ${typed.length} 筆）`;
    }
  }
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(group =>
    `${group.name}問「${group.term}」${group.dates.length} 次（${group.dates.slice(0, 3).join("、")}${group.dates.length > 3 ? `等 ${group.dates.length} 個日期` : ""}）`);
  const text = REPEAT_PREFIX + scopeNote + items.join("、")
    + (ranked.length > 3 ? `等 ${ranked.length} 組` : "") + "。" + REPEAT_NOTE;
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id)) continue;
    const name = record.proposer.trim();
    const labels = councilTopicLabels(record.title);
    if (shown.some(group => group.name === name && labels.includes(group.term))) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export function councilQaFollowupReaskSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const qa = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.proposer === "string" && record.proposer.trim() !== ""
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  let commitments = qa
    .map(record => {
      const classified = classifyTracked(record.outcome, [...FOLLOWUP_PHRASES, ...IMPROVEMENT_PLEDGE_PHRASES]);
      if (classified === null || classified.kind !== "future") return null;
      return {
        record,
        name: record.proposer.trim(),
        day: record.event_date.slice(0, 10),
        phrases: classified.phrases,
        terms: councilTopicLabels(record.title),
      };
    })
    .filter(entry => entry !== null)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  if (commitments.length === 0) return null;
  let scopeText = "";
  if (councilor !== "") {
    const own = commitments.filter(c => c.name.includes(councilor));
    if (own.length > 0) {
      commitments = own;
      scopeText = `只計${councilor}議員，`;
    }
  }
  const comparable = commitments.filter(entry => entry.terms.length > 0);
  const unrecognized = commitments.length - comparable.length;
  const pairs = comparable.map(commitment => {
    const later = qa.filter(candidate =>
      candidate.proposer.trim() === commitment.name
      && candidate.event_date.slice(0, 10) > commitment.day
      && commitment.terms.some(term => councilTopicLabels(candidate.title).includes(term)));
    return {
      commitment,
      later,
      laterDates: [...new Set(later.map(record => record.event_date.slice(0, 10)))].sort(),
      shared: commitment.terms.filter(term => later.some(record => councilTopicLabels(record.title).includes(term))),
    };
  }).filter(pair => pair.later.length > 0);
  if (pairs.length === 0) {
    if (comparable.length === 0) return {
      text: REASK_PREFIX + scopeText + `本頁 ${commitments.length} 筆含承諾用語的答復，質詢摘錄沒有可辨識的警政主題，無法判斷同一議員是否再追問。` + REASK_NOTE,
      record_ids: commitments.slice(0, 3).map(commitment => commitment.record.id),
    };
    return {
      text: REASK_PREFIX + scopeText + `本頁 ${comparable.length} 筆含承諾用語的答復，查不到同一議員之後再問同一警政詞的紀錄。`
        + (unrecognized ? `另有 ${unrecognized} 筆承諾的質詢摘錄沒有可辨識的警政主題，無法判斷是否再追問。` : "") + REASK_NOTE,
      record_ids: comparable.slice(0, 3).map(commitment => commitment.record.id),
    };
  }
  const shown = pairs.slice(0, 3);
  const items = shown.map(({ commitment, laterDates, shared }) =>
    `${commitment.name}議員 ${commitment.day} 獲答「${clip120(commitment.record.outcome.trim())}」（承諾用語：${commitment.phrases.join("、")}），之後 ${laterDates.slice(0, 3).join("、")}${laterDates.length > 3 ? `等 ${laterDates.length} 個日期` : ""} 再問「${shared.join("、")}」`);
  const text = REASK_PREFIX + scopeText + items.join("；") + (pairs.length > 3 ? `等 ${pairs.length} 筆承諾` : "") + "。" + REASK_NOTE;
  const seen = new Set();
  const record_ids = [];
  for (const { commitment, later } of shown) {
    for (const record of [commitment.record, ...later]) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export function councilQaAnswerFiguresSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const entries = [];
  for (const record of records) {
    if (record === null || typeof record !== "object"
      || !Number.isSafeInteger(record.id) || record.kind !== "council_qa"
      || typeof record.outcome !== "string" || record.outcome.trim() === "") continue;
    const compact = record.outcome.replace(/\s+/g, "");
    const seen = new Set();
    const figures = [];
    for (const match of compact.matchAll(/[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/g)) {
      if (seen.has(match[0])) continue;
      seen.add(match[0]);
      figures.push(match[0]);
      if (figures.length >= 4) break;
    }
    if (figures.length === 0) continue;
    const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    entries.push({ record, figures, day });
  }
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  let pool = entries;
  let scopeText = "";
  let byCouncilor = false;
  if (councilor !== "") {
    const own = entries.filter(entry =>
      typeof entry.record.proposer === "string" && entry.record.proposer.includes(councilor));
    if (own.length > 0) {
      pool = own;
      byCouncilor = true;
      scopeText = `只計${councilor}議員的紀錄，`;
    }
  }
  if (meetingType !== "") {
    const typed = pool.filter(entry =>
      typeof entry.record.case_number === "string" && entry.record.case_number.includes(meetingType));
    if (typed.length > 0) {
      pool = typed;
      scopeText = byCouncilor ? `只計${councilor}議員、案號含「${meetingType}」的紀錄，` : `只計案號含「${meetingType}」的紀錄，`;
    }
  }
  if (pool.length === 0) return null;
  const ranked = [...pool].sort((a, b) => {
    if (a.day === null && b.day === null) return 0;
    if (a.day === null) return 1;
    if (b.day === null) return -1;
    return a.day < b.day ? 1 : a.day > b.day ? -1 : 0;
  });
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ record, figures, day }) => {
    const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
      ? `${record.proposer.trim()}議員問，` : "";
    const who = typeof record.authority === "string" && record.authority.trim() !== ""
      ? record.authority.trim() : "警察局";
    return `${day ?? "日期未標示"} ${asker}${who}答復提到「${figures.join("」「")}」`;
  });
  const text = `${COUNCIL_QA_FIGURES_PREFIX}（${scopeText}共 ${pool.length} 筆答復，依日期由新到舊列前 ${shown.length} 筆）：`
    + items.join("；") + "。" + FIGURES_NOTE;
  return { text, record_ids: shown.map(entry => entry.record.id) };
}

const UNCLEAR_COMMIT_PHRASES = ["會後提供", "會後補充", "書面資料", "書面答復", "書面回復", "專案報告"];
const ANSWER_FIGURE_RE = /[0-9０-９]+(?:[.,，][0-9０-９]+)*(?:年底|年度|個月|年|月底|月|日|名|人|件|處|支|座|輛|部|萬|億|元|%|％)/;

export function councilQaUnclearReplySentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object"
      || !Number.isSafeInteger(record.id) || record.kind !== "council_qa"
      || typeof record.outcome !== "string" || record.outcome.trim() === "") continue;
    const compact = record.outcome.replace(/\s+/g, "");
    const phrases = UNCLEAR_REPLY_PHRASES.filter(phrase => compact.includes(phrase));
    if (phrases.length === 0 || ANSWER_FIGURE_RE.test(compact)
      || UNCLEAR_COMMIT_PHRASES.some(phrase => compact.includes(phrase))) continue;
    const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    eligible.push({ record, phrases, day });
  }
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  let pool = eligible;
  let scopeText = "";
  let byCouncilor = false;
  if (councilor !== "") {
    const own = eligible.filter(entry => typeof entry.record.proposer === "string" && entry.record.proposer.includes(councilor));
    if (own.length > 0) {
      pool = own;
      byCouncilor = true;
      scopeText = `只計${councilor}議員的紀錄，`;
    }
  }
  if (meetingType !== "") {
    const typed = pool.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(meetingType));
    if (typed.length > 0) {
      pool = typed;
      scopeText = byCouncilor ? `只計${councilor}議員、案號含「${meetingType}」的紀錄，` : `只計案號含「${meetingType}」的紀錄，`;
    }
  }
  if (pool.length === 0) return null;
  const ranked = [...pool].sort((a, b) => {
    if (a.day === null && b.day === null) return 0;
    if (a.day === null) return 1;
    if (b.day === null) return -1;
    return a.day < b.day ? 1 : a.day > b.day ? -1 : 0;
  });
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ record, phrases, day }) => {
    const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
      ? `${record.proposer.trim()}議員` : "議員";
    const question = clip40(questionOf(record)) || "（無標題）";
    const who = typeof record.authority === "string" && record.authority.trim() !== ""
      ? record.authority.trim() : "警察局";
    return `${day ?? "日期未標示"} ${asker}問「${question}」，${who}答「${clip120(record.outcome.trim())}」（用語：${phrases.join("、")}）`;
  });
  const text = `${UNCLEAR_REPLY_PREFIX}的質詢問答 ${pool.length} 筆（${scopeText}依日期由新到舊列前 ${shown.length} 筆，未標示日期者排在後面）：${items.join("；")}。${UNCLEAR_REPLY_NOTE}`;
  return { text, record_ids: shown.map(entry => entry.record.id) };
}

export function councilQaImprovementPledgeSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const kept = [];
  for (const record of records) {
    if (record === null || typeof record !== "object"
      || !Number.isSafeInteger(record.id) || record.kind !== "council_qa"
      || typeof record.outcome !== "string" || record.outcome.trim() === "") continue;
    const classified = classifyCommitment(record.outcome, IMPROVEMENT_PLEDGE_PHRASES);
    if (classified === null) continue;
    const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    kept.push({ record, phrases: classified.phrases, kind: classified.kind, day });
  }
  const meetingType = typeof options?.meetingType === "string" ? options.meetingType.trim() : "";
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let base = kept;
  let scopedCouncilor = false;
  if (councilor !== "") {
    const own = kept.filter(entry => typeof entry.record.proposer === "string" && entry.record.proposer.includes(councilor));
    if (own.length > 0) {
      base = own;
      scopedCouncilor = true;
    }
  }
  let scoped = base;
  let scopeText = scopedCouncilor ? `只計${councilor}議員，` : "";
  if (meetingType !== "") {
    const typed = base.filter(entry => typeof entry.record.case_number === "string" && entry.record.case_number.includes(meetingType));
    if (typed.length > 0) {
      scoped = typed;
      scopeText = scopedCouncilor
        ? `只計${councilor}議員、案號含「${meetingType}」的紀錄，`
        : `只計案號含「${meetingType}」的紀錄，`;
    }
  }
  const pledged = scoped.filter(entry => entry.kind === "future");
  if (pledged.length === 0) return null;
  const ranked = [...pledged].sort((a, b) => {
    if (a.day === null && b.day === null) return 0;
    if (a.day === null) return 1;
    if (b.day === null) return -1;
    return a.day < b.day ? 1 : a.day > b.day ? -1 : 0;
  });
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ record, phrases, day }) => {
    const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
      ? `${record.proposer.trim()}議員問，` : "";
    const who = typeof record.authority === "string" && record.authority.trim() !== ""
      ? record.authority.trim() : "警察局";
    return `${day ?? "日期未標示"} ${asker}${who}答「${clip120(record.outcome.trim())}」（承諾用語：${phrases.join("、")}）`;
  });
  const text = `${IMPROVEMENT_PLEDGE_PREFIX}的質詢問答 ${pledged.length} 筆（${scopeText}依日期由新到舊列前 ${shown.length} 筆，未標示日期者排在後面）：${items.join("；")}。${IMPROVEMENT_PLEDGE_NOTE}`;
  return { text, record_ids: shown.map(entry => entry.record.id) };
}

export const LATEST_DAY_PREFIX = "最近一次質詢日的質詢問答";
export const LATEST_DAY_NOTE = "只依本頁質詢問答的日期判斷最近一次，不代表議會全部會議；請以各紀錄官方連結查證原文。";

const latestDayMeetingLabel = sameDay => {
  const labels = [];
  for (const record of sameDay) {
    if (typeof record.case_number !== "string") continue;
    const label = record.case_number.trim();
    if (label === "" || labels.includes(label)) continue;
    labels.push(label);
  }
  if (labels.length === 0) return "";
  if (labels.length <= 2) return `（${labels.map(clip40).join("、")}）`;
  return `（${labels.slice(0, 2).map(clip40).join("、")}等 ${labels.length} 種場次）`;
};

export function meetingTypeFromQuestion(question) {
  if (typeof question !== "string") return null;
  const compact = question.replace(/\s+/g, "");
  if (compact.includes("業務質詢")) return "業務質詢";
  if (compact.includes("總質詢")) return "總質詢";
  if (compact.includes("工作報告")) return "工作報告";
  if (compact.includes("審查") && ["議案", "審查會", "委員會"].some(keyword => compact.includes(keyword))) return "審查議案";
  if (compact.includes("書面質詢")) return "書面質詢";
  return null;
}

const latestDayPool = (eligible, meetingType) => {
  if (typeof meetingType === "string" && meetingType.trim() !== "") {
    const typed = eligible.filter(record =>
      typeof record.case_number === "string" && record.case_number.includes(meetingType.trim()));
    if (typed.length > 0) return typed;
  }
  return eligible;
};

export function councilQaLatestDaySentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let eligible = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  if (eligible.length === 0) return null;
  let scoped = false;
  if (councilor !== "") {
    const own = eligible.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (own.length > 0) {
      eligible = own;
      scoped = true;
    }
  }
  eligible = latestDayPool(eligible, options?.meetingType);
  const latestDay = eligible.reduce((max, record) => {
    const day = record.event_date.slice(0, 10);
    return day > max ? day : max;
  }, eligible[0].event_date.slice(0, 10));
  const sameDay = eligible.filter(record => record.event_date.slice(0, 10) === latestDay);
  const shown = sameDay.slice(0, 3);
  const items = shown.map(record => {
    const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
      ? `${record.proposer.trim()}議員` : "議員";
    const question = clip40(questionOf(record)) || "（無標題）";
    let item = `${asker}問「${question}」`;
    if (typeof record.outcome === "string" && record.outcome.trim() !== "") {
      const who = typeof record.authority === "string" && record.authority.trim() !== ""
        ? record.authority.trim() : "警察局";
      item += `，${who}答「${clip120(record.outcome.trim())}」`;
    }
    const classified = classifyCommitment(record.outcome, FOLLOWUP_PHRASES);
    if (classified !== null && classified.kind === "future") item += `（承諾用語：${classified.phrases.join("、")}）`;
    return item;
  });
  const text = `${LATEST_DAY_PREFIX}${scoped ? `（只計${councilor}議員）` : ""}：${latestDay}${latestDayMeetingLabel(sameDay) || " "}共 ${sameDay.length} 筆${sameDay.length > 3 ? "（列前 3 筆）" : ""}：${items.join("；")}。${LATEST_DAY_NOTE}`;
  return { text, record_ids: shown.map(record => record.id) };
}

export const LATEST_FOLLOWUP_PREFIX = "最近一次質詢日的會後追蹤承諾：";
export const LATEST_FOLLOWUP_NOTE = "只依本頁質詢問答的日期判斷最近一次，不代表議會全部會議；會後是否已提供資料不在本站公開資料內，查不到；請以各紀錄官方連結查證原文。";

export function asksLatestFollowup(question) {
  if (typeof question !== "string") return false;
  const compact = question.replace(/\s+/g, "");
  return councilQaIntentPrefix(question) === "答復中含會後追蹤承諾"
    && /最近一次|最近一場|上一次|上次/.test(compact);
}

export function councilQaLatestDayFollowupSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  let eligible = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  if (eligible.length === 0) return null;
  let scoped = false;
  if (councilor !== "") {
    const own = eligible.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (own.length > 0) {
      eligible = own;
      scoped = true;
    }
  }
  eligible = latestDayPool(eligible, options?.meetingType);
  const latestDay = eligible.reduce((max, record) => {
    const day = record.event_date.slice(0, 10);
    return day > max ? day : max;
  }, eligible[0].event_date.slice(0, 10));
  const sameDay = eligible.filter(record => record.event_date.slice(0, 10) === latestDay);
  const classifieds = sameDay
    .filter(record => typeof record.outcome === "string" && record.outcome.trim() !== "")
    .map(record => ({ record, classified: classifyTracked(record.outcome, FOLLOWUP_PHRASES) }))
    .filter(entry => entry.classified !== null);
  const excludedNote = excludedCommitmentNote(
    classifieds.filter(entry => entry.classified.kind === "done").length,
    classifieds.filter(entry => entry.classified.kind === "unclear").length);
  const pledged = classifieds
    .filter(entry => entry.classified.kind === "future")
    .map(entry => ({ record: entry.record, phrases: entry.classified.phrases }));
  if (pledged.length > 0) {
    const shown = pledged.slice(0, 3);
    const items = shown.map(({ record, phrases }) => {
      const asker = typeof record.proposer === "string" && record.proposer.trim() !== ""
        ? `${record.proposer.trim()}議員` : "議員";
      const who = typeof record.authority === "string" && record.authority.trim() !== ""
        ? record.authority.trim() : "警察局";
      return `${asker}問「${clip40(questionOf(record)) || "（無標題）"}」，${who}答「${clip120(record.outcome.trim())}」（承諾用語：${phrases.join("、")}）`;
    });
    const text = `${LATEST_FOLLOWUP_PREFIX}${scoped ? `只計${councilor}議員，` : ""}${latestDay}${latestDayMeetingLabel(sameDay) || " "}共 ${sameDay.length} 筆質詢問答，其中 ${pledged.length} 筆答復含承諾用語${pledged.length > 3 ? "（列前 3 筆）" : ""}：${items.join("；")}。${excludedNote}${LATEST_FOLLOWUP_NOTE}`;
    return { text, record_ids: shown.map(entry => entry.record.id) };
  }
  const text = `${LATEST_FOLLOWUP_PREFIX}${scoped ? `只計${councilor}議員，` : ""}${latestDay}${latestDayMeetingLabel(sameDay) || " "}共 ${sameDay.length} 筆質詢問答，${excludedNote === "" ? "答復都沒有會後提供、書面資料等承諾用語。" : "沒有尚待追蹤的承諾。"}${excludedNote}${LATEST_FOLLOWUP_NOTE}`;
  return { text, record_ids: sameDay.slice(0, 3).map(record => record.id) };
}

export const TERM_GROWTH_PREFIX = "警政詞筆數前後比較：";
export const TERM_GROWTH_NOTE = "只比對本頁紀錄標題（質詢問答取提問摘錄）中的警政詞，本頁筆數有限，不代表議會全部質詢的趨勢；請以各紀錄官方連結查證原文。";

export function asksTermGrowth(question) {
  if (typeof question !== "string") return false;
  const text = question.replace(/\s+/g, "");
  return /增加|增多|變多|成長|上升/.test(text) && /最多|趨勢|數量|次數|筆數/.test(text);
}

export function councilTermGrowthSentence(records) {
  if (!Array.isArray(records)) return null;
  const dated = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id)
    && typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date));
  const sorted = dated.map((record, order) => ({ record, order }))
    .sort((a, b) => {
      const aDay = a.record.event_date.slice(0, 10), bDay = b.record.event_date.slice(0, 10);
      return aDay < bDay ? -1 : aDay > bDay ? 1 : a.order - b.order;
    })
    .map(entry => entry.record);
  const n = sorted.length;
  if (n < 4) return null;
  const older = sorted.slice(0, Math.floor(n / 2));
  const recent = sorted.slice(Math.floor(n / 2));
  const matchText = record => record.kind === "council_qa"
    ? questionOf(record)
    : (typeof record.title === "string" ? record.title.trim() : "");
  const olderTexts = older.map(matchText);
  const recentTexts = recent.map(matchText);
  const ranked = POLICE_SUBTOPIC_TERMS
    .map((term, index) => ({
      term,
      index,
      olderCount: olderTexts.filter(text => text.includes(term)).length,
      recentCount: recentTexts.filter(text => text.includes(term)).length,
    }))
    .map(entry => ({ ...entry, growth: entry.recentCount - entry.olderCount }))
    .filter(entry => entry.growth > 0)
    .sort((a, b) => b.growth - a.growth || b.recentCount - a.recentCount || a.index - b.index);
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, olderCount, recentCount, growth }) =>
    `${term} ${olderCount}→${recentCount} 筆（+${growth}）`);
  const text = TERM_GROWTH_PREFIX
    + `本頁有日期的 ${n} 筆紀錄分成較舊 ${older.length} 筆（至 ${older[older.length - 1].event_date.slice(0, 10)}）與較新 ${recent.length} 筆（${recent[0].event_date.slice(0, 10)} 起），標題出現次數增加最多的警政詞：`
    + items.join("、")
    + (ranked.length > 3 ? `等 ${ranked.length} 個詞` : "")
    + "。" + TERM_GROWTH_NOTE;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of recent) {
    if (seen.has(record.id)) continue;
    if (shownTerms.some(term => matchText(record).includes(term))) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export function councilCrossCityTermSentence(records) {
  if (!Array.isArray(records)) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)) continue;
    if (typeof record.jurisdiction !== "string") continue;
    const city = record.jurisdiction.trim();
    if (!CROSS_CITY_JURISDICTIONS.includes(city)) continue;
    eligible.push({
      record,
      city,
      matchText: record.kind === "council_qa"
        ? questionOf(record)
        : (typeof record.title === "string" ? record.title.trim() : ""),
    });
  }
  const cityCounts = new Map();
  for (const { city, matchText } of eligible) {
    POLICE_SUBTOPIC_TERMS.forEach((term, index) => {
      if (!matchText.includes(term)) return;
      let counts = cityCounts.get(city);
      if (!counts) {
        counts = new Map();
        cityCounts.set(city, counts);
      }
      const entry = counts.get(term) ?? { count: 0, index };
      entry.count++;
      counts.set(term, entry);
    });
  }
  const cities = CROSS_CITY_JURISDICTIONS.filter(city => cityCounts.has(city));
  if (cities.length < 2) return null;
  const rankedByCity = new Map();
  for (const city of cities) {
    rankedByCity.set(city, [...cityCounts.get(city).entries()]
      .map(([term, entry]) => ({ term, count: entry.count, index: entry.index }))
      .sort((a, b) => b.count - a.count || a.index - b.index));
  }
  const cityItems = cities.map(city => {
    const ranked = rankedByCity.get(city);
    return `${city} ${ranked.slice(0, 3).map(({ term, count }) => `${term} ${count} 筆`).join("、")}`
      + (ranked.length > 3 ? `等 ${ranked.length} 個詞` : "");
  }).join("；");
  const shared = [];
  POLICE_SUBTOPIC_TERMS.forEach((term, index) => {
    const termCities = cities.filter(city => cityCounts.get(city).has(term));
    if (termCities.length >= 2) shared.push({ term, index, cities: termCities });
  });
  shared.sort((a, b) => b.cities.length - a.cities.length || a.index - b.index);
  const sharedText = shared.length === 0
    ? "本頁沒有同一個警政詞出現在兩個以上城市。"
    : `多市都出現的警政詞：${shared.slice(0, 3).map(({ term, cities: termCities }) => `${term}（${termCities.join("、")}）`).join("、")}${shared.length > 3 ? `等 ${shared.length} 個詞` : ""}。`;
  const text = CROSS_CITY_PREFIX + cityItems + "。" + sharedText + CROSS_CITY_NOTE;
  const shownCityTerms = new Map(cities.map(city =>
    [city, new Set(rankedByCity.get(city).slice(0, 3).map(entry => entry.term))]));
  const shownSharedTerms = new Set(shared.slice(0, 3).map(entry => entry.term));
  const seen = new Set();
  const record_ids = [];
  for (const { record, city, matchText } of eligible) {
    if (seen.has(record.id)) continue;
    const own = shownCityTerms.get(city);
    const hit = (own !== undefined && [...own].some(term => matchText.includes(term)))
      || [...shownSharedTerms].some(term => matchText.includes(term));
    if (hit) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export const COUNCIL_QA_SENTENCE_PREFIXES = Object.freeze([
  "質詢問答（依日期由新到舊）：",
  "答復中含會後追蹤承諾",
  "依本頁質詢問答，提問議員與質詢日期：",
  "依本頁質詢問答排序，議員較常問警察局的警政詞：",
  "警察局答復時間軸",
  REPEAT_PREFIX,
  "決議送市府研究辦理的議案",
]);

export function prioritizeCouncilQaSentences(sentences) {
  if (!Array.isArray(sentences) || sentences.length <= 1) return sentences;
  const matched = [];
  const rest = [];
  for (let index = 1; index < sentences.length; index++) {
    const sentence = sentences[index];
    const rank = sentence !== null && typeof sentence === "object" && typeof sentence.text === "string"
      ? COUNCIL_QA_SENTENCE_PREFIXES.findIndex(prefix => sentence.text.startsWith(prefix))
      : -1;
    if (rank === -1) rest.push(sentence);
    else matched.push({ rank, sentence });
  }
  matched.sort((a, b) => a.rank - b.rank);
  return [sentences[0], ...matched.map(entry => entry.sentence), ...rest];
}

function intentPrefixOf(text) {
  if (/再追問|再問|又問/.test(text)) return REASK_PREFIX;
  if (/重複|連續|每次|多次|一再|屢次|反覆/.test(text)) return REPEAT_PREFIX;
  if (/議案/.test(text) && /研究辦理|送市府/.test(text)) return BILL_REFERRAL_PREFIX;
  if (/明確|具體|含糊|模糊|籠統/.test(text) && /答|回應|回覆|回復|說明/.test(text)) return UNCLEAR_REPLY_PREFIX;
  if (/改善|加強|改進/.test(text) && /會後|補資料|補充資料|結案|辦結|列管|追蹤/.test(text)
    && !/最近一次|最近一場|最新一次|最新一場|最後一次|上一次|上次/.test(text)) return "答復中含會後追蹤承諾";
  if (/改善|加強|改進/.test(text)) return IMPROVEMENT_PLEDGE_PREFIX;
  if (/追蹤|承諾|會後|列管|結案|辦結|研究辦理/.test(text)) return "答復中含會後追蹤承諾";
  if (/最近一次|最近一場|最新一次|最新一場|最後一次|上一次|上次/.test(text)) return LATEST_DAY_PREFIX;
  if (/六都|各市|跨市|同時都/.test(text)) return CROSS_CITY_PREFIX;
  if (/可能被問|會被問|可能會問|預測|下次|下一?個?會期|可能會?被/.test(text)) return "依本頁質詢問答排序，議員較常問警察局的警政詞：";
  if (/(?:兩|各|歷|跨)屆|屆別/.test(text) || (/變化|改變/.test(text) && /答/.test(text))) return TERM_ANSWER_PREFIX;
  if (/一致|前後|改口/.test(text)) return "警察局答復時間軸";
  if (/數字|時程|進度/.test(text)) return COUNCIL_QA_FIGURES_PREFIX;
  if (/哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/.test(text)) return "依本頁質詢問答，提問議員與質詢日期：";
  if (/最常問|較常問|最常質詢|較常質詢|常被問|問最多|最多人問/.test(text) && !/怎麼答|如何答|答復|答覆|回答|回應|回覆|回復/.test(text)) return "依本頁質詢問答排序，議員較常問警察局的警政詞：";
  if (/問過|質詢過/.test(text) && /什麼|哪些|哪幾|哪方面/.test(text)) return "質詢問答（依日期由新到舊）：";
  if (/問過|質詢過/.test(text)) return "依本頁質詢問答，提問議員與質詢日期：";
  if (/怎麼答|如何答|怎麼說明|如何說明|答復|答覆|回答|回應|回覆|回復|怎麼回(?!事)|如何回/.test(text)) return "質詢問答（依日期由新到舊）：";
  return null;
}

export function councilQaIntentPrefix(question) {
  if (typeof question !== "string") return null;
  const text = question.replace(/\s+/g, "");
  const segments = text.split("；");
  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i];
    if (segment === "") continue;
    const prefix = intentPrefixOf(segment);
    if (prefix !== null) return prefix;
  }
  return intentPrefixOf(text);
}

export function promoteCouncilQaIntentSentence(sentences, question) {
  if (!Array.isArray(sentences) || sentences.length <= 1) return sentences;
  const prefix = councilQaIntentPrefix(question);
  if (prefix === null) return sentences;
  let index = -1;
  for (let i = 1; i < sentences.length; i++) {
    const sentence = sentences[i];
    if (sentence !== null && typeof sentence === "object" && typeof sentence.text === "string"
      && sentence.text.startsWith(prefix)) {
      index = i;
      break;
    }
  }
  if (index <= 1) return sentences;
  return [sentences[0], sentences[index], ...sentences.slice(1, index), ...sentences.slice(index + 1)];
}

export function asksLatestMeeting(question) {
  if (typeof question !== "string") return false;
  const text = question.replace(/\s+/g, "");
  return /最近一次|最近一場|最新一次|最新一場|最後一次|上一次|上次/.test(text);
}

// Catalog meeting-type narrowing: questions about 業務質詢 or 部門質詢 map to
// the Kaohsiung catalog's 警消衛環 label even without that literal term.
export function catalogMeetingKeywords(compact) {
  if (typeof compact !== "string") return [];
  const keywords = ["警消衛環", "總質詢"].filter(keyword => compact.includes(keyword));
  if (/業務質詢|部門質詢/.test(compact) && !keywords.includes("警消衛環")) keywords.push("警消衛環");
  return keywords;
}

// 業務質詢 and 分組審查 meetings share the same Kaohsiung case_number, so
// questions about 業務質詢/部門質詢 must skip transcripts titled 審查 — unless
// filtering would leave no transcript at all.
export function withoutReviewMeetings(records, question) {
  if (!Array.isArray(records) || typeof question !== "string") return records;
  if (!/業務質詢|部門質詢/.test(question.replace(/\s+/g, ""))) return records;
  const filtered = records.filter(record => {
    if (record === null || typeof record !== "object" || record.kind !== "council_transcript"
      || typeof record.title !== "string") return true;
    if (record.title.includes("審查")) return false;
    const cut = record.title.indexOf("--");
    const tail = cut === -1 ? record.title : record.title.slice(cut + 2);
    return !tail.includes("讀會") || tail.includes("質詢");
  });
  if (!filtered.some(record => record !== null && typeof record === "object"
    && record.kind === "council_transcript")) return records;
  return filtered;
}

export function councilCatalogSpeakerSentence(records, question) {
  if (!Array.isArray(records)) return null;
  records = withoutReviewMeetings(records, question);
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "council_transcript" && record.kind !== "council_written_interpellation") continue;
    if (typeof record.proposer !== "string" || record.proposer.trim() === "") continue;
    const seen = new Set();
    const names = [];
    for (const part of record.proposer.trim().split(/[、，,]/)) {
      const name = part.trim();
      if (name === "" || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
    if (names.length === 0) continue;
    eligible.push({ record, names });
  }
  if (eligible.length === 0) return null;
  const groups = new Map();
  let order = 0;
  eligible.forEach(({ record, names }) => {
    const day = typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date)
      ? record.event_date.slice(0, 10) : null;
    for (const name of names) {
      let group = groups.get(name);
      if (!group) {
        group = { name, count: 0, dates: new Set(), order: order++ };
        groups.set(name, group);
      }
      group.count++;
      if (day !== null) group.dates.add(day);
    }
  });
  const ranked = [...groups.values()]
    .map(group => ({ name: group.name, count: group.count, order: group.order,
      dates: [...group.dates].sort().reverse() }))
    .sort((a, b) => {
      if (a.count !== b.count) return b.count - a.count;
      const aNewest = a.dates.length ? a.dates[0] : null;
      const bNewest = b.dates.length ? b.dates[0] : null;
      if (aNewest !== null && bNewest !== null && aNewest !== bNewest) return aNewest < bNewest ? 1 : -1;
      if ((aNewest === null) !== (bNewest === null)) return aNewest === null ? 1 : -1;
      return a.order - b.order;
    });
  const shown = ranked.slice(0, 5);
  const items = shown.map(group => group.dates.length === 0
    ? `${group.name} ${group.count} 筆（日期未標示）`
    : `${group.name} ${group.count} 筆（${group.dates.slice(0, 3).join("、")}${group.dates.length > 3 ? `等 ${group.dates.length} 個日期` : ""}）`);
  let latestEntry = null, latestDay = null;
  for (const entry of eligible) {
    const date = entry.record.event_date;
    if (typeof date !== "string" || !DATE_PREFIX.test(date)) continue;
    const day = date.slice(0, 10);
    if (latestDay === null || day > latestDay) {
      latestEntry = entry;
      latestDay = day;
    }
  }
  const sameDay = latestEntry === null ? [] : eligible.filter(entry => {
    const date = entry.record.event_date;
    return typeof date === "string" && DATE_PREFIX.test(date) && date.slice(0, 10) === latestDay;
  });
  let latestPart = latestEntry === null ? ""
    : `日期最新的一筆是 ${latestDay}「${clip40(typeof latestEntry.record.title === "string" && latestEntry.record.title.trim() !== "" ? latestEntry.record.title.trim() : "（無標題）")}」，列名議員：${latestEntry.names.join("、")}。`;
  if (sameDay.length >= 2) {
    const seenNames = new Set();
    const dayNames = [];
    for (const entry of sameDay) {
      for (const name of entry.names) {
        if (seenNames.has(name)) continue;
        seenNames.add(name);
        dayNames.push(name);
      }
    }
    const first = sameDay[0].record;
    const firstTitle = clip40(typeof first.title === "string" && first.title.trim() !== "" ? first.title.trim() : "（無標題）");
    latestPart = `日期最新的是 ${latestDay} 共 ${sameDay.length} 筆紀錄（「${firstTitle}」等），當天列名議員：${dayNames.slice(0, 10).join("、")}${dayNames.length > 10 ? `等 ${dayNames.length} 位` : ""}。`;
  }
  const leadLatest = asksLatestMeeting(question) && latestPart !== "";
  const text = leadLatest
    ? `依本頁議會目錄紀錄（共 ${eligible.length} 筆），` + latestPart + `全部列名議員與日期：` + items.join("、")
      + (ranked.length > 5 ? `等 ${ranked.length} 位議員` : "") + "。" + CATALOG_COUNCILOR_NOTE
    : `依本頁議會目錄紀錄（共 ${eligible.length} 筆），列名議員與日期：` + items.join("、")
      + (ranked.length > 5 ? `等 ${ranked.length} 位議員` : "") + "。" + latestPart + CATALOG_COUNCILOR_NOTE;
  const shownNames = new Set(shown.map(group => group.name));
  const seen = new Set();
  const record_ids = [];
  if (leadLatest) {
    if (sameDay.length >= 2) {
      for (const entry of sameDay) {
        if (seen.has(entry.record.id)) continue;
        seen.add(entry.record.id);
        record_ids.push(entry.record.id);
      }
    } else {
      seen.add(latestEntry.record.id);
      record_ids.push(latestEntry.record.id);
    }
  }
  for (const { record, names } of eligible) {
    if (seen.has(record.id) || !names.some(name => shownNames.has(name))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  for (const entry of sameDay) {
    if (seen.has(entry.record.id)) continue;
    seen.add(entry.record.id);
    record_ids.push(entry.record.id);
  }
  return { text, record_ids };
}

export const CATALOG_EVERY_DATE_PREFIX = "依本頁議會目錄紀錄的日期，";

export function asksEveryMeeting(question) {
  if (typeof question !== "string") return false;
  return /每一?次|每一?場|場場|次次|都(?:會|有)?(?:發言|質詢|出席)/.test(question.replace(/\s+/g, ""));
}

export function councilCatalogEveryDateSentence(records, question) {
  if (!asksEveryMeeting(question) || !Array.isArray(records)) return null;
  records = withoutReviewMeetings(records, question);
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "council_transcript" && record.kind !== "council_written_interpellation") continue;
    if (typeof record.proposer !== "string" || record.proposer.trim() === "") continue;
    if (typeof record.event_date !== "string" || !DATE_PREFIX.test(record.event_date)) continue;
    const seen = new Set();
    const names = [];
    for (const part of record.proposer.trim().split(/[、，,]/)) {
      const name = part.trim();
      if (name === "" || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
    if (names.length === 0) continue;
    eligible.push({ record, names, day: record.event_date.slice(0, 10) });
  }
  const days = [...new Set(eligible.map(entry => entry.day))].sort();
  const n = days.length;
  if (n < 2) return null;
  const groups = new Map();
  let order = 0;
  for (const { names, day } of eligible) {
    for (const name of names) {
      let group = groups.get(name);
      if (!group) {
        group = { name, days: new Set(), order: order++ };
        groups.set(name, group);
      }
      group.days.add(day);
    }
  }
  const range = `${days[0]} 至 ${days[n - 1]}`;
  const every = [...groups.values()].filter(group => group.days.size === n).sort((a, b) => a.order - b.order);
  let shown;
  let text;
  if (every.length > 0) {
    shown = every.slice(0, 10).map(group => group.name);
    text = `${CATALOG_EVERY_DATE_PREFIX}共 ${n} 個日期（${range}），每個日期都列名的議員：${shown.join("、")}${every.length > 10 ? `等 ${every.length} 位` : ""}。` + CATALOG_COUNCILOR_NOTE;
  } else {
    const top = [...groups.values()]
      .map(group => ({ name: group.name, days: group.days.size, newest: [...group.days].sort().reverse()[0], order: group.order }))
      .sort((a, b) => b.days - a.days || (a.newest < b.newest ? 1 : a.newest > b.newest ? -1 : 0) || a.order - b.order)
      .slice(0, 3);
    shown = top.map(group => group.name);
    text = `${CATALOG_EVERY_DATE_PREFIX}共 ${n} 個日期（${range}），沒有議員在每個日期都列名；列名日期最多的是：${top.map(group => `${group.name}（${group.days} 個日期）`).join("、")}。` + CATALOG_COUNCILOR_NOTE;
  }
  const shownNames = new Set(shown);
  const seenIds = new Set();
  const record_ids = [];
  for (const { record, names } of eligible) {
    if (seenIds.has(record.id) || !names.some(name => shownNames.has(name))) continue;
    seenIds.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export const BILL_REFERRAL_PREFIX = "決議送市府研究辦理的議案";
export const BILL_REFERRAL_NOTE = "以上只比對議案審議結果中的「研究辦理」「送市府」用語；市府後續辦理情形與管考列管不在本站公開資料內，查不到是否已辦結；請以各紀錄官方連結查證原文。";
export const BILL_REFERRAL_KINDS = Object.freeze(["bill", "bill_gov", "bill_other"]);

export function asksLatestSession(question) {
  if (typeof question !== "string") return false;
  return /最近(一個?|一次)?會期|這一?個?會期|本次?會期/.test(question.replace(/\s+/g, ""));
}

export function councilBillReferralSentence(records, options = {}) {
  if (!Array.isArray(records)) return null;
  const eligible = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && BILL_REFERRAL_KINDS.includes(record.kind)
    && typeof record.outcome === "string"
    && (record.outcome.replace(/\s+/g, "").includes("研究辦理")
      || record.outcome.replace(/\s+/g, "").includes("送市府")));
  if (eligible.length === 0) return null;
  const isDated = record => typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date);
  const ordered = [
    ...eligible.filter(isDated).sort((a, b) => {
      const aDay = a.event_date.slice(0, 10), bDay = b.event_date.slice(0, 10);
      return aDay < bDay ? 1 : aDay > bDay ? -1 : 0;
    }),
    ...eligible.filter(record => !isDated(record)),
  ];
  const itemOf = record => {
    const jurisdiction = typeof record.jurisdiction === "string" ? record.jurisdiction.trim() : "";
    const title = typeof record.title === "string" && record.title.trim() !== ""
      ? clip120(record.title.trim()) : "（無標題）";
    const parts = [];
    if (isDated(record)) parts.push(record.event_date.slice(0, 10));
    if (typeof record.case_number === "string" && record.case_number.trim() !== "") {
      parts.push(`案號 ${record.case_number.trim()}`);
    }
    if (typeof record.proposer === "string" && record.proposer.trim() !== "") {
      const proposer = record.proposer.trim();
      const chars = Array.from(proposer);
      parts.push(`提案人 ${chars.length > 20 ? chars.slice(0, 20).join("") + "…" : proposer}`);
    }
    parts.push(`結果 ${clip120(record.outcome.trim())}`);
    return `${jurisdiction}「${title}」（${parts.join("，")}）`;
  };
  if (options?.latestSession === true) {
    const jurisdictions = new Set(eligible.map(record =>
      typeof record.jurisdiction === "string" ? record.jurisdiction.trim() : ""));
    if (jurisdictions.size <= 1) {
      const sessions = new Map();
      let newest = null;
      for (const record of eligible) {
        if (typeof record.case_number !== "string") continue;
        const match = record.case_number.match(/^第\s*(\d+)\s*屆\s*第\s*(\d+)\s*次\s*定期會/);
        if (!match) continue;
        const session = { term: Number.parseInt(match[1]), number: Number.parseInt(match[2]) };
        sessions.set(record, session);
        if (newest === null || session.term > newest.term
          || (session.term === newest.term && session.number > newest.number)) newest = session;
      }
      if (newest !== null) {
        const kept = ordered.filter(record => {
          const session = sessions.get(record);
          return session !== undefined && session.term === newest.term && session.number === newest.number;
        });
        const shown = kept.slice(0, 3);
        const items = shown.map(itemOf);
        const text = `${BILL_REFERRAL_PREFIX}（依本頁議案案號判斷最近一個會期：第${newest.term}屆第${newest.number}次定期會） ${kept.length} 筆（依日期由新到舊列前 ${shown.length} 筆，未標示日期者排在後面）：${items.join("；")}。${BILL_REFERRAL_NOTE}`;
        return { text, record_ids: shown.map(record => record.id) };
      }
    }
  }
  const shown = ordered.slice(0, 3);
  const items = shown.map(itemOf);
  const text = `${BILL_REFERRAL_PREFIX} ${eligible.length} 筆（依日期由新到舊列前 ${shown.length} 筆，未標示日期者排在後面）：${items.join("；")}。${BILL_REFERRAL_NOTE}`;
  return { text, record_ids: shown.map(record => record.id) };
}
