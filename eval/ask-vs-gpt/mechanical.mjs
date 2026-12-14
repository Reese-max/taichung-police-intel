const DAY_MS = 86400000;
const MONTH_NUM = { "一": 1, "1": 1, "二": 2, "兩": 2, "2": 2, "三": 3, "3": 3, "六": 6, "6": 6 };
const WEEK_NUM = { "一": 1, "1": 1, "二": 2, "兩": 2, "2": 2, "三": 3, "3": 3 };
const YEAR_NUM = { "一": 1, "1": 1, "二": 2, "兩": 2, "2": 2, "三": 3, "3": 3, "四": 4, "4": 4, "五": 5, "5": 5 };

function backDays(today, days) {
  return new Date(Date.parse(today + "T00:00:00Z") - days * DAY_MS).toISOString().slice(0, 10);
}

export function questionDateWindow(question, now) {
  if (typeof question !== "string") return null;
  const today = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  let m = question.match(/今年度|本年度|今年/);
  if (m) return { from: today.slice(0, 4) + "-01-01", to: today, phrase: m[0] };
  m = question.match(/去年度|去年/);
  if (m) return { from: (Number(today.slice(0, 4)) - 1) + "-01-01", to: (Number(today.slice(0, 4)) - 1) + "-12-31", phrase: m[0] };
  m = question.match(/上個月|上月/);
  if (m) {
    const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
    return { from: new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10),
      to: new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10), phrase: m[0] };
  }
  m = question.match(/本月|這個月/);
  if (m) return { from: today.slice(0, 7) + "-01", to: today, phrase: m[0] };
  m = question.match(/近半年|過去半年/);
  if (m) return { from: backDays(today, 183), to: today, phrase: m[0] };
  m = question.match(/(?:近|過去)(一|二|兩|三|六|1|2|3|6)個?月/);
  if (m) return { from: backDays(today, MONTH_NUM[m[1]] * 30), to: today, phrase: m[0] };
  m = question.match(/(?:近|過去)(一|二|兩|三|1|2|3)個?(?:週|周|星期|禮拜)/);
  if (m) return { from: backDays(today, WEEK_NUM[m[1]] * 7), to: today, phrase: m[0] };
  m = question.match(/(?:近|過去)(一|二|兩|三|四|五|1|2|3|4|5)年/);
  if (m) return { from: backDays(today, YEAR_NUM[m[1]] * 365), to: today, phrase: m[0] };
  m = question.match(/最近|近期/);
  if (m) return { from: backDays(today, 365), to: today, phrase: m[0] };
  return null;
}

function isGoodUrl(official_url) {
  if (typeof official_url !== "string" || !official_url.startsWith("https://")) return false;
  try {
    new URL(official_url);
    return true;
  } catch {
    return false;
  }
}

export function checkSiteRecords(records, window) {
  const list = Array.isArray(records) ? records : [];
  let missing_id = 0, bad_url = 0, in_window = 0, out_of_window = 0, undated = 0;
  for (const r of list) {
    if (!(Number.isSafeInteger(r.id) && r.id > 0)) missing_id += 1;
    if (!isGoodUrl(r.official_url)) bad_url += 1;
    if (window != null) {
      if (typeof r.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.event_date)) {
        const d = r.event_date.slice(0, 10);
        if (d >= window.from && d <= window.to) in_window += 1;
        else out_of_window += 1;
      } else {
        undated += 1;
      }
    }
  }
  const date_check = window == null
    ? "not_applicable"
    : list.length === 0
      ? "no_records"
      : out_of_window === 0 && undated === 0 ? "pass" : "fail";
  return { cited: list.length, missing_id, bad_url, in_window, out_of_window, undated, date_check, fabricated: missing_id > 0 || bad_url > 0 };
}

const GPT_URL_RE = /https?:\/\/[^\s<>"'`()\[\]{}，。、；：！？「」『』（）【】]+/g;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

export function extractGptLinks(text) {
  if (typeof text !== "string") return [];
  const seen = new Set();
  const urls = [];
  for (const match of text.match(GPT_URL_RE) ?? []) {
    const url = match.replace(/[.,;:!?]+$/, "");
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
    if (urls.length >= 10) break;
  }
  return urls;
}

export function isDeadHostError(error) {
  return error?.cause?.code === "ENOTFOUND" || error?.code === "ENOTFOUND";
}

export async function checkGptLinks(text, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const urls = extractGptLinks(text);
  if (urls.length === 0 || typeof fetchImpl !== "function") return null;
  const broken_urls = [];
  let ok = 0, broken = 0, unknown = 0;
  for (const url of urls) {
    let host = null;
    try {
      host = new URL(url).hostname;
    } catch {
      host = null;
    }
    if (host === null || host === "localhost" || host.endsWith(".local") || IPV4_RE.test(host) || host.startsWith("[")) {
      unknown += 1;
      continue;
    }
    let kind = "unknown";
    try {
      const response = await fetchImpl(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
      if (response.status >= 200 && response.status <= 399) kind = "ok";
      else if (response.status === 404 || response.status === 410) kind = "broken";
      try {
        await response.body?.cancel?.();
      } catch {
        // ignore
      }
    } catch (error) {
      kind = isDeadHostError(error) ? "broken" : "unknown";
    }
    if (kind === "ok") {
      ok += 1;
    } else if (kind === "broken") {
      broken += 1;
      if (broken_urls.length < 5) broken_urls.push(url.slice(0, 200));
    } else {
      unknown += 1;
    }
  }
  return { total: urls.length, ok, broken, unknown, broken_urls };
}

export function unknownAnswerIds(answer, records) {
  if (answer === null || typeof answer !== "object" || Array.isArray(answer)) return [];
  if (!Array.isArray(answer.sentences)) return [];
  const known = new Set();
  if (Array.isArray(records)) {
    for (const r of records) {
      if (r !== null && typeof r === "object" && Number.isSafeInteger(r.id)) known.add(r.id);
    }
  }
  const unknown = new Set();
  for (const s of answer.sentences) {
    if (s === null || typeof s !== "object" || !Array.isArray(s.record_ids)) continue;
    for (const id of s.record_ids) {
      if (Number.isSafeInteger(id) && !known.has(id)) unknown.add(id);
    }
  }
  return [...unknown].sort((a, b) => a - b).slice(0, 20);
}

export function checkAnswerSentences(answer, records) {
  if (answer === null || typeof answer !== "object" || Array.isArray(answer)
    || answer.kind !== "llm" || !Array.isArray(answer.sentences)) return null;
  const sent = new Map((Array.isArray(records) ? records : [])
    .filter(record => record !== null && typeof record === "object" && Number.isSafeInteger(record.id))
    .slice(0, 12).map(record => [record.id, record]));
  const ascii = text => text.replace(/[０-９]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xFF10 + 0x30));
  const pad = value => value.padStart(2, "0");
  const extractDates = (text, dates) => ascii(text)
    .replace(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/g,
      (_match, year, month, day) => { dates.push(`${year}-${pad(month)}-${pad(day)}`); return " "; })
    .replace(/(?:民國)?(\d{2,3})年(\d{1,2})月(\d{1,2})日/g,
      (_match, year, month, day) => { dates.push(`${Number(year) + 1911}-${pad(month)}-${pad(day)}`); return " "; });
  const numbers = text => (ascii(text).match(/\d+/g) ?? []).map(run => run.replace(/^0+/, "") || "0");
  const squash = value => value.replace(/\s+/g, "");
  let uncited_sentences = 0, unsupported_tokens = 0;
  for (const item of answer.sentences) {
    if (item === null || typeof item !== "object" || typeof item.text !== "string"
      || !Array.isArray(item.record_ids) || item.record_ids.length === 0
      || item.text.includes("筆符合條件的紀錄") || item.text.startsWith("這些紀錄最近一次同步於")) continue;
    const text = item.text.replace(/\[\d+\]/g, "").trim();
    if (item.record_ids.some(id => !sent.has(id))) { uncited_sentences++; continue; }
    if (Array.from(text).length > 200) unsupported_tokens++;
    if (/https?:\/\/|www\./i.test(text)) unsupported_tokens++;
    const cited = item.record_ids.map(id => sent.get(id));
    const allowedDates = [], allowedNumbers = new Set();
    for (const record of cited) {
      if (typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)) allowedDates.push(record.event_date.slice(0, 10));
      for (const key of ["title", "outcome", "case_number"]) if (typeof record[key] === "string") extractDates(record[key], allowedDates);
      for (const key of ["title", "outcome", "case_number", "jurisdiction", "event_date"]) {
        if (typeof record[key] === "string") for (const number of numbers(record[key])) allowedNumbers.add(number);
      }
    }
    const dates = [];
    const withoutDates = extractDates(text, dates);
    for (const date of dates) if (!allowedDates.includes(date)) unsupported_tokens++;
    const allowedRocYears = new Set();
    for (const date of allowedDates) allowedRocYears.add(String(Number(date.slice(0, 4)) - 1911));
    const withoutRocYears = withoutDates.replace(/(?:民國\s*)?(\d{2,3})\s*年(?:度)?/g,
      (match, year) => (allowedRocYears.has(String(Number(year))) ? " " : match));
    for (const number of numbers(withoutRocYears)) if (!allowedNumbers.has(number)) unsupported_tokens++;
    for (const [, quote] of text.matchAll(/「([^」]*)」/g)) {
      if (!quote || squash(quote) === "" || Array.from(quote).length > 120 || !cited.some(record =>
        (typeof record.title === "string" && squash(record.title).includes(squash(quote))) || (typeof record.outcome === "string" && squash(record.outcome).includes(squash(quote))))) unsupported_tokens++;
    }
  }
  return { uncited_sentences, unsupported_tokens };
}
