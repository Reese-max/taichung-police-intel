import { safeHttpsUrl } from "./public-query.js";

export const KIND_LABELS = Object.freeze({
  bill: "議會議案", bill_gov: "議會市府提案", bill_other: "議會其他議案", ly_bill: "立法院議案", ly_interp: "立法院質詢", council_transcript: "議會質詢紀錄",
  council_written_interpellation: "議員書面質詢", council_qa: "議會質詢問答", stats_bulletin: "警政統計通報",
  police_press_release: "警政署新聞稿", fraud_statistic: "打詐執行成效", police_law_order: "警政署法規命令", police_law_draft: "警政署法規草案預告", tender: "招標", award: "決標", dataset: "開放資料集", cib_case_news: "刑事局破案快訊", traffic_event: "即時路況事件",
  constitutional_judgment: "憲法法庭判決",
  constitutional_interpretation: "大法官解釋",
});

export function emptyResultHint(filters) {
  const f = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
  const q = typeof f.q === "string" ? f.q.trim() : "";
  const jurisdiction = typeof f.jurisdiction === "string" ? f.jurisdiction : "";
  const kind = typeof f.kind === "string" ? f.kind : "";
  const from = typeof f.from === "string" ? f.from : "";
  const to = typeof f.to === "string" ? f.to : "";
  const topic = typeof f.topic === "string" ? f.topic : "";

  let msg = "沒有符合條件的資料。";
  let hasHint = false;

  if ([...q].length >= 1 && [...q].length <= 2) {
    msg += "1–2 個字只比對標題，可改用 3 個字以上的關鍵字做全文比對。";
    hasHint = true;
  }

  if (jurisdiction) {
    msg += `目前只查「${jurisdiction}」，可改選「全部」再試。`;
    hasHint = true;
  }

  if (kind) {
    const label = Object.hasOwn(KIND_LABELS, kind) ? KIND_LABELS[kind] : kind;
    msg += `目前只查類型「${label}」，可改選「全部」再試。`;
    hasHint = true;
  }

  if (from || to) {
    msg += "目前有日期限制，可放寬或清除日期再試。";
    hasHint = true;
  }

  if (topic === "police") {
    msg += "已勾選「只看警政相關」（依標題判斷，可能漏列），可取消勾選再試。";
    hasHint = true;
  }

  if (!hasHint) {
    msg += "請換個關鍵字，或清除條件瀏覽已收錄的資料。";
  }

  return msg;
}

// Council names follow national-sources.v1.json; central filters follow the W8 API contract.
export const JURISDICTIONS = Object.freeze([
  "臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市", "基隆市", "新竹市",
  "嘉義市", "新竹縣", "苗栗縣", "彰化縣", "南投縣", "雲林縣", "嘉義縣", "屏東縣",
  "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣", "立法院", "全國",
]);

const FIELDS = "id source_id kind jurisdiction external_id title case_number event_date authority official_url provider_url license rights_class fetched_at proposer".split(" ");
const validCursor = value => value === null || (typeof value === "string" && value.length >= 1
  && value.length <= 256 && !/[^A-Za-z0-9_-]/.test(value));
const fail = code => { throw Object.assign(new Error(errorMessage(0, code)), { code }); };

const validExclusions = (values, count, length) => Array.isArray(values) && values.length >= 1 && values.length <= count
  && values.every(value => typeof value === "string" && value.trim() && !value.includes("\0") && [...value].length >= 2 && [...value].length <= length);

function validDistricts(names) {
  return Array.isArray(names) && names.length >= 1 && names.length <= 3
    && names.every(name => typeof name === "string" && /^[一-鿿]{1,3}區$/.test(name));
}

<<<<<<< HEAD
// Precinct condition names: every …分局 plus the six canonical non-precinct unit names
// (交通大隊、刑大等簡稱會在 gateway 端還原成這些全名)。
const VALID_PRECINCT_NAME = /^(?:[一-鿿]{2,7}分局|交通警察大隊|刑事警察大隊|保安警察大隊|婦幼警察隊|少年警察隊|捷運警察隊)$/;
=======
const validAnswerers = values => Array.isArray(values) && values.length >= 1 && values.length <= 10
  && values.every(value => typeof value === "string" && value.length <= 40 && value.includes("局長"));
>>>>>>> origin/main

export function buildSearchUrl(base, filters = {}, cursor = null) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters)) fail("INVALID_ARGUMENTS");
  let url;
  try { url = new URL(base); } catch { fail("INVALID_GATEWAY"); }
  if (url.username || url.password || url.search || url.hash
    || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) fail("INVALID_GATEWAY");
  url.pathname = `${url.pathname.replace(/\/+$/, "").replace(/\/query$/, "")}/national/search`;
  for (const key of ["q", "jurisdiction", "kind", "from", "to"]) {
    const raw = filters[key];
    if (raw == null || raw === "") continue;
    if (typeof raw !== "string") fail("INVALID_ARGUMENTS");
    const value = raw.trim();
    if (!value) continue;
    if (key === "from" || key === "to") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))
        || new Date(value).toISOString().slice(0, 10) !== value) fail("INVALID_ARGUMENTS");
    } else if (value.length > (key === "q" ? 1000 : 100) || value.includes("\0")) fail("INVALID_ARGUMENTS");
    url.searchParams.set(key, value);
  }
  if (filters.topic != null && filters.topic !== "") {
    if (typeof filters.topic !== "string") fail("INVALID_ARGUMENTS");
    const topic = filters.topic.trim();
    if (topic) {
      if (topic !== "police") fail("INVALID_ARGUMENTS");
      url.searchParams.set("topic", "police");
    }
  }
  if (filters.sort != null && filters.sort !== "") {
    if (typeof filters.sort !== "string") fail("INVALID_ARGUMENTS");
    // Exact value only: the gateway accepts sort=recent and nothing else, so do not normalize.
    if (filters.sort !== "recent") fail("INVALID_ARGUMENTS");
    url.searchParams.set("sort", "recent");
  }
  if (filters.scope != null && filters.scope !== "") {
    // Exact value only: the gateway accepts scope=council and nothing else, so do not normalize.
    if (filters.scope !== "council") fail("INVALID_ARGUMENTS");
    url.searchParams.set("scope", "council");
  }
  if (filters.council_type != null && filters.council_type !== "") {
    if (filters.scope !== "council" || !["bill", "interpellation"].includes(filters.council_type)) fail("INVALID_ARGUMENTS");
    url.searchParams.set("council_type", filters.council_type);
  }
  if (filters.meeting != null) {
    if (filters.scope !== "council" || !["general", "business"].includes(filters.meeting)) fail("INVALID_ARGUMENTS");
    url.searchParams.set("meeting", filters.meeting);
  }
  if (filters.districts != null) {
    if (filters.scope !== "council" || !validDistricts(filters.districts)) fail("INVALID_ARGUMENTS");
    for (const name of filters.districts) url.searchParams.append("district", name);
  }
  if (filters.precincts != null) {
    if (filters.scope !== "council" || !Array.isArray(filters.precincts)
      || filters.precincts.length < 1 || filters.precincts.length > 3
      || filters.precincts.some(name => typeof name !== "string" || !VALID_PRECINCT_NAME.test(name))) fail("INVALID_ARGUMENTS");
    for (const precinct of filters.precincts) url.searchParams.append("precinct", precinct);
  }
  if (filters.answerers != null) {
    if (filters.scope !== "council" || !validAnswerers(filters.answerers)) fail("INVALID_ARGUMENTS");
    for (const answerer of filters.answerers) url.searchParams.append("answerer", answerer);
  }
  for (const [field, param, count, length] of [["exclude", "exclude", 20, 12], ["exclude_proposers", "exclude_proposer", 5, 8]]) {
    if (filters[field] != null) {
      if (filters.scope !== "council" || !validExclusions(filters[field], count, length)) fail("INVALID_ARGUMENTS");
      for (const value of filters[field]) url.searchParams.append(param, value);
    }
  }
  if (filters.bureau != null) {
    // Exact value only: the gateway accepts bureau=police under scope=council and nothing else.
    if (filters.scope !== "council" || filters.bureau !== "police") fail("INVALID_ARGUMENTS");
    url.searchParams.set("bureau", "police");
  }
  if (filters.session != null) {
    // Exact value only: the gateway accepts one term-number-type session key under scope=council.
    if (filters.scope !== "council" || typeof filters.session !== "string" || !/^[1-9]\d?-[1-9]\d?-(regular|extra)$/.test(filters.session)) fail("INVALID_ARGUMENTS");
    url.searchParams.set("session", filters.session);
  }
  if (filters.region != null && filters.region !== "") {
    // Exact value only: the gateway accepts region=six and nothing else, so do not normalize.
    if (filters.region !== "six") fail("INVALID_ARGUMENTS");
    url.searchParams.set("region", "six");
  }
  if (url.searchParams.has("from") && url.searchParams.has("to")
    && url.searchParams.get("from") > url.searchParams.get("to")) fail("INVALID_ARGUMENTS");
  if (!validCursor(cursor)) fail("INVALID_ARGUMENTS");
  if (cursor !== null) url.searchParams.set("cursor", cursor);
  url.searchParams.set("limit", "20");
  return url.href;
}

export function buildAskUrl(base) {
  const url = new URL(buildSearchUrl(base));
  url.pathname = url.pathname.replace(/\/search$/, "/ask");
  url.search = "";
  return url.href;
}

export function buildAskBody(question, previousQuestions = []) {
  const text = typeof question === "string" ? question.trim() : "";
  const kept = (Array.isArray(previousQuestions) ? previousQuestions : [])
    .filter(q => typeof q === "string").map(q => q.trim()).filter(q => q && q.length <= 200 && !q.includes("\0")).slice(-3);
  return kept.length ? { question: text, history: kept.map(q => ({ question: q })) } : { question: text };
}

export function standaloneQuestionNote(question, standalone) {
  if (typeof standalone !== "string" || !standalone.trim()) return "";
  if (typeof question === "string" && question.trim() === standalone.trim()) return "";
  return `已理解為：「${standalone.trim()}」`;
}

export function buildFeedUrl(base, filters = {}) {
  const url = new URL(buildSearchUrl(base, filters));
  url.pathname = url.pathname.replace(/\/search$/, "/feed.xml");
  url.searchParams.delete("limit");
  return url.href;
}

export const NEWS_DASHBOARD_URL = "https://taiwan-intel-dashboard.pages.dev/";
export const UNIFIED_HOSTNAME = "police-knowledge.pages.dev";
export const UNIFIED_NEWS_PATH = "/news";

export function isUnifiedHost(hostname) {
  if (typeof hostname !== "string") return false;
  const lower = hostname.toLowerCase();
  return lower === UNIFIED_HOSTNAME || lower.endsWith("." + UNIFIED_HOSTNAME);
}

export function newsDashboardBase(hostname) {
  return isUnifiedHost(hostname) ? UNIFIED_NEWS_PATH : NEWS_DASHBOARD_URL;
}

export function newsDashboardHome(hostname = globalThis.location?.hostname) {
  return newsDashboardBase(hostname);
}

export function buildNewsDashboardUrl(keyword, hostname = globalThis.location?.hostname) {
  if (typeof keyword !== "string") return "";
  const value = keyword.trim();
  if (!value || value.length > 1000 || value.includes("\0")) return "";
  return `${newsDashboardBase(hostname)}#scope=domestic&q=${encodeURIComponent(value)}`;
}

export const ASK_ANSWER_SENTENCE_LIMIT = 1200;

export function validateAskAnswer(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if ((prototype !== Object.prototype && prototype !== null) || !Array.isArray(value.sentences)) return null;
  const sentences = value.sentences
    .filter(sentence => sentence && typeof sentence === "object" && !Array.isArray(sentence)
      && typeof sentence.text === "string" && sentence.text.trim().length > 0)
    .map(sentence => {
      const trimmed = sentence.text.trim();
      const points = Array.from(trimmed);
      return {
        text: points.length > ASK_ANSWER_SENTENCE_LIMIT
          ? points.slice(0, ASK_ANSWER_SENTENCE_LIMIT).join("") + "…"
          : trimmed,
        record_ids: Array.isArray(sentence.record_ids)
          ? sentence.record_ids.filter(id => Number.isSafeInteger(id) && id > 0).slice(0, 50)
          : [],
        ...(typeof sentence.source_text === "string" && sentence.source_text.trim() ? { source_text: sentence.source_text } : {}),
      };
    })
    .slice(0, 12);
  if (sentences.length === 0) return null;
  const as_of = typeof value.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.as_of) ? value.as_of : null;
  if (value.kind === "llm" || value.kind === "template") return { as_of, sentences, kind: value.kind };
  return { as_of, sentences };
}

export function answerKindLabel(kind) {
  if (kind === "llm") return "AI 整理（已逐句核對）";
  if (kind === "template") return "範本回答";
  return "";
}

export function validateAskResponse(json) {
  if (!json || !json.parser || typeof json.parser !== "object" || Array.isArray(json.parser)
    || !["llm", "rules"].includes(json.parser.kind)
    || (json.parser.model !== undefined && typeof json.parser.model !== "string")
    || (json.parser.fallback_reason !== undefined && typeof json.parser.fallback_reason !== "string")
    || !json.filters || typeof json.filters !== "object" || Array.isArray(json.filters)
    || Object.values(json.filters).some(value => typeof value !== "string")
    || typeof json.notice !== "string") fail("INVALID_RESPONSE");
  const data = validateNationalResponse({
    records: json.records,
    next_cursor: json.next_cursor ?? null,
    total: json.total,
    total_capped: json.total_capped,
  });
  const { records, next_cursor, ...total } = data;
  for (let i = 0; i < records.length; i++) {
    if (records[i].kind === "council_qa" && typeof json.records[i].outcome === "string") {
      records[i].outcome = json.records[i].outcome;
    }
  }
  const result = { parser: json.parser, filters: json.filters, records, notice: json.notice, next_cursor, ...total, answer: validateAskAnswer(json.answer),
<<<<<<< HEAD
    paging: { ...(json.scope === "council" ? { scope: "council", ...(["bill", "interpellation"].includes(json.council_type) ? { council_type: json.council_type } : {}), ...(["general", "business"].includes(json.meeting) ? { meeting: json.meeting } : {}), ...(typeof json.session === "string" && /^[1-9]\d?-[1-9]\d?-(regular|extra)$/.test(json.session) ? { session: json.session } : {}), ...(Array.isArray(json.precincts) && json.precincts.length >= 1 && json.precincts.length <= 3 && json.precincts.every(name => typeof name === "string" && VALID_PRECINCT_NAME.test(name)) ? { precincts: json.precincts } : {}), ...(validDistricts(json.districts) ? { districts: json.districts } : {}), ...(json.bureau === "police" ? { bureau: "police" } : {}) } : {}), ...(json.filters.region === "six" ? { region: "six" } : {}) } };
=======
    paging: { ...(json.scope === "council" ? { scope: "council", ...(["bill", "interpellation"].includes(json.council_type) ? { council_type: json.council_type } : {}), ...(["general", "business"].includes(json.meeting) ? { meeting: json.meeting } : {}), ...(typeof json.session === "string" && /^[1-9]\d?-[1-9]\d?-(regular|extra)$/.test(json.session) ? { session: json.session } : {}), ...(Array.isArray(json.precincts) && json.precincts.length >= 1 && json.precincts.length <= 3 && json.precincts.every(name => typeof name === "string" && /^[一-鿿]{2,7}分局$/.test(name)) ? { precincts: json.precincts } : {}), ...(validAnswerers(json.answerers) ? { answerers: [...json.answerers] } : {}), ...(validDistricts(json.districts) ? { districts: json.districts } : {}), ...(json.bureau === "police" ? { bureau: "police" } : {}) } : {}), ...(json.filters.region === "six" ? { region: "six" } : {}) } };
>>>>>>> origin/main
  if (json.scope === "council") {
    for (const [field, count, length] of [["exclude", 20, 12], ["exclude_proposers", 5, 8]]) {
      if (validExclusions(json[field], count, length)) result.paging[field] = [...json[field]];
    }
  }
  if (Array.isArray(json.jurisdictions) && json.jurisdictions.length >= 2 && json.jurisdictions.length <= 3
    && json.jurisdictions.every(name => typeof name === "string" && name.trim())) result.jurisdictions = json.jurisdictions;
  if (typeof json.standalone_question === "string") {
    const standalone = json.standalone_question.trim();
    if (standalone && standalone.length <= 200) result.standalone_question = standalone;
  }
  return result;
}

export function answerCitations(recordIds, records) {
  if (!Array.isArray(recordIds)) return [];
  const list = Array.isArray(records) ? records : [];
  const seen = new Set();
  const citations = [];
  for (const id of recordIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const record = list.find(row => row && row.id === id);
    const dateLabel = !record ? null
      : typeof record.event_date === "string" && record.event_date.trim() ? record.event_date.trim()
      : "官方未提供日期";
    citations.push({ id, dateLabel });
    if (citations.length >= 5) break;
  }
  return citations;
}

// Markers mirror workers/query-gateway/src/national-empty-hint.js; order is law, statistics, then the other notes.
export const UNCOVERED_SOURCE_LINKS = Object.freeze([
  Object.freeze({ marker: "本站目前還沒有收錄法規條文", label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" }),
  Object.freeze({ marker: "本站目前還沒有收錄法規條文", label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" }),
  Object.freeze({ marker: "本站目前還沒有收錄法規條文", label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" }),
  Object.freeze({ marker: "本站目前還沒有收錄警政統計數字", label: "警政統計（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/592" }),
  Object.freeze({ marker: "本站目前還沒有收錄警政統計數字", label: "警政統計通報（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218" }),
  Object.freeze({ marker: "本站目前沒有收錄法院判決", label: "司法院裁判書查詢系統", url: "https://judgment.judicial.gov.tw/FJUD/default.aspx" }),
  Object.freeze({ marker: "本站目前沒有收錄訴願決定書", label: "司法院裁判書查詢系統", url: "https://judgment.judicial.gov.tw/FJUD/default.aspx" }),
  Object.freeze({ marker: "本站目前沒有收錄監察院", label: "監察院", url: "https://www.cy.gov.tw/" }),
  Object.freeze({ marker: "本站目前沒有收錄個別交通違規罰單", label: "監理服務網", url: "https://www.mvdis.gov.tw/" }),
]);

export function uncoveredSourceLinks(sentences) {
  if (!Array.isArray(sentences)) return [];
  const texts = sentences
    .filter(sentence => sentence && typeof sentence === "object" && typeof sentence.text === "string")
    .map(sentence => sentence.text);
  const seen = new Set();
  return UNCOVERED_SOURCE_LINKS
    .filter(link => texts.some(text => text.includes(link.marker)))
    .map(({ label, url }) => ({ label, url }))
    .filter(link => {
      if (seen.has(link.url)) return false;
      seen.add(link.url);
      return true;
    });
}

export function validateNationalResponse(json) {
  if (!json || !Array.isArray(json.records) || !validCursor(json.next_cursor)) fail("INVALID_RESPONSE");
  const records = json.records.map(row => {
    if (!row || typeof row !== "object" || Array.isArray(row)
      || !Number.isSafeInteger(row.id) || row.id < 1) fail("INVALID_RESPONSE");
    const record = {};
    for (const key of FIELDS) {
      const value = row[key] ?? null;
      if (key === "official_url") record[key] = typeof value === "string" ? safeHttpsUrl(value) : null;
      else {
        if (key !== "id" && value !== null && typeof value !== "string") fail("INVALID_RESPONSE");
        record[key] = value;
      }
    }
    return record;
  });
  const total = Number.isSafeInteger(json.total) && json.total >= 0 && typeof json.total_capped === "boolean"
    ? { total: json.total, total_capped: json.total_capped } : {};
  return { records, next_cursor: json.next_cursor, ...total };
}

export function filtersFromQuery(search) {
  const empty = { q: "", jurisdiction: "", kind: "", from: "", to: "", topic: "", sort: "" };
  if (typeof search !== "string") return empty;
  let params;
  try { params = new URLSearchParams(search.replace(/^\?/, "")); } catch { return empty; }
  const get = key => {
    const value = params.get(key);
    return value === null ? "" : value.trim();
  };
  const q = get("q");
  const qValid = q.length >= 1 && q.length <= 1000 && !q.includes("\0") ? q : "";
  const jurisdiction = get("jurisdiction");
  const jurisdictionValid = JURISDICTIONS.includes(jurisdiction) ? jurisdiction : "";
  const kind = get("kind");
  const kindValid = Object.hasOwn(KIND_LABELS, kind) ? kind : "";
  const from = get("from");
  const to = get("to");
  const isValidDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const fromValid = isValidDate(from) ? from : "";
  const toValid = isValidDate(to) ? to : "";
  let fromFinal = fromValid;
  let toFinal = toValid;
  if (fromValid && toValid && fromValid > toValid) {
    fromFinal = "";
    toFinal = "";
  }
  const topic = get("topic") === "police" ? "police" : "";
  const sort = get("sort") === "recent" ? "recent" : "";
  return { q: qValid, jurisdiction: jurisdictionValid, kind: kindValid, from: fromFinal, to: toFinal, topic, sort };
}

export function buildAskPath(question) {
  if (typeof question !== "string") return "";
  const value = question.trim();
  if (!value || value.length > 200 || value.includes("\0")) return "";
  return `/national/?ask=${encodeURIComponent(value)}`;
}

export function buildChatPath(question) {
  if (typeof question !== "string") return "";
  const value = question.trim();
  if (!value || value.length > 200 || value.includes("\0")) return "";
  return `/national/ask/?q=${encodeURIComponent(value)}`;
}

export function askShareSearch(question) {
  if (typeof question !== "string") return "";
  const value = question.trim();
  if (!value || value.length > 200 || value.includes("\0")) return "";
  return `?ask=${encodeURIComponent(value)}`;
}

const SHARE_KEYS = ["q", "jurisdiction", "kind", "from", "to", "topic", "sort"];

export function filtersShareSearch(filters) {
  if (!filters || typeof filters !== "object") return "";
  const raw = SHARE_KEYS
    .filter(key => typeof filters[key] === "string")
    .map(key => `${key}=${encodeURIComponent(filters[key])}`)
    .join("&");
  const normalized = filtersFromQuery(`?${raw}`);
  const share = SHARE_KEYS
    .filter(key => normalized[key] !== "")
    .map(key => `${key}=${encodeURIComponent(normalized[key])}`)
    .join("&");
  return share ? `?${share}` : "";
}

export function questionFromQuery(search) {
  if (typeof search !== "string") return "";
  let params;
  try { params = new URLSearchParams(search.replace(/^\?/, "")); } catch { return ""; }
  const value = params.get("ask");
  if (value === null) return "";
  const question = value.trim();
  if (!question || question.length > 200 || question.includes("\0")) return "";
  return question;
}

export function wantsQuestionFocus(hash) {
  return hash === "#national-question";
}

export function errorMessage(status, code) {
  if (status === 503 || code === "NATIONAL_STORE_UNAVAILABLE") return "全國資料庫目前無法使用（可能尚未載入或今日額度已滿），請稍後再試";
  if (status === 429 || code === "RATE_LIMITED") return "查詢次數過多，請稍候再試。";
  if (status === 400 || code === "INVALID_ARGUMENTS") return "查詢條件不正確，請確認日期為 YYYY-MM-DD、起日不晚於迄日，以及關鍵字長度。";
  if (status === 404 || code === "NOT_FOUND") return "找不到這筆資料或查詢服務，請重新搜尋。";
  if (code === "TIMEOUT" || code === "TimeoutError") return "查詢逾時，請稍後再試。";
  if (code === "INVALID_RESPONSE") return "查詢回應格式無法驗證，請稍後再試。";
  if (code === "INVALID_GATEWAY") return "全國查詢服務網址設定不正確，請聯絡網站管理者。";
  if (code === "NETWORK_ERROR" || code === "TypeError") return "無法連線至全國查詢服務，請檢查網路後再試。";
  return "全國查詢服務發生錯誤，請稍後再試。";
}
