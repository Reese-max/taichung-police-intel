// A council session (第N屆第N次定期會/臨時會) is stored inside case_number — or, for the
// Kaohsiung catalog (source_id N-COUNCIL-KHH-CAT), at the start of title. These helpers read
// the session a question names and the sessions stored labels carry. national.js imports this
// file, so it may only import national-council-type.js (never national.js: import cycle).

export const NUM = "[0-9０-９]{1,2}|[一二三四五六七八九十]{1,3}";
// 定期會/定期大會/會期 are regular sessions; 臨時會/臨時大會 are extra.
const EXPLICIT_RE = new RegExp(`(?:第(${NUM})屆的?)?第(${NUM})次(定期大會|定期會|臨時大會|臨時會|會期)`);
const RELATIVE_RE = /(?:上上|最近|最新|上|前|這|本|此)一?[個次]?(?:會期|定期會|定期大會)/g;
const ORDINAL_RE = new RegExp(`第(?:${NUM})次`, "g");
const LABEL_RE = new RegExp(`第(${NUM})屆第(${NUM})次(定期大會|定期會|臨時大會|臨時會)`);
// Bill questions keep their own session handling; 下次/每個/各會期 and 可能/預測 phrasing
// talks about sessions that have not happened yet or about every session, not one named session.
export const EXCLUDED = /提案|議案|法案|修法|上上|每個會期|各會期|下次|下一次|下會期|下個會期|下一個會期|可能被問|會被問|可能問|可能會問|預測/;
const SESSION_EXCLUDED = new RegExp(EXCLUDED.source.replace("|上上", ""));

const CHINESE_DIGIT = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export function numeral(value) {
  if (/^[0-9０-９]+$/.test(value)) {
    const n = Number([...value].map(char => /[０-９]/.test(char) ? char.charCodeAt(0) - 0xFF10 : char).join(""));
    return n >= 1 && n <= 99 ? n : NaN;
  }
  const chars = [...value];
  if (chars.length === 1) return chars[0] === "十" ? 10 : CHINESE_DIGIT[chars[0]] ?? NaN;
  if (chars.length === 2 && chars[0] === "十") return CHINESE_DIGIT[chars[1]] === undefined ? NaN : 10 + CHINESE_DIGIT[chars[1]];
  if (chars.length === 2 && chars[1] === "十") return CHINESE_DIGIT[chars[0]] === undefined ? NaN : CHINESE_DIGIT[chars[0]] * 10;
  if (chars.length === 3 && chars[1] === "十" && CHINESE_DIGIT[chars[0]] !== undefined && CHINESE_DIGIT[chars[2]] !== undefined) return CHINESE_DIGIT[chars[0]] * 10 + CHINESE_DIGIT[chars[2]];
  return NaN;
}

export function sessionKey(session) {
  return `${session.term}-${session.number}-${session.type}`;
}

export function parseSessionKey(text) {
  const match = typeof text === "string" ? text.match(/^([1-9]\d?)-([1-9]\d?)-(regular|extra)$/) : null;
  if (match === null) return null;
  return { term: Number(match[1]), number: Number(match[2]), type: match[3] };
}

export function sessionLabel(session) {
  return `第${session.term}屆第${session.number}次${session.type === "regular" ? "定期會" : "臨時會"}`;
}

// The needle matches case_number labels 第4屆第8次定期會 and catalog titles 第4屆第8次定期大會 alike.
export function sessionNeedle(session) {
  return `第${session.term}屆第${session.number}次${session.type === "regular" ? "定期" : "臨時"}`;
}

// Taipei oral Q&A labels zero-pad session numbers below 10 (第14屆第08次定期大會), so a stored
// label may spell the same session either way; case_number matching tries both spellings.
export function sessionNeedles(session) {
  const needles = [sessionNeedle(session)];
  if (session.number < 10) {
    const padded = sessionNeedle({ ...session, number: String(session.number).padStart(2, "0") });
    if (!needles.includes(padded)) needles.push(padded);
  }
  return needles;
}

export function sessionUrlNeedles(session) {
  const chinese = n => {
    const digits = "一二三四五六七八九";
    return (n >= 20 ? digits[Math.floor(n / 10) - 1] : "") + (n >= 10 ? "十" : "") + (n % 10 ? digits[n % 10 - 1] : "");
  };
  return [sessionNeedle(session), sessionNeedle({ ...session, term: chinese(session.term), number: chinese(session.number) })].map(encodeURIComponent);
}

// Finds the one session phrase a question names. Matching is whitespace-insensitive, but
// phrase, start and end refer to the original text, so callers quote and strip what was
// actually written. Ambiguous questions (two 第N次, two relative forms, or
// explicit+relative) return null.
function findSession(question) {
  const positions = [];
  for (let i = 0; i < question.length; i++) if (!/\s/.test(question[i])) positions.push(i);
  const text = positions.map(i => question[i]).join("");
  if (SESSION_EXCLUDED.test(text)) return null;
  if ([...text.matchAll(ORDINAL_RE)].length > 1) return null;
  const explicit = EXPLICIT_RE.exec(text);
  const relatives = [...text.matchAll(RELATIVE_RE)];
  if (relatives.length > 1 || (explicit !== null && relatives.length > 0)) return null;
  const span = match => {
    const start = positions[match.index], end = positions[match.index + match[0].length - 1] + 1;
    return { start, end, phrase: question.slice(start, end) };
  };
  if (explicit !== null) {
    const number = numeral(explicit[2]);
    const term = explicit[1] === undefined ? null : numeral(explicit[1]);
    if (!Number.isFinite(number) || (explicit[1] !== undefined && !Number.isFinite(term))) return null;
    const { start, end, phrase } = span(explicit);
    return { start, end,
      asked: { phrase, relative: false, term, number, type: /臨時/.test(explicit[3]) ? "extra" : "regular" } };
  }
  if (relatives.length === 1) {
    const { start, end, phrase } = span(relatives[0]);
    return { start, end, asked: { phrase, relative: true, ...(relatives[0][0].startsWith("上上") ? { older: true } : {}) } };
  }
  return null;
}

export function askedCouncilSession(question) {
  if (typeof question !== "string") return null;
  return findSession(question)?.asked ?? null;
}

export function stripCouncilSession(text) {
  if (typeof text !== "string") return text;
  const found = findSession(text);
  if (found === null) return text;
  return text.slice(0, found.start) + text.slice(found.end);
}

// The first 第N屆第N次定期/臨時 phrase in a stored label names its session; later 第N次
// ordinals (高雄目錄的「第23次會議」) belong to the meeting inside that session, not to it.
function parseSessionLabel(label) {
  if (typeof label !== "string") return null;
  const match = LABEL_RE.exec(label.replace(/\s+/g, ""));
  if (match === null) return null;
  const term = numeral(match[1]), number = numeral(match[2]);
  if (!Number.isFinite(term) || !Number.isFinite(number)) return null;
  return { term, number, type: /臨時/.test(match[3]) ? "extra" : "regular" };
}

// Resolves the session a question names against stored labels of one city over the last
// 1100 days: relative phrases land on the newest regular session that has council_qa rows
// (catalog-only kinds do not prove a session has answers); an explicit 第N屆第N次 names its
// session even when nothing was stored for it.
export async function storedCouncilSessions(db, { city, day }) {
  const since = new Date(Date.parse(day + "T00:00:00Z") - 1100 * 86400000).toISOString().slice(0, 10);
  const grouped = await db.prepare("SELECT CASE WHEN source_id = 'N-COUNCIL-KHH-CAT' THEN title WHEN source_id = 'N-COUNCIL-TNN-QA' THEN substr(official_url, 1, instr(official_url || '#', '#') - 1) ELSE case_number END AS label, kind, MIN(event_date) AS first, MAX(event_date) AS last, COUNT(*) AS n FROM records WHERE jurisdiction = ? AND event_date >= ? AND event_date <= ? AND kind IN ('council_qa','council_transcript','council_written_interpellation') GROUP BY label, kind")
    .bind(city, since, day).all();
  const rows = Array.isArray(grouped?.results) ? grouped.results : [];
  const sessions = new Map();
  let unlabelledTainanQa = false;
  for (const row of rows) {
    const isTainanUrl = typeof row?.label === "string" && row.label.startsWith("https://www.tncc.gov.tw/");
    let label = row?.label;
    if (isTainanUrl) {
      try { label = decodeURIComponent(label); } catch { label = null; }
    }
    const session = parseSessionLabel(label);
    if (session === null && isTainanUrl && row.kind === "council_qa") unlabelledTainanQa = true;
    if (session === null) continue;
    const key = sessionKey(session);
    const entry = sessions.get(key) ?? { session, first: row.first, last: row.last, qa: false };
    if (typeof row.first === "string" && (typeof entry.first !== "string" || row.first < entry.first)) entry.first = row.first;
    if (typeof row.last === "string" && (typeof entry.last !== "string" || row.last > entry.last)) entry.last = row.last;
    if (row.kind === "council_qa") entry.qa = true;
    sessions.set(key, entry);
  }
  return { rowCount: rows.length, sessions, unlabelledTainanQa };
}

export function newestRegularSessions(sessions) {
  const regular = [...sessions.values()].filter(entry => entry.session.type === "regular");
  const withQa = regular.filter(entry => entry.qa);
  return (withQa.length ? withQa : regular)
    .sort((a, b) => b.session.term - a.session.term || b.session.number - a.session.number)
    .map(entry => entry.session);
}

export async function resolveCouncilSession(db, { asked, city, day } = {}) {
  const { rowCount, sessions, unlabelledTainanQa } = await storedCouncilSessions(db, { city, day });
  if (rowCount === 0) return { status: "none" };
  if (sessions.size === 0) return { status: "unlabelled" };
  const newest = entries => entries.sort((a, b) => b.session.term - a.session.term || b.session.number - a.session.number)[0];
  let resolved;
  if (asked.relative === true) {
    const session = newestRegularSessions(sessions)[0];
    if (!session) return { status: "unlabelled" };
    if (asked.older === true) {
      const target = session.number > 1
        ? { ...session, number: session.number - 1 }
        : [...sessions.values()].filter(entry => entry.session.type === "regular" && entry.session.term === session.term - 1)
          .sort((a, b) => b.session.number - a.session.number)[0]?.session;
      if (!target) return { status: "unlabelled" };
      const entry = sessions.get(sessionKey(target));
      return { status: "ok", session: target, first: entry?.first ?? null, last: entry?.last ?? null, newest: session };
    }
    resolved = sessions.get(sessionKey(session));
  } else if (asked.term !== null) {
    resolved = sessions.get(sessionKey({ term: asked.term, number: asked.number, type: asked.type }))
      ?? (unlabelledTainanQa ? null : { session: { term: asked.term, number: asked.number, type: asked.type }, first: null, last: null });
    if (resolved === null) return { status: "unlabelled" };
  } else {
    resolved = newest([...sessions.values()].filter(entry => entry.session.number === asked.number && entry.session.type === asked.type));
    if (resolved === undefined) {
      if (unlabelledTainanQa) return { status: "unlabelled" };
      const term = Math.max(...[...sessions.values()].map(entry => entry.session.term));
      resolved = { session: { term, number: asked.number, type: asked.type }, first: null, last: null };
    }
  }
  return { status: "ok", session: resolved.session, first: resolved.first ?? null, last: resolved.last ?? null };
}
