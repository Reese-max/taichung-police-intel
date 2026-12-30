// 追問句裡的期間寫法：完整日期、年份與其附加說法（月、上下半年、第N季、全年度）、
// 屆期（第N屆、第3、4屆、這兩屆、上一屆、本屆）與相對期間（上個月、最近半年、過去兩年），
// 以及用「至 到 ~ 和 與 、」連接的期間範圍或列舉（2024到2025年、第3屆和第4屆）。
// 供 national-ask.js 的 periodFollowup 辨識「只換期間、沿用前文主題」的追問。
// 每個 regex 都在呼叫時新建（或只用 match/matchAll），避免全域 regex 的 lastIndex 狀態。
import { asciiDigits } from "./national-asked-period.js";
import { namedTermNumbers, RELATIVE_TERMS_SOURCE } from "./national-council-terms.js";

const NUM = "(?:20\\d{2}|1[01]\\d)";
const REL = "(?:今年|本年|去年|前年)";
const MON = "(?:1[0-2]|0?[1-9])";
const DOM = "(?:3[01]|[12]\\d|0?[1-9])";
const TOK = "(?:[0-9]{1,2}|[一二三四五六七八九十]{1,3})";
const JOIN = "(?:至|到|~|～|-|－|—|–|和|與|及|以及|跟|、|,|，)";
const TAIL = "(?:\\s*(?:以來|起|迄今|至今))?(?:\\s*(?:期間|之間|為止))?";

const DATE = `(?:(?:民國\\s*)?${NUM}\\s*年\\s*${MON}\\s*月\\s*${DOM}\\s*日|${REL}\\s*${MON}\\s*月\\s*${DOM}\\s*日|${NUM}\\s*\\/\\s*${MON}\\s*\\/\\s*${DOM}|${NUM}\\s*-\\s*${MON}\\s*-\\s*${DOM})`;
const TERM_LIST = `第\\s*${TOK}(?:\\s*(?:以及|和|與|及|、|，|,)\\s*(?:第\\s*)?${TOK})+\\s*屆`;
const TERM = `第\\s*${TOK}\\s*屆`;
const TERM_REL = `${RELATIVE_TERMS_SOURCE}|(?:上上|前前)一?屆|(?:上|前)一?屆|本屆|今屆|這一?屆`;
const EDGE = "(?:年?初(?![任次期審步選級])|年?[底末](?![薪層下]))";
const YEAR_SUFFIX = `(?:\\s*${MON}\\s*月)?(?:\\s*(?:[上下]半年|第\\s*[1-4一二三四]\\s*季|[Qq][1-4]|${EDGE}))?`;
const WHOLE = `(?:${NUM}\\s*年?|${REL}(?:度)?)\\s*(?:全年度|全年|整年)`;
const YEAR = `(?:(?:民國\\s*)?${NUM}\\s*年|${REL}|20\\d{2}(?=\\s*(?:[上下]半年|第\\s*[1-4一二三四]\\s*季|[Qq][1-4])))(?:度)?${YEAR_SUFFIX}`;
const HALF = "[上下]半年";
const SPAN = "(?:(?<![0-9])(?:最近|近期|近|過去)?這(?:[0-9]{1,2}|[一二兩三四五六七八九十]{1,3}|半)(?:年半|年(?!度)|個?月|個?(?:星期|禮拜|週|周)|天|日)(?:以來|內|來)?|(?:最近|近期|近|過去)(?:[0-9]{1,2}|[一二兩三四五六七八九十]{1,3})年半(?:以來|內|來)?|(?:(?<![0-9第一二兩三四五六七八九十〇零國這])|(?<![0-9]這)(?<=這))(?:最近|近期|近|過去)?(?:[0-9]{1,2}|[一二兩三四五六七八九十]{1,3}|半)年(?:半)?(?:以來|來)|(?:最近|近期|近|過去)(?:[0-9]{1,3}|[一二兩三四五六七八九十半]{1,3})個?(?:天|月|星期|禮拜|週|周|年))";
const WEEK = "(?:上一?個?(?:週|周|星期|禮拜)(?!末)|(?:本|這一?|這個)(?:週|周|星期|禮拜)(?!末))";
const QUARTER = "(?:上一?個?季(?!節)|上個季度|(?:本|這一?|這個)季(?!節)|本季度|這個季度)";
const DAY = "(?:昨天|昨日|前天|今天|今日)";
const MONTH_REL = "(?:上個?月|本月|這個月)";

// 各 alternative 由長到短排列：完整日期與屆期列舉先吃，短尾詞（6月30日、4屆、現在）只在連接後面出現。
const BARE_MONTH = `(?<![0-9一二三四五六七八九十年度近去過前這每上下個第幾])(?:1[0-2]|0?[1-9]|十[一二]?|[一二三四五六七八九])\\s*月份?(?:\\s*(?:3[01]|[12][0-9]|0?[1-9]|[一二三]?十[一二三四五六七八九]?|[一二三四五六七八九])\\s*[日號])?`;
const ATOM = `(?:${DATE}|${TERM_LIST}|${TERM}|${TERM_REL}|${WHOLE}|${YEAR}|${SPAN}|${HALF}|${WEEK}|${QUARTER}|${DAY}|${MONTH_REL}|${BARE_MONTH})`;
const HEAD = `(?:${ATOM}|${NUM})`;
const SHORT_END = `(?:${MON}\\s*月\\s*${DOM}\\s*日?|${MON}\\s*月|${DOM}\\s*日|(?:第\\s*)?${TOK}\\s*屆|(?:第\\s*)?${TOK}\\s*季|[Qq][1-4]|現在|目前|今天|今日|至今|迄今)`;
const JOINED = `${HEAD}(?:\\s*${JOIN}\\s*(?:${ATOM}|${SHORT_END}))+`;
const PERIOD = `(?:${JOINED}|${ATOM})${TAIL}`;

// 回傳 { period, rest }；沒有期間、或有兩段以上分開的期間（只換一個期間才算）時回 null。
// 比對在全形轉半形後的文字上跑（asciiDigits 不改長度，索引一致），但 period/rest 都切自原文，
// 讓「２０２４年」這類寫法原樣保留。
export function splitFollowupPeriod(text) {
  if (typeof text !== "string") return null;
  const matches = [...asciiDigits(text).matchAll(new RegExp(PERIOD, "g"))];
  if (matches.length !== 1) return null;
  const { 0: hit, index } = matches[0];
  return { period: text.slice(index, index + hit.length), rest: text.slice(0, index) + text.slice(index + hit.length) };
}

const SESSION = "上上一?[個次]?(?:會期|定期會)|第\\s*(?:[0-9]{1,2}|[一二三四五六七八九十]{1,3})\\s*次(?:定期大會|定期會|臨時會)|上個會期|本會期|這個會期";

// 移除問句裡所有期間寫法（連帶緊貼前面的「從／自／在」）與會期字眼：
// 前一題的舊期間與舊會期不能和新期間合併。
export function stripPeriods(text) {
  if (typeof text !== "string") return text;
  // source 只做比對、kept 保留原文：兩者長度一致，同步切同一範圍即可留下原始寫法。
  let source = asciiDigits(text), kept = text;
  for (;;) {
    const period = new RegExp(PERIOD).exec(source);
    const session = new RegExp(SESSION).exec(source);
    const hit = period === null ? session : session === null || period.index <= session.index ? period : session;
    if (hit === null) return kept;
    let start = hit.index;
    const end = start + hit[0].length;
    if (hit === period) {
      const before = source.slice(0, start).match(/(?:從|自|在)\s*$/);
      if (before !== null) start -= before[0].length;
    }
    source = source.slice(0, start) + source.slice(end);
    kept = kept.slice(0, start) + kept.slice(end);
  }
}

// 「上一屆」這類相對屆期：前一題恰好點名一個第N屆（N>=2）時換成「第N-1屆」；
// 點名包括第3、4屆這類並列寫法——前一題點了多屆或只說「這一屆」時維持原樣，
// 由期間規則以今天為準。
export function relativeToNamedTerm(period, previous) {
  if (typeof period !== "string" || typeof previous !== "string" || !/^(?:(?:上上|前前)|(?:上|前))一?屆$/.test(period)) return period;
  const named = namedTermNumbers(asciiDigits(previous));
  if (named.size !== 1) return period;
  const n = [...named][0];
  const offset = /^(?:上上|前前)/.test(period) ? 2 : 1;
  return n > offset ? `第${n - offset}屆` : period;
}

export function monthWithPreviousYear(period, previous) {
  if (typeof period !== "string" || typeof previous !== "string" || !new RegExp(`^${BARE_MONTH}`).test(asciiDigits(period))) return period;
  const years = [...asciiDigits(previous).matchAll(/(?<!\d)(?:20\d{2}|\d{1,3})\s*年|今年|去年|前年/g)].map(match => match[0]);
  const distinct = [...new Set(years.map(year => year.replace(/\s/g, "")))];
  return distinct.length === 1 ? distinct[0] + period : period;
}
