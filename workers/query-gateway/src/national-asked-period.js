// 問句指明的完整日期區間、單日、「X 年到現在」、年份起訖、年份列舉與全年度說法。
// 獨立成檔，讓 national-ask.js 的 impliedDateRange 先辨識這些寫法而不必回匯同檔（避免 import cycle）。
import { termNumber } from "./national-council-terms.js";

export function asciiDigits(text) {
  return typeof text === "string" ? text.replace(/[０-９]/g, char => String(char.charCodeAt(0) - 0xFF10)) : text;
}

const RELATIVE_NUMBER = "(?:[0-9]{1,2}|[一二兩三四五六七八九十]{1,3})";
const RELATIVE_SPAN = `(?<![0-9])(?:最近|近期|近|過去)?這(?!(?:一|1)(?:星期|禮拜|週|周))(?<thisNumber>${RELATIVE_NUMBER}|半)(?<thisUnit>年半|年(?!度)|個?月|個?(?:星期|禮拜|週|周)|天|日)|(?<![0-9一二兩三四五六七八九十])(?:最近|近期|近|過去)(?<halfNumber>${RELATIVE_NUMBER})年半|(?:(?<![0-9第一二兩三四五六七八九十〇零國這])|(?<![0-9]這)(?<=這))(?:最近|近期|近|過去)?(?<sinceNumber>${RELATIVE_NUMBER}|半)年(?<sinceHalf>半)?(?:以來|來)`;

export function relativeSpanRange(question, day) {
  if (typeof question !== "string" || typeof day !== "string") return null;
  for (const match of asciiDigits(question).matchAll(new RegExp(RELATIVE_SPAN, "g"))) {
    const { thisNumber, thisUnit, halfNumber, sinceNumber, sinceHalf } = match.groups;
    const number = thisNumber ?? halfNumber ?? sinceNumber;
    const unit = thisUnit ?? (halfNumber || sinceHalf ? "年半" : "年");
    const n = number === "半" ? 0.5 : termNumber(number.replace(/兩/g, "二"));
    const year = unit.startsWith("年"), month = unit.endsWith("月"), week = /週|周|星期|禮拜/.test(unit);
    if ((!Number.isInteger(n) && !(n === 0.5 && year && unit === "年")) || (n < 1 && n !== 0.5) || n > (year ? 10 : month ? 24 : week ? 12 : 366)) continue;
    const days = n === 0.5 ? 183 : year ? n * 365 + (unit === "年半" ? 183 : 0) : month ? n * 30 : week ? n * 7 : n;
    return { from: new Date(Date.parse(day + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10), to: day };
  }
  return null;
}

export function stripRelativeSpans(question) {
  if (typeof question !== "string") return question;
  const pattern = new RegExp(`(?:${RELATIVE_SPAN})(?:以來|內|來)?|(?:最近|近期|近|過去)?這幾年|(?:最近|近期|近)幾年|近年來`, "g");
  const matches = [...asciiDigits(question).matchAll(pattern)];
  let result = "", end = 0;
  for (const match of matches) {
    result += question.slice(end, match.index);
    end = match.index + match[0].length;
  }
  return result + question.slice(end);
}

const NUM = "(?:20\\d{2}|1[01]\\d)";
const REL = "(?:今年|本年|去年|前年)";
const MON = "(?:1[0-2]|0?[1-9])";
const DOM = "(?:3[01]|[12]\\d|0?[1-9])";
const SEP = "(?:至|到|~|～|-|－|—|–)";
const JOIN = "(?:和|與|及|以及|跟|、|,|，)";
const NOW_WORD = "(?:現在|目前|今天|今日|今年|去年)";
const YR = `(?:${NUM}|${REL})`;

// 完整日期：Y年M月D日、Y/M/D、Y-M-D；中文式用 YN（數字年自帶「年」，相對年的「年」已在詞內）。
const DATE = `(?:(?:${NUM}\\s*年|${REL})\\s*${MON}\\s*月\\s*${DOM}\\s*日|${YR}\\s*\\/\\s*${MON}\\s*\\/\\s*${DOM}|${YR}\\s*-\\s*${MON}\\s*-\\s*${DOM})`;
const END = `(?:${DATE}|${MON}\\s*月\\s*${DOM}\\s*日?|${MON}\\s*\\/\\s*${DOM}|${MON}\\s*-\\s*${DOM}|${DOM}\\s*日)`;

const RANGE_RE = new RegExp(`(?<!\\d)${DATE}\\s*${SEP}\\s*${END}`);
const SINGLE_RE = new RegExp(`(?<!\\d)${DATE}`);
const OPEN_RE = new RegExp(`(?<!\\d)(?:(${NUM})\\s*年|(${REL}))(?:\\s*(${MON})\\s*月)?\\s*${SEP}\\s*(${NOW_WORD})`);
const SINCE_RE = new RegExp(`(?<!\\d)(?:(${NUM})\\s*年|(${REL}))\\s*起\\s*${SEP}\\s*(?:(${NUM})\\s*年(?:度)?|(${REL}))`);
const LIST_RE = new RegExp(`(?<!\\d)(?:(?:民國|西元)?\\s*${YR}\\s*(?:年(?:度)?|度)?\\s*${JOIN}\\s*)+(?:民國|西元)?\\s*(?:${NUM}\\s*年(?:度)?|${REL}(?:度|(?!度))(?!\\s*(?:\\d{1,2}\\s*月|上半年|下半年|第\\s*[1-4]\\s*季|[Qq][1-4]|${SEP})))`);
const LIST_ITEM_RE = new RegExp(`(${NUM}|${REL})(\\s*年(?:度)?)?`, "g");
const WHOLE_RE = new RegExp(`(?<!\\d)(?:(20\\d{2}|今年|本年|去年|前年)\\s*年?|民國\\s*(1[01]\\d)\\s*年?|(1[01]\\d)\\s*年)\\s*(?:全年度|全年|整年)(?!\\s*(?:度\\s*)?無休)`);
// 起點年份（可再帶月、日）到終點「年＋月（可再帶日）」的跨年寫法，如「去年9月到今年3月」；終點必須自己帶年。
const SPAN_RE = new RegExp(`(?<!\\d)(?:(${NUM})\\s*年|(${REL}))(?:\\s*(${MON})\\s*月(?:\\s*(${DOM})\\s*日)?)?\\s*${SEP}\\s*(?:(${NUM})\\s*年|(${REL}))\\s*(${MON})\\s*月(?:\\s*(${DOM})\\s*日)?`);
// 年（度）（月）（日）＋以後／之後／以前／之前的開放邊界。
const BOUND_RE = new RegExp(`(?<!\\d)(?:(${NUM})\\s*年|(${REL}))(?:\\s*度)?(?:\\s*(${MON})\\s*月(?:\\s*(${DOM})\\s*日)?)?\\s*(以後|之後|以前|之前)`);

const REL_YEAR = { 今年: 0, 本年: 0, 去年: -1, 前年: -2 };
const yearOf = (token, Y) => (REL_YEAR[token] !== undefined ? Y + REL_YEAR[token] : Number(token) < 200 ? Number(token) + 1911 : Number(token));

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const realDate = (y, m, d) => {
  const time = new Date(Date.UTC(y, m - 1, d));
  return time.getUTCFullYear() === y && time.getUTCMonth() === m - 1 && time.getUTCDate() === d;
};

const BARE_NUM = "(?:[0-9]{1,2}|[一二三四五六七八九十]{1,3})";
const BARE_MONTH = `(?<![0-9一二三四五六七八九十年度近去過前這每上下個第幾])(${BARE_NUM})\\s*月份?(?:\\s*(${BARE_NUM})\\s*[日號])?`;
const BARE_END = new RegExp(`^\\s*(?:至|到|~|～|-|－|—|–)\\s*(?:(${BARE_NUM})\\s*月份?(?:\\s*(${BARE_NUM})\\s*[日號])?|(${BARE_NUM})\\s*[日號])`);
const BARE_TAIL = /^\s*(以來|起|迄今|至今|到現在|到目前|到今天|以後|之後|以前|之前)/;

function bareMonthMatch(question) {
  if (typeof question !== "string") return null;
  const text = asciiDigits(question);
  if (/(?:20\d{2}|(?<!\d)\d{1,3}\s*年|今年|本年|去年|前年|屆|上半年|下半年|第\s*[0-9一二三四]+\s*季|[Qq][1-4]|上季|本季|這季)/.test(text)) return null;
  const matches = [...text.matchAll(new RegExp(BARE_MONTH, "g"))];
  if (!matches.length) return null;
  const first = matches[0], end = BARE_END.exec(text.slice(first.index + first[0].length));
  if (matches.length > (end && end[1] ? 2 : 1) || (matches.length === 2 && (!end || matches[1].index !== first.index + first[0].length + end[0].indexOf(end[1])))) return null;
  const tail = BARE_TAIL.exec(text.slice(first.index + first[0].length + (end?.[0].length ?? 0)));
  return { first, end, tail, length: first[0].length + (end?.[0].length ?? 0) + (tail?.[0].length ?? 0) };
}

export function bareMonthPeriod(question, day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const match = bareMonthMatch(question);
  if (!match) return null;
  const number = value => value === undefined ? undefined : termNumber(value);
  const m = number(match.first[1]), d = number(match.first[2]);
  const em = number(match.end?.[1]) ?? m, ed = number(match.end?.[2] ?? match.end?.[3]);
  if (!(m >= 1 && m <= 12 && em >= 1 && em <= 12) || (d !== undefined && !(d >= 1 && d <= 31)) || (ed !== undefined && !(ed >= 1 && ed <= 31))) return null;
  if (match.end && em === m && ed !== undefined && ed < (d ?? 1)) return null;
  const currentYear = Number(day.slice(0, 4)), crosses = !!match.end && em < m;
  let y = currentYear;
  if (crosses) { if (iso(y, em, 1) > day) y--; y--; }
  else if (iso(y, m, d ?? 1) > day) y--;
  const ey = y + (crosses ? 1 : 0);
  if (!realDate(y, m, d ?? 1) || (ed !== undefined && !realDate(ey, em, ed))) return null;
  const from = iso(y, m, d ?? 1);
  let to = iso(ey, em, ed ?? (match.end ? new Date(Date.UTC(ey, em, 0)).getUTCDate() : d ?? new Date(Date.UTC(y, m, 0)).getUTCDate()));
  const word = match.tail?.[1];
  if (word === "之前") return { to: new Date(Date.parse(from + "T00:00:00Z") - 86400000).toISOString().slice(0, 10) };
  if (word === "以前") return { to: to > day ? day : to };
  if (word) to = day;
  return { from, to: to > day ? day : to };
}

export function stripBareMonths(question) {
  const match = bareMonthMatch(question);
  if (!match || bareMonthPeriod(question, "2000-12-31") === null) return question;
  let start = match.first.index, end = start + match.length;
  const before = question.slice(0, start).match(/(?:從|自|在)\s*$/);
  if (before) start -= before[0].length;
  const after = question.slice(end).match(/^\s*(?:期間|之間|為止)/);
  if (after) end += after[0].length;
  return question.slice(0, start) + question.slice(end);
}

const DATE_RES = [
  new RegExp(`^(${NUM})\\s*年\\s*(${MON})\\s*月\\s*(${DOM})\\s*日`),
  new RegExp(`^(${REL})\\s*(${MON})\\s*月\\s*(${DOM})\\s*日`),
  new RegExp(`^(${YR})\\s*\\/\\s*(${MON})\\s*\\/\\s*(${DOM})`),
  new RegExp(`^(${YR})\\s*-\\s*(${MON})\\s*-\\s*(${DOM})`),
];
function startPart(text) {
  for (const re of DATE_RES) {
    const match = re.exec(text);
    if (match !== null) return { tok: match[1], m: Number(match[2]), d: Number(match[3]), len: match[0].length, hasYear: true, hasMonth: true };
  }
  return null;
}
const END_RES = [
  ...DATE_RES,
  new RegExp(`^(${MON})\\s*月\\s*(${DOM})\\s*日?`),
  new RegExp(`^(${MON})\\s*\\/\\s*(${DOM})`),
  new RegExp(`^(${MON})\\s*-\\s*(${DOM})`),
  new RegExp(`^(${DOM})\\s*日`),
];
function endPart(text) {
  for (let i = 0; i < END_RES.length; i++) {
    const match = END_RES[i].exec(text);
    if (match === null) continue;
    if (i < DATE_RES.length) return { tok: match[1], m: Number(match[2]), d: Number(match[3]), len: match[0].length, hasYear: true, hasMonth: true };
    if (i === END_RES.length - 1) return { tok: null, m: null, d: Number(match[1]), len: match[0].length, hasYear: false, hasMonth: false };
    return { tok: null, m: Number(match[1]), d: Number(match[2]), len: match[0].length, hasYear: false, hasMonth: true };
  }
  return null;
}

// 回傳 {from,to}、{}（期間尚未開始）、null（不是這類寫法或日期不存在，交給後面的舊規則）。
export function explicitPeriod(question, day) {
  if (typeof question !== "string" || typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const text = asciiDigits(question);
  const Y = Number(day.slice(0, 4));
  const finish = range => {
    if (range.from > day) return {};
    if (range.to > day) return { from: range.from, to: day };
    return range;
  };
  const range = RANGE_RE.exec(text);
  if (range !== null) {
    const start = startPart(range[0]);
    const sep = range[0].slice(start.len).match(new RegExp(`^\\s*${SEP}\\s*`));
    const end = endPart(range[0].slice(start.len + sep[0].length));
    const y = yearOf(start.tok, Y);
    if (!realDate(y, start.m, start.d)) return null;
    let ey = end.hasYear ? yearOf(end.tok, Y) : y;
    const em = end.m === null ? start.m : end.m;
    const ed = end.d;
    if (!end.hasYear && iso(ey, em, ed) < iso(y, start.m, start.d)) ey = y + 1;
    if (!realDate(ey, em, ed)) return null;
    let from = iso(y, start.m, start.d), to = iso(ey, em, ed);
    if (end.hasYear && to < from) [from, to] = [to, from];
    return finish({ from, to });
  }
  const span = SPAN_RE.exec(text);
  if (span !== null) {
    let start = { y: yearOf(span[1] ?? span[2], Y), m: span[3] === undefined ? undefined : Number(span[3]), d: span[4] === undefined ? undefined : Number(span[4]) };
    let end = { y: yearOf(span[5] ?? span[6], Y), m: Number(span[7]), d: span[8] === undefined ? undefined : Number(span[8]) };
    // 終點年月早於起點時先互換，再套「起點補年初／月初、終點補年底／月底」的預設。
    if (end.y < start.y || (end.y === start.y && end.m < (start.m ?? 1))) [start, end] = [end, start];
    const fm = start.m ?? 1, fd = start.d ?? 1;
    const em = end.m ?? 12;
    const ed = end.d ?? new Date(Date.UTC(end.y, em, 0)).getUTCDate();
    if (!realDate(start.y, fm, fd) || !realDate(end.y, em, ed)) return null;
    return finish({ from: iso(start.y, fm, fd), to: iso(end.y, em, ed) });
  }
  const bound = BOUND_RE.exec(text);
  // 邊界詞緊接在區間符號後面（「2023年到2025年以前」）時不是開放邊界，留給後面的規則。
  if (bound !== null && !new RegExp(`${SEP}\\s*$`).test(text.slice(0, bound.index))) {
    const y = yearOf(bound[1] ?? bound[2], Y);
    const m = bound[3] === undefined ? undefined : Number(bound[3]);
    const d = bound[4] === undefined ? undefined : Number(bound[4]);
    if (m !== undefined && !realDate(y, m, d ?? 1)) return null;
    const word = bound[5];
    if (word === "以後" || word === "之後") {
      const from = iso(y, m ?? 1, d ?? 1);
      return from > day ? {} : { from, to: day };
    }
    if (word === "以前") {
      // 裸「今年／本年以前」指今年開始之前，收到上一年年底；其餘收到指明年月日的最後一天。
      const last = m === undefined && (bound[2] === "今年" || bound[2] === "本年") ? iso(y - 1, 12, 31)
        : m === undefined ? iso(y, 12, 31)
        : iso(y, m, d ?? new Date(Date.UTC(y, m, 0)).getUTCDate());
      return { to: last > day ? day : last };
    }
    const first = iso(y, m ?? 1, d ?? 1);
    const to = new Date(Date.parse(first + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
    return { to: to > day ? day : to };
  }
  const single = SINGLE_RE.exec(text);
  if (single !== null) {
    const start = startPart(single[0]);
    const y = yearOf(start.tok, Y);
    if (!realDate(y, start.m, start.d)) return null;
    const tail = text.slice(single.index + single[0].length);
    if (/^\s*(?:以前|之前|以後|之後)/.test(tail)) return null;
    const one = iso(y, start.m, start.d);
    return finish({ from: one, to: /^\s*(?:以來|起|迄今|至今|到現在|到今天)/.test(tail) ? day : one });
  }
  const open = OPEN_RE.exec(text);
  if (open !== null) {
    const y = yearOf(open[1] ?? open[2], Y);
    return finish({ from: open[3] === undefined ? `${y}-01-01` : iso(y, Number(open[3]), 1), to: open[4] === "去年" ? `${Y - 1}-12-31` : day });
  }
  const since = SINCE_RE.exec(text);
  if (since !== null) {
    return finish({ from: `${yearOf(since[1] ?? since[2], Y)}-01-01`, to: `${yearOf(since[3] ?? since[4], Y)}-12-31` });
  }
  const list = LIST_RE.exec(text);
  if (list !== null) {
    const items = [...list[0].matchAll(LIST_ITEM_RE)];
    const years = [];
    for (let i = 0; i < items.length; i++) {
      const tok = items[i][1];
      // 沒帶「年」的三位數（可能是專線號碼）只在与下一年恰好差一年時才算年份。
      if (/^1[01]\d$/.test(tok) && items[i][2] === undefined
        && (i + 1 >= items.length || Math.abs(yearOf(tok, Y) - yearOf(items[i + 1][1], Y)) !== 1)) continue;
      years.push(yearOf(tok, Y));
    }
    if (years.length > 0) return finish({ from: `${Math.min(...years)}-01-01`, to: `${Math.max(...years)}-12-31` });
  }
  const whole = WHOLE_RE.exec(text);
  if (whole !== null) {
    const y = yearOf(whole[1] ?? whole[2] ?? whole[3], Y);
    return finish({ from: `${y}-01-01`, to: `${y}-12-31` });
  }
  return null;
}

const STRIP_RES = [
  RANGE_RE,
  SPAN_RE,
  BOUND_RE,
  new RegExp(`(?<!\\d)${DATE}\\s*(?:以來|起|迄今|至今|到現在|到今天|以前|之前|以後|之後)?`),
  OPEN_RE,
  SINCE_RE,
  LIST_RE,
  WHOLE_RE,
];

// 移除問句裡所有這裡認得的期間寫法，連帶去掉緊貼前面的「從／自／民國／西元」與後面的「之間／期間／為止／止」；
// 沒有這類寫法時只回傳全形轉半形後的文字。
export function stripExplicitPeriod(question) {
  if (typeof question !== "string") return question;
  let text = asciiDigits(question);
  for (;;) {
    let hit = null;
    for (const re of STRIP_RES) {
      const found = re.exec(text);
      if (found !== null) { hit = found; break; }
    }
    if (hit === null) return text;
    let start = hit.index, end = start + hit[0].length;
    const before = text.slice(0, start).match(/(?:從|自|民國|西元)\s*$/);
    if (before !== null) start -= before[0].length;
    const after = text.slice(end).match(/^\s*(?:之間|期間|為止|止)/);
    if (after !== null) end += after[0].length;
    text = text.slice(0, start) + text.slice(end);
  }
}
export function rewriteOlderRelativeDates(text, day) {
  if (typeof text !== "string") return text;
  const year = Number(day.slice(0, 4));
  const month = new Date(Date.UTC(year, Number(day.slice(5, 7)) - 3, 1));
  return text.replace(/大前年/g, `${year - 3}年`)
    .replace(/上上(?:個月份|個月(?!份)|月(?!份))/g, `${month.getUTCFullYear()}年${month.getUTCMonth() + 1}月`);
}
