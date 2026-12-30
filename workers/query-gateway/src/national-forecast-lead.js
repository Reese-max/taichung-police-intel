import { councilQaIntentPrefix, BILL_REFERRAL_KINDS, LATEST_DAY_PREFIX, REPEAT_PREFIX, meetingTypeFromQuestion, asksLatestMeeting, asksLatestSession, asksTermGrowth, catalogMeetingKeywords, withoutReviewMeetings, CATALOG_EVERY_DATE_PREFIX } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";
import { COUNCIL_TOPIC_LABELS, councilTopicLabels, rankCouncilTopics } from "./national-topic-terms.js";
import { askedTopicSplit, askedTopicNote } from "./national-asked-topic.js";

const FORECAST_PREFIX = "依本頁質詢問答排序，議員較常問警察局的警政詞：";
const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警"]);
const TERMS = POLICE_SUBTOPIC_TERMS
  .map((term, index) => ({ term, index }))
  .filter(entry => !GENERIC_TERMS.has(entry.term));

const COUNT_TOKEN = "[0-9]{1,2}|[０-９]{1,2}|[一二兩三四五六七八九十]{1,3}";
const BEFORE_COUNT_PATTERN = new RegExp(`前(${COUNT_TOKEN})(?:名|大)`);
const TOPIC_COUNT_PATTERN = new RegExp(`(${COUNT_TOKEN})(?:個|大|項)(?:警政|治安)?(?:議題|主題|話題)`);
const CHINESE_DIGITS = { "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };

function parseCountToken(token) {
  if (/^[0-9]{1,2}$/.test(token)) return Number(token);
  if (/^[０-９]{1,2}$/.test(token)) {
    return Number([...token].map(char => char.charCodeAt(0) - 0xFF10).join(""));
  }
  const chars = [...token];
  if (chars.length === 1) return token === "十" ? 10 : (CHINESE_DIGITS[token] ?? NaN);
  if (chars[0] === "十") {
    if (chars.length === 2 && chars[1] !== "十") return 10 + (CHINESE_DIGITS[chars[1]] ?? NaN);
    return NaN;
  }
  const first = CHINESE_DIGITS[chars[0]];
  if (first === undefined || chars[1] !== "十") return NaN;
  if (chars.length === 2) return first * 10;
  const last = CHINESE_DIGITS[chars[2]];
  return last === undefined ? NaN : first * 10 + last;
}

// A forecast question can ask for a specific number of topics (前五名, 2個議題);
// parse that count so the lead lists exactly what was asked, defaulting to 3.
export function requestedTopicCount(question) {
  if (typeof question !== "string") return null;
  const compact = question.replace(/\s+/g, "");
  const match = compact.match(BEFORE_COUNT_PATTERN) ?? compact.match(TOPIC_COUNT_PATTERN);
  if (match === null) return null;
  const value = parseCountToken(match[1]);
  if (!Number.isSafeInteger(value) || value < 1 || value > 10) return null;
  return value;
}

// Forecast questions get a direct first sentence: the most-asked police topics
// in this page's council Q&A records, optionally scoped to a named councilor.
export function forecastLeadSentence(records, question) {
  if (councilQaIntentPrefix(question) !== FORECAST_PREFIX) return null;
  if (asksHowPoliceAnswered(question)) return null;
  if (!Array.isArray(records)) return null;
  let qa = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.title === "string");
  let written = false;
  if (qa.length === 0) {
    qa = records.filter(record => record !== null && typeof record === "object"
      && Number.isSafeInteger(record.id) && record.kind === "council_written_interpellation"
      && typeof record.title === "string");
    written = qa.length > 0;
  }
  if (qa.length === 0) return null;
  const compact = question.replace(/\s+/g, "");
  let councilor = null;
  for (const record of qa) {
    if (typeof record.proposer !== "string") continue;
    const found = record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
      .find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  let pool = qa;
  if (councilor !== null) {
    pool = qa.filter(record => typeof record.proposer === "string" && record.proposer.includes(councilor));
  }
  let ranked = rankCouncilTopics(pool);
  let fallbackName = null;
  let fallbackRecords = null;
  if (councilor !== null && ranked.length === 0) {
    fallbackName = councilor;
    fallbackRecords = pool;
    pool = qa;
    councilor = null;
    ranked = rankCouncilTopics(pool);
  }
  if (ranked.length === 0) return null;
  // A term every title shares (e.g. the searched topic) tops the ranking but
  // forecasts nothing; split it out and rank only the other co-asked topics.
  let universal = null;
  let rest = ranked;
  if (fallbackName === null && pool.length >= 2
    && ranked.some(entry => entry.count === pool.length)
    && ranked.some(entry => entry.count < pool.length)) {
    universal = ranked.filter(entry => entry.count === pool.length);
    rest = ranked.filter(entry => entry.count < pool.length);
  }
  const requested = requestedTopicCount(question);
  const limit = requested ?? 3;
  const shown = rest.slice(0, limit);
  const items = shown.map(({ term, count }) => `${term}（${count} 筆）`).join("、");
  const basis = written ? "依過去書面質詢次數推估，" : "依過去質詢次數推估，";
  const prefix = councilor !== null
    ? `${basis}${councilor}議員最可能再問`
    : `${basis}最可能再被問的警政議題是`;
  const label = written ? "書面質詢" : "質詢";
  const sharedPrefix = universal === null ? null
    : `${basis}${councilor === null ? "" : `${councilor}議員`}本頁 ${pool.length} 筆${label}標題都含${universal.map(entry => `「${entry.term}」`).join("、")}；除此之外，${councilor === null ? "最可能再被問的警政議題是" : `${councilor}議員最可能再問`}`;
  const shortfall = requested !== null && rest.length < requested
    ? `（本頁只找到 ${rest.length} 個，少於問的 ${requested} 個）`
    : "";
  const note = fallbackName === null ? null
    : `${fallbackName}議員在本頁的 ${fallbackRecords.length} 筆${label}標題沒有可計數的警政詞，以上改計全部議員`;
  const text = note === null
    ? `${sharedPrefix ?? prefix}${items}${shortfall}。`
    : `${prefix}${items}；${note}。`;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !shownTerms.some(term => councilTopicLabels(record.title).includes(term))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  if (fallbackRecords !== null) {
    for (const record of fallbackRecords) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  const day = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const latestDated = term => {
    let best = null;
    for (const record of pool) {
      if (!councilTopicLabels(record.title).includes(term) || day(record) === "") continue;
      if (best === null || day(record) > day(best)) best = record;
    }
    return best;
  };
  const cutTitle = value => {
    const cleaned = value.replace(/[「」\r\n]/g, " ").replace(/\s+/g, " ").trim();
    const chars = Array.from(cleaned);
    return chars.length > 60 ? `${chars.slice(0, 59).join("")}…` : cleaned;
  };
  let hasBasis = false;
  const sourceItems = shown.map(({ term, count }) => {
    const record = latestDated(term);
    if (record === null) return `${term}（${count} 筆）`;
    hasBasis = true;
    return `${term}（${count} 筆，最近 ${day(record)}「${cutTitle(record.title)}」）`;
  });
  const sourceText = note === null
    ? `${sharedPrefix ?? prefix}${sourceItems.join("、")}${shortfall}。`
    : `${prefix}${sourceItems.join("、")}；${note}。`;
  return hasBasis ? { text, source_text: sourceText, record_ids } : { text, record_ids };
}

export function applyForecastLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = forecastLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

const COUNCILOR_RANK_PREFIX = "依本頁質詢問答，提問議員與質詢日期：";
const COUNCILOR_RANK_KINDS = new Set(["council_qa", "council_written_interpellation"]);
const COUNCILOR_RANK_QUESTION = /哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/;

// Shared eligibility + ranking for which-councilor questions: the councilors
// who asked the most records on this page, each with their latest date.
function rankCouncilors(records, question) {
  if (typeof question !== "string") return null;
  if (councilQaIntentPrefix(question) !== COUNCILOR_RANK_PREFIX) return null;
  if (!COUNCILOR_RANK_QUESTION.test(question.replace(/\s+/g, ""))) return null;
  if (asksHowPoliceAnswered(question)) return null;
  if (!Array.isArray(records)) return null;
  const { topics, kept, excluded } = askedTopicSplit(records, question);
  const eligibleRecords = records => {
    const eligible = [];
    for (const record of records) {
      if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
        || !COUNCILOR_RANK_KINDS.has(record.kind) || typeof record.proposer !== "string") continue;
      const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
        .map(name => name.replace(/議員$/, ""))
        .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
      if (names.length === 0) continue;
      const date = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
        ? record.event_date.slice(0, 10) : "";
      eligible.push({ id: record.id, names, date, record });
    }
    return eligible;
  };
  const eligible = eligibleRecords(kept);
  const excludedEligible = eligibleRecords(excluded);
  if (eligible.length === 0 && excludedEligible.length === 0) return null;
  const stats = new Map();
  eligible.forEach((entry, index) => {
    for (const name of entry.names) {
      let stat = stats.get(name);
      if (stat === undefined) {
        stat = { name, count: 0, date: "", first: index };
        stats.set(name, stat);
      }
      stat.count += 1;
      if (entry.date !== "" && entry.date > stat.date) stat.date = entry.date;
    }
  });
  const ranked = [...stats.values()].sort((a, b) => b.count - a.count
    || (a.date === "" ? (b.date === "" ? 0 : 1) : b.date === "" ? -1 : b.date.localeCompare(a.date))
    || a.first - b.first);
  return { eligible, stats, ranked, topics, excluded: excludedEligible };
}

// Which-councilor questions get a direct first sentence: the councilors who
// asked the most records on this page, each with their latest question date.
export function councilorRankLeadSentence(records, question) {
  const rank = rankCouncilors(records, question);
  if (rank === null) return null;
  const { eligible, stats, ranked, topics, excluded } = rank;
  const note = askedTopicNote(topics, excluded.length);
  if (eligible.length === 0) return { text: `依本頁紀錄，查不到質詢摘錄提到「${topics.join("、")}」的議員。${note}`, record_ids: [] };
  const shown = ranked.slice(0, 5);
  const items = shown.map(({ name, count, date }) =>
    date === "" ? `${name}（${count} 筆）` : `${name}（${count} 筆，最近 ${date}）`).join("、");
  const text = `依本頁 ${eligible.length} 筆質詢紀錄，共 ${stats.size} 位議員提問，筆數最多的是${items}。${note}`;
  const shownNames = new Set(shown.map(entry => entry.name));
  const seen = new Set();
  const record_ids = [];
  for (const entry of eligible) {
    if (seen.has(entry.id) || !entry.names.some(name => shownNames.has(name))) continue;
    seen.add(entry.id);
    record_ids.push(entry.id);
  }
  return { text, record_ids };
}

export function applyCouncilorRankLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorRankLeadSentence(records, question);
  if (lead === null) return sentences;
  if (askedTopicSplit(records, question).excluded.length > 0) {
    sentences = sentences.filter(sentence => typeof sentence?.text !== "string" || !sentence.text.startsWith(COUNCILOR_RANK_PREFIX));
  }
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// Right after the councilor rank lead, name each of the top three councilors'
// newest titled record so the reader can tell their questions apart.
export function councilorRankExamplesSentence(records, question) {
  const rank = rankCouncilors(records, question);
  if (rank === null) return null;
  const { eligible, ranked } = rank;
  const cut = value => {
    const cleaned = value.replace(/[「」\r\n]/g, " ").replace(/\s+/g, " ").trim();
    const chars = Array.from(cleaned);
    return chars.length > 30 ? `${chars.slice(0, 29).join("")}…` : cleaned;
  };
  const items = [];
  const record_ids = [];
  for (const { name } of ranked.slice(0, 3)) {
    let best = null;
    for (const entry of eligible) {
      if (!entry.names.includes(name)) continue;
      if (typeof entry.record.title !== "string" || entry.record.title.trim() === "") continue;
      if (best === null || (entry.date !== "" && (best.date === "" || entry.date > best.date))) best = entry;
    }
    if (best === null) continue;
    const title = cut(best.record.title);
    items.push(best.date === "" ? `${name}（日期未標示）「${title}」` : `${name} ${best.date}「${title}」`);
    if (!record_ids.includes(best.id)) record_ids.push(best.id);
  }
  if (items.length === 0) return null;
  return { text: `這幾位議員最近問的題目：${items.join("；")}。`, record_ids };
}

export function applyCouncilorRankExamples(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorRankLeadSentence(records, question);
  const examples = councilorRankExamplesSentence(records, question);
  if (lead === null || examples === null) return sentences;
  const index = sentences.findIndex(sentence => sentence?.text === lead.text);
  if (index === -1) return sentences;
  return [...sentences.slice(0, index + 1), examples, ...sentences.slice(index + 1)];
}

export function billResultLeadSentence(records, question) {
  if (typeof question !== "string") return null;
  const compact = question.replace(/\s+/g, "");
  if (!compact.includes("議案") || !/結果|決議|審查|通過/.test(compact)) return null;
  if (asksHowPoliceAnswered(question) || !Array.isArray(records)) return null;
  const referral = compact.includes("研究辦理") || compact.includes("送市府");
  let eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && BILL_REFERRAL_KINDS.includes(record.kind)
    && typeof record.outcome === "string" && record.outcome.trim() !== ""
    && (!referral || /研究辦理|送市府/.test(record.outcome.replace(/\s+/g, ""))));
  if (eligible.length === 0) return null;
  let scope = "";
  if (asksLatestSession(question)) {
    const jurisdictions = new Set(eligible.map(record =>
      typeof record.jurisdiction === "string" ? record.jurisdiction.trim() : ""));
    if (jurisdictions.size <= 1) {
      const sessions = new Map();
      let newest = null;
      for (const record of eligible) {
        if (typeof record.case_number !== "string") continue;
        const match = record.case_number.match(/^第\s*(\d+)\s*屆\s*第\s*(\d+)\s*次\s*定期會/);
        if (!match) continue;
        const session = { term: Number.parseInt(match[1]), number: Number.parseInt(match[2]) };
        sessions.set(record, session);
        if (newest === null || session.term > newest.term
          || (session.term === newest.term && session.number > newest.number)) newest = session;
      }
      if (newest !== null) {
        eligible = eligible.filter(record => {
          const session = sessions.get(record);
          return session !== undefined && session.term === newest.term && session.number === newest.number;
        });
        scope = `（依議案案號判斷最近一個會期：第${newest.term}屆第${newest.number}次定期會）`;
      }
    }
  }
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const shown = [...eligible].sort((a, b) => date(b).localeCompare(date(a))).slice(0, 3);
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const item = (record, limit) => {
    const title = cut(typeof record.title === "string" ? record.title : "", limit);
    return `${date(record)}${title ? `「${title}」` : "（無標題）"}結果「${cut(record.outcome, limit)}」`;
  };
  const label = referral ? "決議送市府研究辦理的議案" : "有審查結果的議案";
  const build = limit => `依本頁 ${eligible.length} 筆${label}${scope}，最近的是：${shown.map(record => item(record, limit)).join("；")}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(record => record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyBillResultLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = billResultLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

export function latestMeetingLeadSentence(records, question) {
  if (typeof question !== "string" || councilQaIntentPrefix(question) !== LATEST_DAY_PREFIX
    || asksHowPoliceAnswered(question) || question.replace(/\s+/g, "").includes("議案")
    || !Array.isArray(records)) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    && typeof record.title === "string" && record.title.trim() !== "");
  const compact = question.replace(/\s+/g, "");
  if (eligible.length === 0) return writtenLatestMeetingLead(records, compact);
  let councilor = null;
  for (const record of eligible) {
    if (typeof record.proposer !== "string") continue;
    const found = record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
      .find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  let pool = councilor === null ? eligible : eligible.filter(record =>
    typeof record.proposer === "string" && record.proposer.includes(councilor));
  if (pool.length === 0) {
    councilor = null;
    pool = eligible;
  }
  const type = meetingTypeFromQuestion(question);
  if (typeof type === "string" && type !== "") {
    const typed = pool.filter(record => typeof record.case_number === "string" && record.case_number.includes(type));
    if (typed.length > 0) pool = typed;
  }
  const day = pool.reduce((latest, record) => record.event_date.slice(0, 10) > latest ? record.event_date.slice(0, 10) : latest, "");
  const sameDay = pool.filter(record => record.event_date.slice(0, 10) === day);
  const label = sameDay.find(record => typeof record.case_number === "string" && record.case_number.trim() !== "")?.case_number.trim() ?? "";
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const shown = [];
  const seen = new Set();
  for (const record of sameDay) {
    const title = record.title.trim();
    if (seen.has(title)) continue;
    seen.add(title);
    if (shown.length < 3) shown.push({ title, id: record.id });
  }
  const who = councilor ? `${councilor}議員` : "";
  const build = limit => `${who}最近一次質詢警察局是 ${day}${label ? `（${cut(label, limit)}）` : ""}，${councilor ? "" : "議員"}問了${shown.map(entry => `「${cut(entry.title, limit)}」`).join("、")}${sameDay.length > shown.length ? `等 ${sameDay.length} 筆` : ""}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(entry => entry.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

// Pages whose records are only written interpellations (Taipei, New Taipei)
// have no council_qa rows, so the latest-meeting lead falls back to them.
function writtenLatestMeetingLead(records, compact) {
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_written_interpellation"
      || typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      || typeof record.title !== "string" || record.title.trim() === "") continue;
    const names = typeof record.proposer === "string"
      ? [...new Set(record.proposer.split(/[、，,；;\s]+/)
        .map(name => name.replace(/議員$/, ""))
        .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))]
      : [];
    eligible.push({ record, names });
  }
  if (eligible.length === 0) return null;
  let councilor = null;
  for (const entry of eligible) {
    const found = entry.names.find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  const pool = councilor === null ? eligible
    : eligible.filter(entry => entry.names.includes(councilor));
  const day = pool.reduce((latest, entry) => {
    const date = entry.record.event_date.slice(0, 10);
    return date > latest ? date : latest;
  }, "");
  const sameDay = pool.filter(entry => entry.record.event_date.slice(0, 10) === day);
  const shown = [];
  const seen = new Set();
  for (const entry of sameDay) {
    const title = entry.record.title.trim();
    if (seen.has(title)) continue;
    seen.add(title);
    if (shown.length < 3) shown.push(entry);
  }
  const more = sameDay.length > shown.length ? `等 ${sameDay.length} 筆` : "";
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const build = limit => {
    if (councilor !== null) {
      return `${councilor}議員最近一次書面質詢是 ${day}，問了${shown.map(entry => `「${cut(entry.record.title, limit)}」`).join("、")}${more}。`;
    }
    const items = shown.map(entry =>
      `${entry.names.length > 0 ? `${entry.names[0]}議員` : "議員"}問「${cut(entry.record.title, limit)}」`);
    return `最近一次書面質詢是 ${day}，${items.join("、")}${more}。`;
  };
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(entry => entry.record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyLatestMeetingLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = latestMeetingLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// Catalog meeting-type narrowing: questions about 業務質詢 or 部門質詢 map to
// the Kaohsiung catalog's 警消衛環 label even without that literal term.
export { catalogMeetingKeywords };

// Councils whose site only stores catalog records (kind "council_transcript",
// no per-question titles) get a lead with the latest date, meeting label and
// listed councilors — never record titles, per the Kaohsiung catalog rule.
export function catalogLatestMeetingLeadSentence(records, question) {
  if (typeof question !== "string" || !asksLatestMeeting(question) || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (compact.includes("議案")) return null;
  if (records.some(record => record !== null && typeof record === "object" && record.kind === "council_qa")) return null;
  records = withoutReviewMeetings(records, question);
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      || typeof record.proposer !== "string") continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    eligible.push({ id: record.id, day: record.event_date.slice(0, 10), case_number: record.case_number, names });
  }
  if (eligible.length === 0) return null;
  const keywords = catalogMeetingKeywords(compact);
  let pool = eligible;
  if (keywords.length > 0) {
    const typed = eligible.filter(record => typeof record.case_number === "string"
      && keywords.some(keyword => record.case_number.includes(keyword)));
    if (typed.length > 0) pool = typed;
  }
  const day = pool.reduce((latest, record) => record.day > latest ? record.day : latest, "");
  const sameDay = pool.filter(record => record.day === day);
  const labels = [...new Set(sameDay.map(record => typeof record.case_number === "string" ? record.case_number.trim() : "")
    .filter(label => label !== ""))];
  const label = labels.length <= 2 ? labels.join("、") : `${labels.slice(0, 2).join("、")}等 ${labels.length} 種場次`;
  const names = [...new Set(sameDay.flatMap(record => record.names))];
  const text = `最近一次是 ${day}${label ? `，場次：${label}` : ""}，列名議員：${names.slice(0, 40).join("、")}${names.length > 40 ? `等 ${names.length} 位` : ""}；本站只收目錄資料，發言與答復內容請開官方原文查閱。`;
  const record_ids = [...new Set(sameDay.map(record => record.id))];
  return { text, record_ids };
}

export function applyCatalogLatestMeetingLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogLatestMeetingLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// Kaohsiung catalog titles open with the council session, e.g.
// 第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢.
const CATALOG_SESSION_LABEL = /第[0-9一二三四五六七八九十]+屆第[0-9一二三四五六七八九十]+次(?:定期|臨時)大?會/;
const CATALOG_DAY_WORDING = /每一?場|場場|每一?天|每日/;

// A catalog session lead counts 會期, not days; the apply helpers use this to
// drop the contradicting day-count sentence.
export function isCatalogSessionLead(text) {
  return typeof text === "string" && /^(?:本頁|本次查詢) \d+ 個會期（/.test(text);
}

// Session mode for repeat questions on catalog councils: one session's
// 業務質詢 runs over several days, so a councilor counts once per 會期.
function catalogEverySessionLead(pool, more) {
  const sessions = new Map();
  let unlabeled = 0;
  for (const record of pool) {
    if (record.session === null) {
      unlabeled += 1;
      continue;
    }
    const earliest = sessions.get(record.session);
    if (earliest === undefined || record.day < earliest) sessions.set(record.session, record.day);
  }
  const ordered = [...sessions.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]))
    .map(([label]) => label);
  const counted = new Set(more ? ordered.slice(1) : ordered);
  if (counted.size < 2) return null;
  const labels = ordered.filter(label => counted.has(label));
  const n = labels.length;
  const first = labels[0];
  const last = labels[n - 1];
  const stats = new Map();
  pool.forEach((record, index) => {
    if (record.session === null || !counted.has(record.session)) return;
    for (const name of record.names) {
      let stat = stats.get(name);
      if (stat === undefined) {
        stat = { name, sessions: new Set(), latest: record.day, first: index };
        stats.set(name, stat);
      }
      stat.sessions.add(record.session);
      if (record.day > stat.latest) stat.latest = record.day;
    }
  });
  const skipped = unlabeled > 0 ? `；另有 ${unlabeled} 筆未標示會期，未計入` : "";
  const note = "；本站只收目錄資料，發言與答復內容請開官方原文查閱。";
  let shownNames;
  let text;
  const every = [...stats.values()].filter(stat => stat.sessions.size === n);
  if (every.length > 0) {
    shownNames = every.slice(0, 40).map(stat => stat.name);
    text = `本頁 ${n} 個會期（${first} 至 ${last}）每個會期都列名的議員：${shownNames.join("、")}${every.length > 40 ? `等 ${every.length} 位` : ""}${skipped}${note}`;
  } else {
    const shown = [...stats.values()]
      .map(stat => ({ name: stat.name, count: stat.sessions.size, latest: stat.latest, first: stat.first }))
      .sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.first - b.first)
      .slice(0, 3);
    shownNames = shown.map(group => group.name);
    text = `本頁 ${n} 個會期（${first} 至 ${last}）沒有議員在每個會期都列名，列名會期最多的是${shown.map(group => `${group.name}（${group.count} 個會期）`).join("、")}${skipped}${note}`;
  }
  const shownSet = new Set(shownNames);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (record.session === null || !counted.has(record.session)) continue;
    if (seen.has(record.id) || !record.names.some(name => shownSet.has(name))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

// Catalog-only repeat questions get a direct first sentence: councilors listed
// on every meeting day in this page's transcript records (or the top three by
// day count) — never record titles, per the Kaohsiung catalog rule.
export function catalogEveryMeetingLeadSentence(records, question, { more = false } = {}) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (councilQaIntentPrefix(question) !== REPEAT_PREFIX
    || !/哪(?:些|位|幾位|一位)(?:市)?議員|誰/.test(compact)
    || asksHowPoliceAnswered(question)
    || compact.includes("議案")) return null;
  if (records.some(record => record !== null && typeof record === "object" && record.kind === "council_qa")) return null;
  records = withoutReviewMeetings(records, question);
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      || typeof record.proposer !== "string") continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    const session = typeof record.title === "string"
      ? (record.title.replace(/\s+/g, "").match(CATALOG_SESSION_LABEL)?.[0] ?? null)
      : null;
    eligible.push({ id: record.id, day: record.event_date.slice(0, 10), case_number: record.case_number, names, session });
  }
  const keywords = catalogMeetingKeywords(compact);
  let pool = eligible;
  if (keywords.length > 0) {
    const typed = eligible.filter(record => typeof record.case_number === "string"
      && keywords.some(keyword => record.case_number.includes(keyword)));
    if (typed.length > 0) pool = typed;
  }
  const sessionLabels = new Set();
  for (const record of pool) if (record.session !== null) sessionLabels.add(record.session);
  if (sessionLabels.size >= 2 && !CATALOG_DAY_WORDING.test(compact)) {
    return catalogEverySessionLead(pool, more);
  }
  const days = new Set(pool.map(record => record.day));
  if (days.size < 2) return null;
  const sorted = [...days].sort();
  const earliest = sorted[0];
  const latest = sorted[sorted.length - 1];
  const stats = new Map();
  pool.forEach((record, index) => {
    for (const name of record.names) {
      let stat = stats.get(name);
      if (stat === undefined) {
        stat = { name, days: new Set(), first: index };
        stats.set(name, stat);
      }
      stat.days.add(record.day);
    }
  });
  const note = "；本站只收目錄資料，發言與答復內容請開官方原文查閱。";
  let shownNames;
  let text;
  const every = [...stats.values()].filter(stat => stat.days.size === days.size);
  if (every.length > 0) {
    shownNames = every.slice(0, 10).map(stat => stat.name);
    text = `本頁 ${days.size} 個質詢日（${earliest} 至 ${latest}）每次都列名的議員：${shownNames.join("、")}${every.length > 10 ? `等 ${every.length} 位` : ""}${note}`;
  } else {
    const shown = [...stats.values()]
      .map(stat => ({ name: stat.name, count: stat.days.size, latest: [...stat.days].sort().at(-1), first: stat.first }))
      .sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.first - b.first)
      .slice(0, 3);
    shownNames = shown.map(group => group.name);
    text = `本頁 ${days.size} 個質詢日（${earliest} 至 ${latest}）沒有議員每次都列名，列名日期最多的是${shown.map(group => `${group.name}（${group.count} 個日期）`).join("、")}${note}`;
  }
  const shownSet = new Set(shownNames);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !record.names.some(name => shownSet.has(name))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyCatalogEveryMeetingLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogEveryMeetingLeadSentence(records, question);
  if (lead === null) return sentences;
  const kept = isCatalogSessionLead(lead.text)
    ? sentences.filter(sentence => typeof sentence?.text !== "string"
        || !sentence.text.startsWith(CATALOG_EVERY_DATE_PREFIX))
    : sentences;
  const first = kept[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...kept.slice(1)];
  }
  return [lead, ...kept];
}

const HISTORY_LISTING_REQUEST = /(?:質詢|提問|發言)(?:紀錄|記錄|內容|清單|列表|情形)|列出|整理|彙整|(?:問過|質詢過)(?:警察局|警局|警方)?的(?:事|題目|問題|議題)/;
const HISTORY_LISTING_EXCLUDED = /有沒有|有無|是否|曾否|嗎|幾次|多少次|幾回|幾筆|多少筆|幾件|多少件|次數|筆數|最早|第一次|首次|哪(?:些|位|一位|幾位|幾個|個)(?:市|縣)?議員|誰問|誰質詢/;
const HISTORY_DATE_PREFIX = "質詢問答（依日期由新到舊）：";

export function councilorHistoryLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  const asksTopics = /問過|提過|質詢過|問了|質詢了|曾經?(?:質詢|問)|關心|關注|質詢(?:警察局|警局|警方)?(?:什麼|哪些|哪幾|哪方面)|問(?:警察局|警局|警方)?些?(?:什麼|哪些|哪幾|哪方面)/.test(compact)
    && /什麼|哪些|哪幾|哪方面/.test(compact);
  const listing = !asksTopics && HISTORY_LISTING_REQUEST.test(compact) && !HISTORY_LISTING_EXCLUDED.test(compact);
  if (!(asksTopics || listing) || asksHowPoliceAnswered(question)) return null;
  const prefix = councilQaIntentPrefix(question);
  const allowedPrefixes = new Set(asksTopics
    ? [null, HISTORY_DATE_PREFIX]
    : [null, HISTORY_DATE_PREFIX, COUNCILOR_RANK_PREFIX]);
  if (!allowedPrefixes.has(prefix)) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && COUNCILOR_RANK_KINDS.has(record.kind)
    && typeof record.title === "string" && record.title.trim() !== ""
    && typeof record.proposer === "string")
    .map(record => ({ ...record, names: [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))] }));
  const councilor = eligible.flatMap(record => record.names).find(name => compact.includes(name));
  if (councilor === undefined) return null;
  const pool = eligible.filter(record => record.names.includes(councilor));
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const sorted = [...pool].sort((a, b) => date(b).localeCompare(date(a)));
  const seen = new Set();
  const shown = sorted.filter(record => {
    const title = record.title.trim();
    if (seen.has(title)) return false;
    seen.add(title);
    return true;
  }).slice(0, 3);
  const dates = pool.map(date).filter(Boolean).sort();
  const earliest = dates[0];
  const latest = dates.at(-1);
  const range = dates.length === 0 ? "" : earliest === latest ? `（${latest}）` : `（${earliest} 至 ${latest}）`;
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const item = (record, limit) => `${date(record) || "日期未標示"}「${cut(record.title, limit)}」`;
  const build = limit => `${councilor}議員在本頁有 ${pool.length} 筆質詢紀錄${range}，最近問的是：${shown.map(record => item(record, limit)).join("、")}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(record => record.id);
  if (dates.length > 0) {
    const earliestId = pool.find(record => date(record) === earliest).id;
    if (!record_ids.includes(earliestId)) record_ids.push(earliestId);
  }
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyCouncilorHistoryLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorHistoryLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// The history lead only lists the newest titles; for "which topics did this
// councilor ask about" add a second sentence with the most-asked police terms.
export function councilorHistoryTopicsSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  if (councilorHistoryLeadSentence(records, question) === null) return null;
  const compact = question.replace(/\s+/g, "");
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && COUNCILOR_RANK_KINDS.has(record.kind)
    && typeof record.title === "string" && record.title.trim() !== ""
    && typeof record.proposer === "string")
    .map(record => ({ ...record, names: [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))] }));
  const councilor = eligible.flatMap(record => record.names).find(name => compact.includes(name));
  if (councilor === undefined) return null;
  const pool = eligible.filter(record => record.names.includes(councilor));
  const ranked = rankCouncilTopics(pool);
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, count }) => `「${term}」${count} 筆`).join("、");
  const text = `${councilor}議員這 ${pool.length} 筆質詢紀錄中最常出現的警政議題是${items}。`;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id) || !shownTerms.some(term => councilTopicLabels(record.title).includes(term))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyCouncilorHistoryTopics(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorHistoryLeadSentence(records, question);
  const topics = councilorHistoryTopicsSentence(records, question);
  if (lead === null || topics === null || sentences[0]?.text !== lead.text) return sentences;
  return [sentences[0], topics, ...sentences.slice(1)];
}

// Repeat-question intents get a direct first sentence: the councilor-topic
// pairs asked on the most different dates in this page's council Q&A records.
export function repeatAskerLeadSentence(records, question) {
  if (typeof question !== "string") return null;
  if (councilQaIntentPrefix(question) !== REPEAT_PREFIX) return null;
  if (asksHowPoliceAnswered(question)) return null;
  if (!Array.isArray(records)) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_qa"
      || typeof record.title !== "string" || record.title.trim() === ""
      || typeof record.proposer !== "string"
      || typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)) continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    eligible.push({ id: record.id, title: record.title, names, day: record.event_date.slice(0, 10) });
  }
  if (eligible.length === 0) return null;
  const compact = question.replace(/\s+/g, "");
  let councilor = null;
  for (const record of eligible) {
    const found = record.names.find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  const rank = pool => {
    const groups = new Map();
    pool.forEach((record, index) => {
      for (const name of record.names) {
        for (const term of councilTopicLabels(record.title)) {
          const termIndex = COUNCIL_TOPIC_LABELS.indexOf(term);
          const key = JSON.stringify([name, term]);
          let group = groups.get(key);
          if (group === undefined) {
            group = { name, term, index: termIndex, days: new Set(), first: index };
            groups.set(key, group);
          }
          group.days.add(record.day);
        }
      }
    });
    return [...groups.values()]
      .filter(group => group.days.size >= 2)
      .map(group => ({ ...group, count: group.days.size, latest: [...group.days].sort().at(-1) }))
      .sort((a, b) => b.count - a.count
        || b.latest.localeCompare(a.latest)
        || a.index - b.index
        || a.first - b.first);
  };
  let pool = eligible;
  if (councilor !== null) {
    const own = eligible.filter(record => record.names.includes(councilor));
    if (rank(own).length > 0) pool = own;
  }
  const ranked = rank(pool);
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(group => `${group.name}議員問「${group.term}」${group.count} 次（最近 ${group.latest}）`).join("、");
  const text = `在不同日期重複問同一警政議題最多的是${items}。`;
  const seen = new Set();
  const record_ids = [];
  for (const record of pool) {
    if (seen.has(record.id)
      || !shown.some(group => record.names.includes(group.name) && councilTopicLabels(record.title).includes(group.term))) continue;
    seen.add(record.id);
    record_ids.push(record.id);
  }
  return { text, record_ids };
}

export function applyRepeatAskerLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = repeatAskerLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// Term-growth questions get a direct first sentence: the police topics whose
// record count grew most between the older and newer halves of this page.
export function termGrowthLeadSentence(records, question) {
  if (typeof question !== "string") return null;
  if (!asksTermGrowth(question)) return null;
  if (asksHowPoliceAnswered(question)) return null;
  if (!Array.isArray(records)) return null;
  const dated = records.filter(record =>
    record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id)
    && typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date));
  const sorted = dated.map((record, order) => ({ record, order }))
    .sort((a, b) => {
      const aDay = a.record.event_date.slice(0, 10), bDay = b.record.event_date.slice(0, 10);
      return aDay < bDay ? -1 : aDay > bDay ? 1 : a.order - b.order;
    })
    .map(entry => entry.record);
  const n = sorted.length;
  if (n < 4) return null;
  const older = sorted.slice(0, Math.floor(n / 2));
  const recent = sorted.slice(Math.floor(n / 2));
  const matchText = record => {
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (record.kind !== "council_qa") return title;
    const colon = title.indexOf("：");
    return colon === -1 ? title : title.slice(colon + 1);
  };
  const olderTexts = older.map(matchText);
  const recentTexts = recent.map(matchText);
  const ranked = TERMS
    .map(({ term, index }) => ({
      term,
      index,
      olderCount: olderTexts.filter(text => text.includes(term)).length,
      recentCount: recentTexts.filter(text => text.includes(term)).length,
    }))
    .map(entry => ({ ...entry, growth: entry.recentCount - entry.olderCount }))
    .filter(entry => entry.growth > 0)
    .sort((a, b) => b.growth - a.growth || b.recentCount - a.recentCount || a.index - b.index);
  if (ranked.length === 0) return null;
  const shown = ranked.slice(0, 3);
  const items = shown.map(({ term, olderCount, recentCount }) =>
    `「${term}」（${olderCount}→${recentCount} 筆）`).join("、");
  const text = `依本頁 ${n} 筆有日期紀錄，較新 ${recent.length} 筆（${recent[0].event_date.slice(0, 10)} 起）比較舊 ${older.length} 筆增加最多的警政議題是${items}。`;
  const shownTerms = shown.map(entry => entry.term);
  const seen = new Set();
  const record_ids = [];
  for (const record of recent) {
    if (seen.has(record.id)) continue;
    if (shownTerms.some(term => matchText(record).includes(term))) {
      seen.add(record.id);
      record_ids.push(record.id);
    }
  }
  return { text, record_ids };
}

export function applyTermGrowthLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = termGrowthLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}

// Yes/no "has this councilor asked about X" questions get a direct first
// sentence: 有, the matching record count and date range, and the newest item.
export function councilorAskedYesNoLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (!/有沒有|有無|是否|曾否|嗎/.test(compact)) return null;
  if (!/問過|質詢過|提過|(?:有沒有|有無|是否|曾否)(?:曾經?)?(?:質詢|問|提)/.test(compact)) return null;
  if (/什麼|哪些|哪幾|哪方面/.test(compact) || COUNCILOR_RANK_QUESTION.test(compact)
    || asksHowPoliceAnswered(question)) return null;
  const prefix = councilQaIntentPrefix(question);
  if (prefix !== null && prefix !== COUNCILOR_RANK_PREFIX) return null;
  const eligible = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && COUNCILOR_RANK_KINDS.has(record.kind)
    && typeof record.title === "string" && record.title.trim() !== ""
    && typeof record.proposer === "string")
    .map(record => ({ record, names: [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))] }));
  let councilor = null;
  for (const entry of eligible) {
    const found = entry.names.find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  if (councilor === null) return null;
  const pool = eligible.filter(entry => entry.names.includes(councilor)).map(entry => entry.record);
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const newest = [...pool].sort((a, b) => date(b).localeCompare(date(a)))[0];
  const dates = pool.map(date).filter(Boolean).sort();
  const earliest = dates[0];
  const latest = dates.at(-1);
  const range = dates.length === 0 ? "" : earliest === latest ? `（${latest}）` : `（${earliest} 至 ${latest}）`;
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const item = limit => date(newest) !== ""
    ? `${date(newest)}「${cut(newest.title, limit)}」`
    : `「${cut(newest.title, limit)}」（日期未標示）`;
  const build = limit => `有。${councilor}議員在本頁符合條件的紀錄中有 ${pool.length} 筆質詢紀錄${range}，最近一筆是 ${item(limit)}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = [newest.id];
  if (dates.length > 0) {
    const earliestId = pool.find(record => date(record) === earliest).id;
    if (!record_ids.includes(earliestId)) record_ids.push(earliestId);
  }
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyCouncilorAskedYesNoLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = councilorAskedYesNoLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}
