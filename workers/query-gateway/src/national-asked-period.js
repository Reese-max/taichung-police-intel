// 問句指明的完整日期區間、單日、「X 年到現在」、年份起訖、年份列舉與全年度說法。
// 獨立成檔，讓 national-ask.js 的 impliedDateRange 先辨識這些寫法而不必回匯同檔（避免 import cycle）。
export function asciiDigits(text) {
  return typeof text === "string" ? text.replace(/[０-９]/g, char => String(char.charCodeAt(0) - 0xFF10)) : text;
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
const LIST_RE = new RegExp(`(?<!\\d)(?:${YR}\\s*(?:年(?:度)?)?\\s*${JOIN}\\s*)+${YR}\\s*年(?:度)?`);
const LIST_ITEM_RE = new RegExp(`(${NUM}|${REL})(\\s*年(?:度)?)?`, "g");
const WHOLE_RE = new RegExp(`(?<!\\d)(?:(20\\d{2}|今年|本年|去年|前年)\\s*年?|民國\\s*(1[01]\\d)\\s*年?|(1[01]\\d)\\s*年)\\s*(?:全年度|全年|整年)(?!\\s*(?:度\\s*)?無休)`);

const REL_YEAR = { 今年: 0, 本年: 0, 去年: -1, 前年: -2 };
const yearOf = (token, Y) => (REL_YEAR[token] !== undefined ? Y + REL_YEAR[token] : Number(token) < 200 ? Number(token) + 1911 : Number(token));

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const realDate = (y, m, d) => {
  const time = new Date(Date.UTC(y, m - 1, d));
  return time.getUTCFullYear() === y && time.getUTCMonth() === m - 1 && time.getUTCDate() === d;
};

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
