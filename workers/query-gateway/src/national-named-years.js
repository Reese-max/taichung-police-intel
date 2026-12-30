import { asciiDigits } from "./national-asked-period.js";
import { asksTopicGrowth } from "./national-topic-growth.js";

const connector = String.raw`(?:以及|和|與|及|跟|比|、|，|,)`;
const mention = () => /(?<!\d)(?:民國|西元)?\s*(?:(20\d{2}|1[01]\d)(年(?:度)?)?|(今年|本年|去年|前年)(?:度)?)/g;
const yearOf = (m, year) => m[3] ? year + ({ 今年: 0, 本年: 0, 去年: -1, 前年: -2 })[m[3]] : Number(m[1]) + (m[1].length === 3 ? 1911 : 0);

function findYears(question, day) {
  if (typeof question !== "string" || typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const text = asciiDigits(question), year = Number(day.slice(0, 4));
  if (/屆|提案|議案|法案|修法|六都|各縣市|各議會|哪些縣市|全國|下次|下個會期|可能|預測|最常|最多|最少|排名|排行|排序/.test(text) || asksTopicGrowth(text)) return null;
  const candidates = [...text.matchAll(mention())];
  const joined = (a, b) => new RegExp(`^\\s*${connector}\\s*$`).test(text.slice(a.index + a[0].length, b.index));
  const matches = candidates.filter((m, i) => {
    if (!m[1] || m[2]) return true;
    const next = candidates[i + 1];
    if (!next?.[1] || !joined(m, next) || (m[1].length === 3 && Math.abs(yearOf(m, year) - yearOf(next, year)) !== 1)) return false;
    let last = i + 1;
    while (!candidates[last][2] && candidates[last + 1]?.[1] && joined(candidates[last], candidates[last + 1])) last++;
    return !!candidates[last][2];
  });
  for (const m of matches) {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
    if (/(?:至|到|~|～|-|－|—|–)\s*$/.test(before) || /^\s*(?:\d{1,2}\s*月|[/-]\s*\d|上半年|下半年|第\s*[1-4]\s*季|[Qq][1-4]|至|到|~|～|-|－|—|–|以來|起|迄今|至今|以後|之後|以前|之前)/.test(after)) return null;
  }
  const years = [...new Set(matches.map(m => yearOf(m, year)))].sort((a, b) => a - b);
  if (years.length < 2 || years.some(y => y > year)) return null;
  const comparison = /比較|相比|比起|對比|比去年|比今年|比前年|不同|不一樣|差異|差別|變化|改變|分別|各自|各年|逐年|哪一?年/.test(text);
  if (!comparison && (!matches.slice(1).every((m, i) => joined(matches[i], m)) || years.every((y, i) => i === 0 || y === years[i - 1] + 1))) return null;
  return { text, matches, years };
}

export function namedCouncilYears(question, day) {
  return findYears(question, day)?.years.map(year => `${year}年`) ?? [];
}

export function replaceYearLists(text, replacement, day) {
  const found = findYears(text, day);
  if (!found) return text;
  let result = "", end = 0;
  for (const [i, m] of found.matches.entries()) {
    let between = text.slice(end, m.index);
    if (i) between = between.replace(new RegExp(`\\s*${connector}\\s*$`), "");
    result += between + (i ? "" : replacement);
    end = m.index + m[0].length;
  }
  return (result + text.slice(end)).replace(/相比|比較|比起來|比起|對比/g, "")
    .replace(/(?:有什麼|有何|有沒有|有無|是否有|有)?(?:不同|不一樣|差異|差別|變化|改變)(?:嗎|呢)?/g, "")
    .replace(/分別|各自|各年|逐年/g, "");
}
