import { FIELDS, TERM_SQL, SESSION_SQL } from "./national.js";
import { asksLatestSession } from "./national-forecast.js";
import { canonicalName } from "./national-name-variants.js";

const SELECT = FIELDS.map(field => `r.${field}`).join(",");
const CASE_NUMBER = /^第\s*(\d+)\s*屆\s*第\s*(\d+)\s*次\s*(定期會|臨時會)\s*(.*)$/;
const SESSION_ASKED = /第([0-9]+|[一二三四五六七八九十]{1,3})屆第([0-9]+|[一二三四五六七八九十]{1,3})次/;
const TERM_ASKED = /第([0-9]+|[一二三四五六七八九十]{1,3})屆/;
const BILL_INTENT = /結果|決議|審查|審議|通過|研究辦理|送市府|會期|第[0-9一二三四五六七八九十]+屆/;
const NOT_BILL_SESSION = /質詢|問過|被問|怎麼答|如何答|答復|答覆|回應|回覆|立法院|立委|六都|可能|下一?個?會期/;
const CALENDAR_PERIOD = /(?:20\d{2}|1[01]\d)年|今年|去年|前年|半年|個月/;
const OUTCOME_TERMS = ["研究辦理", "送市府", "照案通過", "修正通過", "退回", "撤回"];
const SUBJECT_STRIP = /警消環衛|委員會|警察局|警察|警政|警局|治安|臺中市?|議會|議案|提案|決議|審查|審議|結果|研究辦理|研究|辦理|送|市府|政府|會期|通過|照案|修正|退回|撤回|情形/g;
const NO_REVIEW_RESULT = "尚無審議結果";
const LIMIT_TEXT = { title: 30, outcome: 24, proposer: 20 };
const LIMIT_FULL = { title: 60, outcome: 40, proposer: 20 };

const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function sessionNumber(token) {
  if (/^[0-9]+$/.test(token)) return Number(token);
  const chars = [...token];
  if (chars.length === 1) return chars[0] === "十" ? 10 : (CN_DIGITS[chars[0]] ?? NaN);
  if (chars.length === 2) {
    if (chars[0] === "十") return CN_DIGITS[chars[1]] === undefined ? NaN : 10 + CN_DIGITS[chars[1]];
    if (chars[1] === "十") return CN_DIGITS[chars[0]] === undefined ? NaN : CN_DIGITS[chars[0]] * 10;
    return NaN;
  }
  if (chars.length === 3 && chars[1] === "十" && CN_DIGITS[chars[0]] !== undefined && CN_DIGITS[chars[2]] !== undefined)
    return CN_DIGITS[chars[0]] * 10 + CN_DIGITS[chars[2]];
  return NaN;
}

export function billSessionRequest(question, filters, councilor) {
  if (typeof question !== "string" || filters?.jurisdiction !== "臺中市") return null;
  const compact = question.replace(/\s+/g, "");
  if (!/議案|提案/.test(compact)) return null;
  if (!/警察|警政|警局|治安/.test(compact)) return null;
  if (!BILL_INTENT.test(compact)) return null;
  if (NOT_BILL_SESSION.test(compact)) return null;
  if (CALENDAR_PERIOD.test(compact)) return null;
  const outcome = OUTCOME_TERMS.find(term => compact.includes(term)) ?? null;
  let session = null;
  const sessionMatch = compact.match(SESSION_ASKED);
  if (sessionMatch !== null) {
    const term = sessionNumber(sessionMatch[1]), number = sessionNumber(sessionMatch[2]);
    if (Number.isFinite(term) && Number.isFinite(number))
      session = { term, number, type: compact.includes("臨時會") ? "臨時會" : "定期會" };
  }
  let term = null;
  if (session === null) {
    const termMatch = compact.match(TERM_ASKED);
    if (termMatch !== null) {
      const parsed = sessionNumber(termMatch[1]);
      if (Number.isFinite(parsed)) term = parsed;
    }
  }
  const councilorName = typeof councilor === "string" && councilor !== "" ? councilor : null;
  let q = typeof filters?.q === "string" ? filters.q : "";
  if (councilorName !== null) q = q.split(councilorName).join(" ");
  const terms = q.replace(SUBJECT_STRIP, " ").split(/[\s\p{P}\p{S}]+/u)
    .filter(piece => [...piece].length >= 2);
  return { outcome, session, term, latest: session === null && term === null && asksLatestSession(question), councilor: councilorName, terms };
}

export async function fetchTxgPoliceBills(db) {
  const result = await db.prepare(`SELECT ${SELECT} FROM records r WHERE r.source_id = 'N-COUNCIL-TXG' AND r.kind = 'bill' AND r.committee LIKE '%-警察' ORDER BY ${TERM_SQL} DESC, ${SESSION_SQL} DESC, r.id DESC LIMIT 500`).all();
  if (result?.success === false || !Array.isArray(result?.results)) throw new Error("police bills query failed");
  return result.results;
}

const clip = (value, limit) => {
  const cleaned = String(value ?? "").replace(/「/g, "『").replace(/」/g, "』").trim();
  const chars = [...cleaned];
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : cleaned;
};

export function billSessionSentences(rows, request) {
  if (!Array.isArray(rows) || request === null || typeof request !== "object") return null;
  const parsed = [];
  for (const row of rows) {
    if (row === null || typeof row !== "object" || typeof row.case_number !== "string") continue;
    const match = row.case_number.match(CASE_NUMBER);
    if (match === null) continue;
    parsed.push({ row, term: Number(match[1]), number: Number(match[2]), type: match[3], bill: match[4].trim() });
  }
  if (parsed.length === 0) return null;
  let pool = parsed;
  let oneSession = false;
  if (request.latest === true) {
    let best = null;
    for (const entry of pool) {
      if (entry.type !== "定期會") continue;
      if (best === null || entry.term > best.term || (entry.term === best.term && entry.number > best.number)) best = entry;
    }
    if (best === null) return null;
    pool = pool.filter(entry => entry.type === "定期會" && entry.term === best.term && entry.number === best.number);
    oneSession = true;
  }
  const askedSession = request.session === null || typeof request.session !== "object" ? null : request.session;
  if (askedSession !== null) {
    pool = pool.filter(entry => entry.term === askedSession.term && entry.number === askedSession.number && entry.type === askedSession.type);
    oneSession = true;
    if (pool.length === 0) {
      return { sentences: [{ text: `本站沒有收錄臺中市議會第${askedSession.term}屆第${askedSession.number}次${askedSession.type}的警察類議案。`, record_ids: [] }], records: [] };
    }
  } else if (Number.isSafeInteger(request.term)) {
    pool = pool.filter(entry => entry.term === request.term);
    if (pool.length === 0) {
      return { sentences: [{ text: `本站沒有收錄臺中市議會第${request.term}屆的警察類議案。`, record_ids: [] }], records: [] };
    }
  }
  const councilor = typeof request.councilor === "string" && request.councilor !== "" ? request.councilor : null;
  if (councilor !== null) {
    pool = pool.filter(entry => typeof entry.row.proposer === "string" && canonicalName(entry.row.proposer).includes(canonicalName(councilor)));
    if (pool.length === 0) return null;
  }
  const terms = Array.isArray(request.terms) ? request.terms.filter(term => typeof term === "string" && term !== "") : [];
  if (terms.length > 0) {
    pool = pool.filter(entry => typeof entry.row.title === "string" && terms.every(term => entry.row.title.includes(term)));
    if (pool.length === 0) return null;
  }
  const base = pool;
  const n = base.length;
  const outcome = typeof request.outcome === "string" && request.outcome !== "" ? request.outcome : null;
  const outcomeOf = entry => (typeof entry.row.outcome === "string" ? entry.row.outcome : "").replace(/\s+/g, "");
  const hits = outcome === null ? base : base.filter(entry => outcome === "送市府"
    ? /送市府|送請市府|研究辦理/.test(outcomeOf(entry))
    : outcomeOf(entry).includes(outcome));
  const k = hits.length;
  const scope = oneSession
    ? `臺中市議會第${base[0].term}屆第${base[0].number}次${base[0].type}的${councilor === null ? "" : `${councilor}議員提案的`}警察類議案`
    : Number.isSafeInteger(request.term)
      ? `臺中市議會第${request.term}屆的${councilor === null ? "" : `${councilor}議員提案的`}警察類議案`
      : `臺中市議會各會期的${councilor === null ? "" : `${councilor}議員提案的`}警察類議案`;
  const item = (entry, limits) => {
    const parts = [];
    const proposer = typeof entry.row.proposer === "string" ? entry.row.proposer.trim() : "";
    const resolved = typeof entry.row.outcome === "string" ? entry.row.outcome.trim() : "";
    if (proposer !== "") parts.push(`提案人 ${clip(proposer, limits.proposer)}`);
    parts.push(resolved === "" ? NO_REVIEW_RESULT : `結果「${clip(resolved, limits.outcome)}」`);
    const prefix = oneSession ? "" : `第${entry.term}屆第${entry.number}次${entry.type} `;
    return `${prefix}${entry.bill}「${clip(entry.row.title, limits.title)}」（${parts.join("，")}）`;
  };
  const listing = (prefix, entries, suffix = "。") => {
    const text = `${prefix}${entries.map(entry => item(entry, LIMIT_TEXT)).join("；")}${suffix}`;
    const full = `${prefix}${entries.map(entry => item(entry, LIMIT_FULL)).join("；")}${suffix}`;
    const sentence = { text, record_ids: entries.map(entry => entry.row.id) };
    if (full !== text) sentence.source_text = full;
    return sentence;
  };
  const sentences = [];
  if (outcome !== null && k === 0) {
    sentences.push({ text: `${scope}，本站收錄 ${n} 案，沒有決議「${outcome}」的議案。`, record_ids: base.slice(0, 12).map(entry => entry.row.id) });
  } else {
    sentences.push(listing(outcome === null
      ? `${scope}，本站收錄 ${n} 案：`
      : `${scope}，本站收錄 ${n} 案，其中決議「${outcome}」的有 ${k} 案：`, hits.slice(0, 6)));
    if (k > 6) {
      sentences.push(listing("其他議案：", hits.slice(6, 12), k > 12 ? `；另有 ${k - 12} 案未列出。` : "。"));
    }
  }
  if (n >= 2) {
    const groups = new Map();
    base.forEach((entry, index) => {
      const raw = typeof entry.row.outcome === "string" ? entry.row.outcome.trim() : "";
      let label = raw === "" ? NO_REVIEW_RESULT : raw.split("；", 1)[0].trim().replace(/。+$/, "");
      if ([...label].length > 20) label = [...label].slice(0, 20).join("");
      if (label === "") label = NO_REVIEW_RESULT;
      const group = groups.get(label);
      if (group === undefined) groups.set(label, { count: 1, first: index });
      else group.count += 1;
    });
    const ranked = [...groups.entries()].sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first);
    const rest = ranked.slice(6).reduce((sum, [, group]) => sum + group.count, 0);
    const parts = ranked.slice(0, 6).map(([label, group]) => `${label} ${group.count} 案`);
    if (rest > 0) parts.push(`其他 ${rest} 案`);
    sentences.push({ text: `這 ${n} 案的審議結果：${parts.join("、")}。`, record_ids: base.slice(0, 12).map(entry => entry.row.id) });
  }
  sentences.push({ text: "議案官方資料沒有標示日期，會期依案號判斷；市府後續辦理情形本站公開資料查不到。", record_ids: [] });
  const cited = new Set();
  for (const sentence of sentences) for (const id of sentence.record_ids) cited.add(id);
  const records = [];
  const seen = new Set();
  for (const entry of base) {
    if (!cited.has(entry.row.id) || seen.has(entry.row.id)) continue;
    seen.add(entry.row.id);
    records.push(entry.row);
  }
  return { sentences, records };
}
