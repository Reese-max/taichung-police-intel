import { classifyCommitment } from "./national-commitment-kind.js";

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

const isDated = record => typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date);
const jurisdictionOf = record =>
  typeof record.jurisdiction === "string" && record.jurisdiction ? record.jurisdiction : "未標示轄區";

export const SIX_MUNICIPALITIES_LABEL = "六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）";
export const MAX_DISTRIBUTION_JURISDICTIONS = 12;

const DESCRIBED_KINDS = Object.freeze({ stats_bulletin: "警政統計通報", police_press_release: "警政署新聞稿", fraud_statistic: "打詐執行成效", police_law_order: "警政署法規命令", police_law_draft: "警政署法規草案預告", police_law: "內政部警政類法規", constitutional_judgment: "憲法法庭判決", constitutional_interpretation: "大法官解釋", cib_case_news: "刑事局破案快訊", dataset: "開放資料集" });

export function describeFilters(filters) {
  if (typeof filters !== "object" || filters === null) return "";
  const proto = Object.getPrototypeOf(filters);
  if (proto !== Object.prototype && proto !== null) return "";
  const parts = [];
  if (typeof filters.q === "string" && filters.q.trim()) {
    const q = filters.q.trim();
    parts.push(`關鍵字「${q.length > 50 ? q.slice(0, 50) : q}」`);
  }
  if (typeof filters.jurisdiction === "string" && filters.jurisdiction) {
    parts.push(`轄區 ${filters.jurisdiction}`);
  } else if (filters.region === "six") {
    parts.push(`轄區 ${SIX_MUNICIPALITIES_LABEL}`);
  } else {
    parts.push("轄區不限");
  }
  if (typeof filters.precinct === "string" && filters.precinct) {
    const units = filters.precinct.split("、");
    parts.push(units.every(name => name.endsWith("分局")) ? `分局「${filters.precinct}」` : `警察單位「${filters.precinct}」`);
  }
  if (typeof filters.answerer === "string" && filters.answerer) {
    parts.push(`答復人「${filters.answerer}」`);
  }
  if (typeof filters.district === "string" && filters.district) {
    parts.push(`行政區「${filters.district}」`);
  }
  const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const from = day(filters.from), to = day(filters.to);
  if (from && to) parts.push(`日期 ${from} 至 ${to}`);
  else if (from) parts.push(`日期 ${from} 起`);
  else if (to) parts.push(`日期至 ${to}`);
  if (typeof filters.kind === "string" && Object.hasOwn(DESCRIBED_KINDS, filters.kind)) {
    parts.push(`類型 ${DESCRIBED_KINDS[filters.kind]}`);
  }
  if (filters.topic === "police") parts.push("警政主題");
  if (filters.scope === "council") parts.push(filters.council_type === "interpellation" ? "僅限質詢類紀錄" : filters.council_type === "bill" ? "僅限議案類紀錄" : "僅限議案與質詢類紀錄");
  return "查詢條件：" + parts.join("、");
}

export const COUNCIL_INTERPELLATION_NOTE = "本頁結果沒有縣市議會質詢紀錄；本站的縣市議會質詢資料只涵蓋部分議會，其餘只有議案。";
export const COUNCIL_INTERPELLATION_KINDS = Object.freeze(["council_transcript", "council_written_interpellation", "council_qa"]);
export const COUNCIL_QA_NOTE = "各段引文摘自官方議事錄，全文請見各紀錄的官方連結。";
export const DATED_ONLY_NOTE = "日期範圍只能比對有標示日期的紀錄，沒有標示日期的紀錄不計入這個筆數。";

// The first 10 entries mirror FOLLOWUP_PHRASES in national/followup.py, in the same order; the rest are gateway-only delivery pledges.
export const FOLLOWUP_PHRASES = Object.freeze(["會後提供", "會後補充", "書面資料", "書面答復", "書面回復", "專案報告", "送市府研究", "研究辦理", "再向議員報告", "儘速改善", "會後再提供", "提供議員", "會後向議員報告", "會後說明", "補充資料", "另行提供"]);
export const FOLLOWUP_NOTE = "以上只比對答復摘錄中的承諾用語；市府後續書面答復與管考列管情形不在本站公開資料內，查不到是否已辦結。";

export function councilInterpellationFoundNote(count) {
  return `本頁含 ${count} 筆縣市議會質詢紀錄，內容請以官方原文為準。`;
}

export function khhCatalogNote(count) {
  return `本頁有 ${count} 筆高雄市議會質詢答復譯文稿只收目錄資料（日期、場次、議員與官方連結），本站不存譯文全文、也不摘錄答復內容；警察局如何答復請開各紀錄的官方連結查閱。`;
}

// Mirrors the `terms` array in national/police-terms.json, in the same order.
export const POLICE_SUBTOPIC_TERMS = Object.freeze([
  "警察", "警政", "警局", "警員", "員警", "警力", "警用", "警車", "義警", "派出所", "分駐所",
  "治安", "詐騙", "詐欺", "反詐", "毒品", "毒駕", "酒駕", "酒後駕車", "竊盜", "槍砲", "槍枝",
  "監視器", "錄影監視", "家暴", "家庭暴力", "性侵", "交通事故", "交通違規", "闖紅燈", "測速",
  "飆車", "拖吊", "刑案", "犯罪", "鑑識", "民防", "婦幼安全", "少年輔導",
]);

export function lySessionStart(caseNumber) {
  if (typeof caseNumber !== "string") return null;
  const match = /^第(\d+)屆第(\d+)會期/.exec(caseNumber);
  if (match === null) return null;
  const term = Number.parseInt(match[1], 10), period = Number.parseInt(match[2], 10);
  if (term < 7 || term > 20 || period < 1 || period > 8) return null;
  return { year: 2008 + (term - 7) * 4 + Math.floor((period - 1) / 2), month: period % 2 === 1 ? 2 : 9 };
}

// Term number of each council elected in the 2022-11 local elections; every term since 2014 starts on 12-25 and lasts 4 years.
export const COUNCIL_TERM_2022 = Object.freeze({ "臺北市": 14, "新北市": 4, "桃園市": 3, "臺中市": 4, "臺南市": 4, "高雄市": 4, "基隆市": 20, "新竹市": 11, "宜蘭縣": 20, "花蓮縣": 20 });

export function councilTermStart(jurisdiction, caseNumber) {
  if (typeof jurisdiction !== "string" || !Object.hasOwn(COUNCIL_TERM_2022, jurisdiction)) return null;
  if (typeof caseNumber !== "string") return null;
  const match = /^第(\d+)屆/.exec(caseNumber);
  if (match === null) return null;
  const term = Number.parseInt(match[1], 10);
  const year = 2022 - 4 * (COUNCIL_TERM_2022[jurisdiction] - term);
  if (year < 2014 || year > 2026) return null;
  return { year, month: 12 };
}

export function buildAskAnswer(records, options = {}) {
  const { total, total_capped, has_more, dropped_range, filters, jurisdiction_counts, outside_range_counts, asks_interpellation, source_synced, term_sorted, meeting_type } = options ?? {};
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const conditions = describeFilters(filters);
  const proto = typeof filters === "object" && filters !== null ? Object.getPrototypeOf(filters) : undefined;
  const lyOnly = (proto === Object.prototype || proto === null) && filters.jurisdiction === "立法院";
  const list = (Array.isArray(records) ? records : [])
    .filter(record => record !== null && typeof record === "object" && Number.isSafeInteger(record.id));
  const interpCount = list.reduce((count, record) =>
    count + (typeof record.kind === "string" && COUNCIL_INTERPELLATION_KINDS.includes(record.kind) ? 1 : 0), 0);
  const noteNeeded = asks_interpellation === true && !lyOnly;
  const note = !noteNeeded ? ""
    : interpCount > 0 ? councilInterpellationFoundNote(interpCount)
    : COUNCIL_INTERPELLATION_NOTE;
  if (list.length === 0) {
    return { as_of: null, sentences: [{ text: (conditions ? `${conditions}；查不到符合條件的紀錄。` : "查不到符合條件的紀錄。") + note, record_ids: [] }] };
  }

  const range = dropped_range !== null && typeof dropped_range === "object" && !Array.isArray(dropped_range) ? dropped_range : {};
  const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const from = day(range.from), to = day(range.to);
  const prefix = from && to ? `在 ${from} 至 ${to} 期間查不到符合條件的紀錄，以下改列不限日期的結果：`
    : from ? `在 ${from} 之後查不到符合條件的紀錄，以下改列不限日期的結果：`
    : to ? `在 ${to} 之前查不到符合條件的紀錄，以下改列不限日期的結果：` : "";

  const datedOnly = (proto === Object.prototype || proto === null)
    && (day(filters.from) !== null || day(filters.to) !== null)
    && prefix === "";

  const outcomeGroups = new Map();
  let outcomeCount = 0;
  for (const record of list) {
    if (record.kind === "council_qa") continue;
    const label = typeof record.outcome === "string" ? record.outcome.trim() : "";
    if (!label) continue;
    outcomeCount += 1;
    outcomeGroups.set(label, (outcomeGroups.get(label) ?? 0) + 1);
  }
  const clipOutcome = value => {
    const chars = Array.from(value);
    return chars.length > 20 ? `${chars.slice(0, 20).join("")}…` : value;
  };
  const outcomeRanked = [...outcomeGroups.entries()].sort((a, b) => b[1] - a[1]);
  const outcomeText = outcomeCount === 0 ? ""
    : `本頁有標示審議結果的 ${outcomeCount} 筆：${outcomeRanked.slice(0, 3).map(([label, count]) => `${clipOutcome(label)} ${count} 筆`).join("、")}${outcomeRanked.length > 3 ? `等 ${outcomeRanked.length} 種結果` : ""}。`;

  const subtopicHits = (proto === Object.prototype || proto === null) && filters.topic === "police"
    ? POLICE_SUBTOPIC_TERMS
        .map((term, index) => ({
          term,
          index,
          count: list.reduce((n, record) => {
            const title = typeof record.title === "string" ? record.title.trim() : "";
            return n + (title.includes(term) ? 1 : 0);
          }, 0),
        }))
        .filter(entry => entry.count > 0)
        .sort((a, b) => b.count - a.count || a.index - b.index)
    : [];
  const subtopicText = subtopicHits.length === 0 ? ""
    : `本頁紀錄標題涉及的警政詞：${subtopicHits.slice(0, 5).map(entry => `${entry.term} ${entry.count} 筆`).join("、")}${subtopicHits.length > 5 ? `等 ${subtopicHits.length} 個詞` : ""}（一筆可能涉及多個詞）。`;

  const sentences = [];
  sentences.push({
    text: prefix + (Number.isSafeInteger(total)
      ? `共找到 ${total}${total_capped === true ? "+" : ""} 筆符合條件的紀錄，本頁列出 ${list.length} 筆。`
      : has_more === true
        ? `本頁列出 ${list.length} 筆符合條件的紀錄，另有更多結果可載入，總數未計算。`
        : `本頁列出 ${list.length} 筆符合條件的紀錄。`) + outcomeText + subtopicText + (datedOnly ? DATED_ONLY_NOTE : "") + note,
    record_ids: list.map(record => record.id),
  });

  const counts = Array.isArray(jurisdiction_counts) && jurisdiction_counts.length > 0
    && jurisdiction_counts.every(entry => entry !== null && typeof entry === "object" && !Array.isArray(entry)
      && Number.isSafeInteger(entry.count) && entry.count >= 0
      && (typeof entry.jurisdiction === "string" || entry.jurisdiction === null))
    ? jurisdiction_counts.filter(entry => entry.count > 0)
    : null;
  if (counts && counts.length > 0) {
    const shown = counts.slice(0, MAX_DISTRIBUTION_JURISDICTIONS);
    const shownNames = new Set(shown.map(entry => entry.jurisdiction ? entry.jurisdiction : "未標示轄區"));
    sentences.push({
      text: `${conditions ? `${conditions}；` : ""}全部命中的轄區分布：${shown.map(entry => `${entry.jurisdiction ? entry.jurisdiction : "未標示轄區"} ${entry.count} 筆`).join("、")}${counts.length > MAX_DISTRIBUTION_JURISDICTIONS ? `等 ${counts.length} 個轄區` : ""}。`,
      record_ids: list.filter(record => shownNames.has(jurisdictionOf(record))).map(record => record.id),
    });
  } else {
    const groups = new Map();
    for (const record of list) {
      const name = jurisdictionOf(record);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(record.id);
    }
    const shown = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3);
    const shownNames = new Set(shown.map(([name]) => name));
    sentences.push({
      text: `${conditions ? `${conditions}；` : ""}本頁紀錄的轄區分布：${shown.map(([name, ids]) => `${name} ${ids.length} 筆`).join("、")}${groups.size > 3 ? `等 ${groups.size} 個轄區` : ""}。`,
      record_ids: list.filter(record => shownNames.has(jurisdictionOf(record))).map(record => record.id),
    });
  }

  const outside = (Array.isArray(outside_range_counts) ? outside_range_counts : [])
    .filter(entry => {
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return false;
      const proto = Object.getPrototypeOf(entry);
      return (proto === Object.prototype || proto === null)
        && typeof entry.jurisdiction === "string" && entry.jurisdiction
        && Number.isSafeInteger(entry.count) && entry.count > 0;
    });
  if (outside.length > 0) {
    const shown = outside.slice(0, 5).map(entry => `${entry.jurisdiction} ${entry.count} 筆`).join("、")
      + (outside.length > 5 ? `等 ${outside.length} 個轄區` : "");
    sentences.push({
      text: `不限日期時，另有 ${shown} 符合條件；這些紀錄未標示日期或日期不在查詢範圍內，未計入上面的筆數。`,
      record_ids: [],
    });
  }

  const describeParts = record => {
    const trimmed = typeof record.title === "string" ? record.title.trim() : "";
    let title = trimmed || "（無標題）";
    if (title.length > 40) title = `${title.slice(0, 40)}…`;
    const jurisdiction = typeof record.jurisdiction === "string" && record.jurisdiction ? record.jurisdiction : "";
    const clip = value => {
      const text = typeof value === "string" ? value.trim() : "";
      const chars = Array.from(text);
      return chars.length > 20 ? `${chars.slice(0, 20).join("")}…` : text;
    };
    const proposer = clip(record.proposer), outcome = clip(record.outcome);
    const parts = [];
    if (typeof record.case_number === "string" && record.case_number) {
      parts.push(`案號 ${record.case_number}`);
      if (record.jurisdiction === "立法院") {
        const session = lySessionStart(record.case_number);
        if (session !== null) parts.push(`會期始於 ${session.year} 年 ${session.month} 月`);
      } else {
        const term = councilTermStart(record.jurisdiction, record.case_number);
        if (term !== null) parts.push(`屆期始於 ${term.year} 年 ${term.month} 月`);
      }
    }
    if (proposer) {
      const label = typeof record.kind === "string" && COUNCIL_INTERPELLATION_KINDS.includes(record.kind)
        ? "議員" : "提案人";
      parts.push(`${label} ${proposer}`);
    }
    if (outcome) parts.push(`結果 ${outcome}`);
    return { jurisdiction, title, parts };
  };
  const describe = record => {
    const { jurisdiction, title, parts } = describeParts(record);
    return `${jurisdiction}「${title}」（${record.event_date.slice(0, 10)}${parts.length > 0 ? `，${parts.join("，")}` : ""}）`;
  };
  const describeUndated = record => {
    const { jurisdiction, title, parts } = describeParts(record);
    return `${jurisdiction}「${title}」${parts.length > 0 ? `（${parts.join("，")}）` : ""}`;
  };
  const dated = list.filter(record => isDated(record));
  const sorted = dated.slice()
    .sort((a, b) => b.event_date.slice(0, 10).localeCompare(a.event_date.slice(0, 10)));
  const top = sorted.slice(0, Math.min(3, dated.length));
  const k = top.length;
  const crossJurisdiction = (proto === Object.prototype || proto === null)
    && !(typeof filters.jurisdiction === "string" && filters.jurisdiction);
  const picks = [];
  if (crossJurisdiction) {
    const seen = new Set();
    for (const record of sorted) {
      const name = jurisdictionOf(record);
      if (seen.has(name)) continue;
      seen.add(name);
      if (picks.length < 3) picks.push(record);
    }
  }
  if (picks.length >= 2) {
    sentences.push({ text: `各轄區日期最新的一筆：${picks.map(describe).join("；")}。`, record_ids: picks.map(record => record.id) });
  } else if (k === 1) {
    sentences.push({ text: `日期最新的一筆是${describe(top[0])}。`, record_ids: [top[0].id] });
  } else if (k >= 2) {
    sentences.push({ text: `日期最新的 ${k} 筆：${top.map(describe).join("；")}。`, record_ids: top.map(record => record.id) });
  }
  if (k > 0) {
    const undated = list.filter(record => !isDated(record));
    if (undated.length > 0) {
      sentences.push({ text: `其中 ${undated.length} 筆沒有標示日期。`, record_ids: undated.map(record => record.id) });
    }
  } else {
    const first = list.slice(0, 3);
    sentences.push(term_sorted === true
      ? { text: `本頁紀錄都沒有標示日期，已依屆次與會期由新到舊排列；最前面 ${first.length} 筆：${first.map(describeUndated).join("；")}。請以官方連結確認時間。`, record_ids: first.map(record => record.id) }
      : { text: `本頁紀錄都沒有標示日期；本頁前 ${first.length} 筆：${first.map(describeUndated).join("；")}。請以官方連結確認時間。`, record_ids: first.map(record => record.id) });
  }

  const clip60 = value => {
    const chars = Array.from(value);
    return chars.length > 60 ? `${chars.slice(0, 60).join("")}…` : value;
  };
  const clip120 = value => {
    const chars = Array.from(value);
    return chars.length > 120 ? `${chars.slice(0, 120).join("")}…` : value;
  };
  const councilQaPool = list
    .filter(record => record.kind === "council_qa" && typeof record.outcome === "string" && record.outcome.trim());
  let councilQaScope = councilQaPool;
  let councilQaScopeNote = "";
  const own = councilor === "" ? [] : councilQaPool.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
  if (own.length > 0) {
    councilQaScope = own;
    councilQaScopeNote = `只計${councilor}議員的 ${own.length} 筆；`;
  }
  if (typeof meeting_type === "string" && meeting_type.trim() !== "") {
    const type = meeting_type.trim();
    const typed = councilQaScope.filter(record => typeof record.case_number === "string" && record.case_number.includes(type));
    if (typed.length > 0) {
      councilQaScope = typed;
      councilQaScopeNote = own.length > 0
        ? `只計${councilor}議員、案號含「${type}」的 ${typed.length} 筆；`
        : `只計案號含「${type}」的 ${typed.length} 筆；`;
    }
  }
  const councilQa = councilQaScope
    .slice()
    .sort((a, b) => {
      const aDated = isDated(a), bDated = isDated(b);
      if (aDated !== bDated) return aDated ? -1 : 1;
      if (!aDated) return 0;
      return b.event_date.slice(0, 10).localeCompare(a.event_date.slice(0, 10));
    })
    .slice(0, 3);
  if (councilQa.length > 0) {
    const items = councilQa.map(record => {
      const date = isDated(record) ? record.event_date.slice(0, 10) : "日期未標示";
      const trimmedTitle = typeof record.title === "string" ? record.title.trim() : "";
      const title = trimmedTitle || "（無標題）";
      const who = typeof record.authority === "string" && record.authority.trim() ? record.authority.trim() : "警察局";
      return `${date}「${clip60(title)}」，${who}答「${clip120(record.outcome.trim())}」`;
    });
    sentences.push({
      text: "質詢問答（依日期由新到舊）：" + councilQaScopeNote + items.join("；") + "。" + COUNCIL_QA_NOTE,
      record_ids: councilQa.map(record => record.id),
    });
  }

  const khhCatalog = list.filter(record => record.source_id === "N-COUNCIL-KHH-CAT");
  if (khhCatalog.length > 0) {
    sentences.push({ text: khhCatalogNote(khhCatalog.length), record_ids: khhCatalog.map(record => record.id) });
  }

  const matched = [];
  for (const record of list) {
    if (record.kind !== "council_qa") continue;
    if (typeof record.outcome !== "string" || !record.outcome.trim()) continue;
    const classified = classifyCommitment(record.outcome, FOLLOWUP_PHRASES);
    if (classified !== null) matched.push({ record, terms: classified.phrases, kind: classified.kind });
  }
  matched.sort((a, b) => {
    const aDated = isDated(a.record), bDated = isDated(b.record);
    if (aDated !== bDated) return aDated ? -1 : 1;
    if (!aDated) return 0;
    return b.record.event_date.slice(0, 10).localeCompare(a.record.event_date.slice(0, 10));
  });
  let followupScope = matched;
  let followupCouncilor = "";
  let followupType = "";
  if (councilor !== "") {
    const ownFollowups = matched.filter(({ record }) => typeof record.proposer === "string" && record.proposer.includes(councilor));
    if (ownFollowups.length > 0) {
      followupScope = ownFollowups;
      followupCouncilor = councilor;
    }
  }
  if (typeof meeting_type === "string" && meeting_type.trim() !== "") {
    const type = meeting_type.trim();
    const typed = followupScope.filter(({ record }) => typeof record.case_number === "string" && record.case_number.includes(type));
    if (typed.length > 0) {
      followupScope = typed;
      followupType = type;
    }
  }
  const pledged = followupScope.filter(entry => entry.kind === "future");
  if (pledged.length > 0) {
    const shown = pledged.slice(0, 3);
    const items = shown.map(({ record, terms }) => {
      const date = isDated(record) ? record.event_date.slice(0, 10) : "日期未標示";
      const asker = typeof record.proposer === "string" && record.proposer.trim() ? `${record.proposer.trim()}議員問，` : "";
      const who = typeof record.authority === "string" && record.authority.trim() ? record.authority.trim() : "警察局";
      return `${date} ${asker}${who}答「${clip120(record.outcome.trim())}」（承諾用語：${terms.join("、")}）`;
    });
    const scopeText = followupCouncilor && followupType
      ? `只計${followupCouncilor}議員、案號含「${followupType}」的紀錄，`
      : followupCouncilor
        ? `只計${followupCouncilor}議員的紀錄，`
        : followupType
          ? `只計案號含「${followupType}」的紀錄，`
          : "";
    sentences.push({
      text: `答復中含會後追蹤承諾的 ${pledged.length} 筆（${scopeText}依日期由新到舊列前 ${shown.length} 筆）：${items.join("；")}。${FOLLOWUP_NOTE}`,
      record_ids: shown.map(({ record }) => record.id),
    });
  }

  const synced = source_synced !== null && typeof source_synced === "object" && !Array.isArray(source_synced) ? source_synced : {};
  const days = list.map(record => {
    const fetched = typeof record.fetched_at === "string" && DATE_PREFIX.test(record.fetched_at) ? record.fetched_at.slice(0, 10) : null;
    const value = typeof record.source_id === "string" && Object.hasOwn(synced, record.source_id) ? synced[record.source_id] : null;
    const syncedDay = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
    return fetched && syncedDay ? (fetched > syncedDay ? fetched : syncedDay) : fetched || syncedDay;
  });
  const as_of = days.reduce((latest, day) => day && (latest === null || day > latest) ? day : latest, null);
  if (as_of !== null) {
    sentences.push({
      text: `這些紀錄最近一次同步於 ${as_of}（資料截至日期）。`,
      record_ids: list.filter((record, index) => days[index] === as_of).map(record => record.id),
    });
  }
  return { as_of, sentences };
}
