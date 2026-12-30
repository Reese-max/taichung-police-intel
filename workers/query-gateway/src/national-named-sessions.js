import { EXCLUDED, NUM, numeral } from "./national-council-session.js";

const type = "定期大會|定期會|臨時大會|臨時會|會期";
const first = `(?:第(${NUM})屆的?)?第(${NUM})(次)?(${type})?`;
const later = `(?:第(${NUM})屆的?)?第?(${NUM})(次)?(${type})?`;
const separator = "以及|和|與|及|跟|、|，|,|至|到|~|～|-|－|—|–";
const list = new RegExp(`${first}(?:(?:${separator})${later})+`, "g");
const item = new RegExp(`(?:第(${NUM})屆的?)?第?(${NUM})(次)?(${type})?`, "g");
const range = /^(?:至|到|~|～|-|－|—|–)$/;

export function namedCouncilSessions(question) {
  if (typeof question !== "string") return null;
  const text = question.replace(/\s+/g, "");
  if (EXCLUDED.test(text)) return null;
  if (!text.includes("屆")) {
    const relative = /(?:最近|近|過去|這|上)(二|兩|三|四|2|3|4)[個次]?(?:會期|定期大會|定期會)/.exec(text);
    if (relative) return { phrase: relative[0], count: ({ 二: 2, 兩: 2, 三: 3, 四: 4 })[relative[1]] ?? Number(relative[1]) };
    const phrases = [...text.matchAll(/這個會期|本會期|這次定期會|本次定期會|最近一個會期|最近一次定期會|上個會期|上一個會期|上次定期會|上一次定期會/g)];
    if (phrases.length === 2 && phrases.some(m => /^(?:上)/.test(m[0])) && phrases.some(m => !/^(?:上)/.test(m[0]))) {
      return { phrase: text.slice(phrases[0].index, phrases[1].index + phrases[1][0].length), count: 2 };
    }
  }
  const matches = [...text.matchAll(list)];
  if (matches.length !== 1) return null;
  const match = matches[0], parts = [...match[0].matchAll(item)];
  if (parts.length < 2 || !parts.at(-1)[3] || !parts.at(-1)[4]) return null;
  if (new RegExp(`第(?:${NUM})次(?:${type})`).test(text.slice(0, match.index) + text.slice(match.index + match[0].length))) return null;
  const separators = parts.slice(1).map((part, i) => match[0].slice(parts[i].index + parts[i][0].length, part.index));
  if (separators.some(s => range.test(s)) && (parts.length !== 2 || !range.test(separators[0]))) return null;
  let term = null;
  const sessions = parts.map(part => {
    if (part[1] !== undefined) term = numeral(part[1]);
    return { term, number: numeral(part[2]), type: part[4] ? (part[4].startsWith("臨時") ? "extra" : "regular") : null };
  });
  let nextType = null;
  for (let i = sessions.length - 1; i >= 0; i--) { nextType = sessions[i].type ?? nextType; sessions[i].type = nextType; }
  if (sessions.some(s => !Number.isFinite(s.number) || (s.term !== null && !Number.isFinite(s.term)))) return null;
  if (range.test(separators[0])) {
    const [a, b] = sessions;
    if (a.term !== b.term || a.type !== b.type) return null;
    sessions.splice(0, 2, ...Array.from({ length: Math.abs(a.number - b.number) + 1 }, (_, i) => ({ ...a, number: Math.min(a.number, b.number) + i })));
  }
  const unique = [...new Map(sessions.map(s => [`${s.term}-${s.number}-${s.type}`, s])).values()]
    .sort((a, b) => (b.term ?? 0) - (a.term ?? 0) || b.number - a.number);
  if (unique.length < 2) return null;
  return { phrase: match[0], names: unique.map(s => `${s.term === null ? "" : `第${s.term}屆`}第${s.number}次${s.type === "extra" ? "臨時會" : "定期會"}`) };
}

export function replaceSessionLists(text, replacement) {
  const found = namedCouncilSessions(text);
  if (!found) return text;
  return text.replace(/\s+/g, "").replace(found.phrase, replacement)
    .replace(/相比|比較|比起來|比起|對比/g, "")
    .replace(/(?:有什麼|有何|有沒有|有無|是否有|有)?(?:不同|不一樣|差異|差別|變化|改變)(?:嗎|呢)?/g, "")
    .replace(/分別|各自|各年|逐年|各次|逐次/g, "");
}
