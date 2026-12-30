import { INTERPELLATION_KINDS } from "./national-council-type.js";
import { COUNCIL_TERM_2022, POLICE_SUBTOPIC_TERMS } from "./national-answer.js";
import { askedTopicSplit, askedTopicNote } from "./national-asked-topic.js";

// Only the six municipalities share the 12-25 term cycle keyed by COUNCIL_TERM_2022.
const TERM_JURISDICTIONS = new Set(["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"]);
// Generic police words do not name a subtopic.
const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警"]);
const NUM_TOKEN = "[0-9]{1,2}|[一二三四五六七八九十]{1,3}";
const RANGE_RE = new RegExp(`第(${NUM_TOKEN})屆?(?:到|至|~|～|-|－|—|–)(?:第)?(${NUM_TOKEN})屆`, "g");
const LIST_RE = new RegExp(`第((?:${NUM_TOKEN})(?:(?:以及|和|與|及|或|、|，|,)(?:第)?(?:${NUM_TOKEN}))*)屆`, "g");
const LIST_SEP = /以及|和|與|及|或|、|，|,/;
// Repeated mentions each carry their own 屆 (「第三屆和第四屆」); the shared-屆
// list above cannot see items after the first 屆, so scan 第N屆 separately.
const REPEAT_RE = new RegExp(`第(${NUM_TOKEN})屆`, "g");
// A separator plus N屆 following any 屆 belongs to the same term list
// (「第3屆、4屆」), even when the item drops its 第.
const NEXT_RE = new RegExp(`(?:以及|和|與|及|或|、|，|,)(?:第)?(${NUM_TOKEN})屆`, "g");
export const RELATIVE_TERMS_SOURCE = "(?:這|最近|近|過去)\\s*([234２３４二兩三四])\\s*屆";
export function relativeTermCount(text) {
  if (typeof text !== "string") return null;
  const match = new RegExp(RELATIVE_TERMS_SOURCE).exec(text);
  return match ? ({ "2": 2, "3": 3, "4": 4, "２": 2, "３": 3, "４": 4, 二: 2, 兩: 2, 三: 3, 四: 4 })[match[1]] : null;
}
const PREV_TERM_RE = /(?<![上前])(?:上|前)一?屆/;
const CURR_TERM_RE = /本屆|今屆|這一?屆/;
// A named calendar year decides the period itself, so term numbers are ignored then —
// unless `termsWithYear` is set: a reply question that spells out both the period and
// the terms (「第13屆和第14屆，從2018年12月25日到2026年12月24日…怎麼答」) still wants
// every named term listed separately, since each term is a fixed date range anyway.
const CALENDAR_YEAR_RE = /(?<![0-9０-９])(?:20\d{2}|1[01]\d)年/;

const CHINESE_DIGIT = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export function termNumber(value) {
  if (/^[0-9]+$/.test(value)) return Number(value);
  const digit = CHINESE_DIGIT;
  const chars = [...value];
  if (chars.length === 1) return chars[0] === "十" ? 10 : digit[chars[0]];
  if (chars.length === 2 && chars[0] === "十") return digit[chars[1]] === undefined ? NaN : 10 + digit[chars[1]];
  if (chars.length === 2 && chars[1] === "十") return digit[chars[0]] === undefined ? NaN : digit[chars[0]] * 10;
  if (chars.length === 3 && chars[1] === "十" && digit[chars[0]] !== undefined && digit[chars[2]] !== undefined) return digit[chars[0]] * 10 + digit[chars[2]];
  return NaN;
}

// Every distinct term number the text names: repeated 第N屆, a shared 屆 list
// (第3、4屆), an N屆 item after a separator (第3屆、4屆), and 到/至 ranges
// expanded to every term between. Relative phrases (上一屆, 本屆) have no number.
export function namedTermNumbers(question) {
  const found = new Set();
  if (typeof question !== "string") return found;
  const text = question.replace(/\s+/g, "");
  for (const match of text.matchAll(RANGE_RE)) {
    const a = termNumber(match[1]), b = termNumber(match[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) found.add(n);
  }
  for (const match of text.matchAll(LIST_RE)) {
    for (const piece of match[1].split(LIST_SEP)) {
      const n = termNumber(piece.replace(/^第/, ""));
      if (Number.isFinite(n)) found.add(n);
    }
  }
  for (const match of text.matchAll(REPEAT_RE)) {
    const n = termNumber(match[1]);
    if (Number.isFinite(n)) found.add(n);
  }
  for (const match of text.matchAll(NEXT_RE)) {
    const n = termNumber(match[1]);
    if (Number.isFinite(n)) found.add(n);
  }
  return found;
}

// Every term the question names: repeated 第N屆, a shared 屆 list, 到/至 ranges
// (expanded to every term between), and relative forms resolved against `day`.
// Returns [] unless at least two terms have already started.
export function olderTerm(question, jurisdiction, day) {
  if (typeof question !== "string" || typeof day !== "string" || !TERM_JURISDICTIONS.has(jurisdiction)) return null;
  const match = question.match(/(?:上上|前前)一?屆/);
  if (!match) return null;
  const base = COUNCIL_TERM_2022[jurisdiction], year = Number(day.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  const anchorYear = day.slice(5, 10) >= "12-25" ? year : year - 1;
  const term = base + Math.floor((anchorYear - 2022) / 4) - 2;
  const start = 2022 - 4 * (base - term);
  if (term < 1 || start < 2010) return null;
  return { phrase: match[0], term, from: `${start}-12-25`, to: `${start + 4}-12-24` };
}

export function askedCouncilTerms(question, jurisdiction, day, { termsWithYear = false } = {}) {
  if (typeof question !== "string" || typeof day !== "string"
    || !TERM_JURISDICTIONS.has(jurisdiction)) return [];
  const text = question.replace(/\s+/g, "");
  if (!termsWithYear && CALENDAR_YEAR_RE.test(text)) return [];
  const base = COUNCIL_TERM_2022[jurisdiction];
  const startYear = term => 2022 - 4 * (base - term);
  // The term holding `day` is computed, not scanned: a day before 12-25 still
  // belongs to the term that started the previous year, and no future cap applies.
  const year = Number(day.slice(0, 4));
  const anchorYear = day.slice(5, 10) >= "12-25" ? year : year - 1;
  const current = Number.isInteger(year) ? base + Math.floor((anchorYear - 2022) / 4) : null;
  const found = namedTermNumbers(text);
  const older = olderTerm(text, jurisdiction, day);
  if (older !== null) found.add(older.term);
  if (current !== null) {
    const count = relativeTermCount(text);
    if (count !== null) for (let n = 0; n < count; n++) found.add(current - n);
    if (PREV_TERM_RE.test(text)) found.add(current - 1);
    if (CURR_TERM_RE.test(text)) found.add(current);
  }
  const terms = [...found]
    .filter(n => n >= 1 && startYear(n) >= 2010 && `${startYear(n)}-12-25` <= day)
    .sort((a, b) => a - b)
    .map(n => {
      const start = startYear(n), end = `${start + 4}-12-24`;
      return { term: n, from: `${start}-12-25`, to: end < day ? end : day };
    });
  return terms.length < 2 ? [] : terms;
}

// A new council term starts 12-25 but its transcripts arrive months later: while
// the newest term still has no stored records, a relative phrase (本屆, 這兩屆)
// must count back from the previous term instead of reaching into the empty one.
// Returns { current, from } — the term holding `day` and its YYYY-12-25 start —
// or null when the phrase is unambiguous, already explicit, or out of range.
export function relativeTermContext(question, jurisdiction, day) {
  if (typeof question !== "string" || typeof day !== "string"
    || !TERM_JURISDICTIONS.has(jurisdiction)) return null;
  const text = question.replace(/\s+/g, "");
  if (CALENDAR_YEAR_RE.test(text) || /提案|議案|法案|修法/.test(text)) return null;
  if (!CURR_TERM_RE.test(text) && relativeTermCount(text) === null) return null;
  const base = COUNCIL_TERM_2022[jurisdiction];
  const year = Number(day.slice(0, 4));
  const anchorYear = day.slice(5, 10) >= "12-25" ? year : year - 1;
  const current = Number.isInteger(year) ? base + Math.floor((anchorYear - 2022) / 4) : null;
  if (current === null || current - 2 < 1) return null;
  const named = namedTermNumbers(text);
  if (named.has(current)) return null;
  return { current, from: `${2022 - 4 * (base - current)}-12-25` };
}

// Decides whether a relative phrase should count back from the previous term:
// catalog-only kinds (transcript / written interpellation titles, dates and
// councilors, no police reply) do not prove the new term has answers. `pin`
// stays true while the new term has no council_qa row but the previous term
// does; catalog-only cities like Kaohsiung keep the old any-row behaviour.
export async function newTermStatus(db, { city, from, previousFrom, day, catalogCounts }) {
  const grouped = await db.prepare("SELECT kind, COUNT(*) AS n FROM records WHERE jurisdiction = ? AND event_date >= ? AND event_date <= ? AND kind IN ('council_qa','council_transcript','council_written_interpellation') GROUP BY kind")
    .bind(city, from, day).all();
  const rows = Array.isArray(grouped?.results) ? grouped.results : [];
  if (rows.length === 0) return { pin: true, catalog: 0 };
  if (rows.some(row => row?.kind === "council_qa")) return { pin: false, catalog: 0 };
  const catalog = rows.reduce((sum, row) => sum + Number(row?.n ?? 0), 0);
  if (catalogCounts === true) return { pin: false, catalog };
  const found = await db.prepare("SELECT 1 AS found FROM records WHERE jurisdiction = ? AND event_date >= ? AND event_date < ? AND kind = 'council_qa' LIMIT 1")
    .bind(city, previousFrom, from).first();
  return found ? { pin: true, catalog } : { pin: false, catalog };
}

// Rewrites relative term phrases into explicit term numbers counted back from
// the previous term: 這兩屆 -> 第3屆、第4屆, 本屆 -> 第4屆 (when current is 5).
// 上一屆/前屆 only pins when the same question also said 本屆 — decided from the
// original text before any replacement runs. 第N屆 written by the user stays.
export function pinRelativeTerms(question, current) {
  if (typeof question !== "string" || !Number.isSafeInteger(current)) return question;
  const hadCurrent = CURR_TERM_RE.test(question);
  let text = question
    .replace(new RegExp(RELATIVE_TERMS_SOURCE, "g"), phrase => {
      const terms = [];
      for (let n = Math.max(1, current - relativeTermCount(phrase)); n < current; n++) terms.push(`第${n}屆`);
      return terms.join("、");
    })
    .replace(/本屆|今屆|這一?屆/g, `第${current - 1}屆`);
  if (hadCurrent) text = text.replace(/(?:上上|前前)一?屆/g, `第${current - 3}屆`)
    .replace(/(?:上|前)一?屆/g, `第${current - 2}屆`);
  return text;
}

// Removes every term phrase and the 分屆/各屆/排名 markers so they cannot
// leak into the search keyword when a question names several terms.
export function stripCouncilTerms(question) {
  if (typeof question !== "string") return question;
  return question.replace(/\s+/g, "")
    .replace(RANGE_RE, "")
    .replace(LIST_RE, "")
    .replace(REPEAT_RE, "")
    .replace(NEXT_RE, "")
    .replace(new RegExp(RELATIVE_TERMS_SOURCE, "g"), "")
    .replace(/(?:上上|前前)一?屆/g, "")
    .replace(/(?:上|前)一?屆/g, "")
    .replace(/本屆|今屆|這一?屆/g, "")
    .replace(/分屆|各屆|排名/g, "");
}

const recordDay = record => typeof record?.event_date === "string" ? record.event_date.slice(0, 10) : "";

const proposerNames = record => typeof record?.proposer === "string"
  ? [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[一-鿿]{2,5}$/.test(name)))]
  : [];

const clipTitle = value => {
  const chars = [...String(value ?? "").replace(/[「」\r\n\u2028\u2029]/g, " ")];
  return chars.length > 30 ? chars.slice(0, 30).join("") + "…" : chars.join("");
};

// One { text, record_ids } per group, in the group's own order: dated count,
// then the top-5 councilor ranking for that term only. An empty term is stated
// openly instead of being filled with another term's records.
export function councilTermSentences(groups, question) {
  if (!Array.isArray(groups)) return [];
  return groups.map(group => {
    const { term, from, to, more } = group ?? {};
    const seen = new Set();
    let counted = [];
    for (const record of Array.isArray(group?.records) ? group.records : []) {
      if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
        || !INTERPELLATION_KINDS.includes(record.kind)
        || seen.has(record.id)) continue;
      const day = recordDay(record);
      if (day === "" || day < from || day > to) continue;
      seen.add(record.id);
      counted.push(record);
    }
    const { topics, kept, excluded } = askedTopicSplit(counted, question);
    counted = kept;
    if (counted.length === 0 && excluded.length > 0) {
      return { text: `第${term}屆（${from} 至 ${to}）本站查不到質詢摘錄提到「${topics.join("、")}」的質詢紀錄，不能據此認定這一屆沒有議員質詢。${askedTopicNote(topics, excluded.length)}`, record_ids: [] };
    }
    if (counted.length === 0) {
      return { text: `第${term}屆（${from} 至 ${to}）本站查不到符合條件的質詢紀錄，不能據此認定這一屆沒有議員質詢。`, record_ids: [] };
    }
    const days = counted.map(recordDay).sort();
    const oldest = days[0], newest = days[days.length - 1];
    const byName = new Map();
    for (const record of counted) {
      for (const name of proposerNames(record)) {
        const entry = byName.get(name) ?? { name, count: 0, records: [] };
        entry.count += 1;
        entry.records.push(record);
        byName.set(name, entry);
      }
    }
    const shown = [...byName.values()].map(entry => {
      const sorted = [...entry.records].sort((a, b) => recordDay(b).localeCompare(recordDay(a)) || b.id - a.id);
      return { ...entry, newest: sorted[0] };
    }).sort((a, b) => b.count - a.count || recordDay(b.newest).localeCompare(recordDay(a.newest)))
      .slice(0, 5);
    const itemOf = entry => {
      const topics = POLICE_SUBTOPIC_TERMS
        .map((word, index) => ({ word, index, count: entry.records.filter(record => typeof record.title === "string" && record.title.includes(word)).length }))
        .filter(hit => hit.count > 0 && !GENERIC_TERMS.has(hit.word))
        .sort((a, b) => b.count - a.count || a.index - b.index)
        .slice(0, 3);
      const topicsText = topics.length > 0 ? topics.map(hit => `${hit.word} ${hit.count} 筆`).join("、") + "，" : "";
      return `${entry.name} ${entry.count} 筆（${topicsText}最近 ${recordDay(entry.newest)}「${clipTitle(entry.newest.title)}」）`;
    };
    const n = counted.length;
    let text = `第${term}屆（${from} 至 ${to}）本站查到 ${n} 筆${more === true ? "以上" : ""}質詢紀錄，日期 ${oldest} 至 ${newest}`;
    if (shown.length > 0) text += `；提問最多的議員：${shown.map(itemOf).join("；")}`;
    text += "。";
    if (more === true) text += `只統計這一屆最新的 ${n} 筆。`;
    text += askedTopicNote(topics, excluded.length);
    const record_ids = shown.length > 0
      ? [...new Set(shown.map(entry => entry.newest.id))]
      : [[...counted].sort((a, b) => recordDay(b).localeCompare(recordDay(a)) || b.id - a.id)[0].id];
    return { text, record_ids };
  });
}
