import { councilSynonyms } from "./national-synonyms.js";
import { canonicalName, nameSpellings, proposerMatch } from "./national-name-variants.js";
import { BILL_KINDS, INTERPELLATION_KINDS, COUNCIL_MEETINGS } from "./national-council-type.js";
import { DISTRICTS_BY_CITY, districtCondition } from "./national-district.js";
import { PRECINCT_NAMES, precinctSpellings } from "./national-precinct.js";
import { parseSessionKey, sessionNeedle, sessionNeedles, sessionUrlNeedles } from "./national-council-session.js";
// Public metadata only. The national store is independent of publication snapshots.
export const FIELDS = "id source_id kind jurisdiction external_id title case_number event_date authority official_url provider_url license rights_class fetched_at proposer cosigners committee outcome".split(" ");
const SELECT = FIELDS.map(field => `r.${field}`).join(",");
const project = row => Object.fromEntries(FIELDS.map(field => [field, row[field] ?? null]));
const positiveId = value => /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function encodeBase64Url(value) {
  return btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function encodeCursor(row) {
  return encodeBase64Url({ date: row.event_date, id: row.id });
}

export function encodeRecentCursor(row) {
  return encodeBase64Url({ sort: "recent", id: row.id });
}

export function encodeTermCursor(row) {
  return encodeBase64Url({ sort: "term", term: row.sort_term, session: row.sort_session, id: row.id });
}

function decodeCursor(value, sort) {
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(value)) throw new Error("invalid cursor");
  const cursor = JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/")));
  if (!cursor || typeof cursor !== "object" || Array.isArray(cursor)
      || typeof cursor.id !== "number" || !positiveId(cursor.id)) throw new Error("invalid cursor");
  const keys = Object.keys(cursor).sort().join(",");
  if (sort === "recent") {
    if (keys !== "id,sort" || cursor.sort !== "recent") throw new Error("invalid cursor");
  } else if (sort === "term" || cursor.sort === "term") {
    if (keys !== "id,session,sort,term" || cursor.sort !== "term"
        || !Number.isSafeInteger(cursor.term) || cursor.term < 0
        || !Number.isSafeInteger(cursor.session) || cursor.session < 0) throw new Error("invalid cursor");
  } else if (keys !== "date,id" || (cursor.date !== null && !validDate(cursor.date))) throw new Error("invalid cursor");
  return cursor;
}

// Totals are computed when at least one search term has 3+ chars (full-text MATCH).
// Queries made only of 1–2 char terms get a capped count only with a jurisdiction filter and a next page.
// A topic=police filter also gets a capped total and facet because it is bounded by police_records.
// A short term with scope=council gets a capped total and facet because it is bounded by COUNCIL_KINDS.
// A first page that already holds every result reports its exact row count instead.
const TOTAL_CAP = 1000;
// Taipei open cases (未結案) belong to the current term, so they sort above every numbered term.
export const TERM_SQL = "(CASE WHEN substr(r.case_number,1,3) = '未結案' THEN 999 WHEN substr(r.case_number,1,1) = '第' AND instr(r.case_number,'屆') > 2 THEN CAST(substr(r.case_number,2,instr(r.case_number,'屆') - 2) AS INTEGER) ELSE 0 END)";
export const SESSION_SQL = "(CASE WHEN instr(r.case_number,'屆') > 0 AND instr(r.case_number,'次') > instr(r.case_number,'屆') THEN CAST(replace(substr(r.case_number,instr(r.case_number,'屆') + 1,instr(r.case_number,'次') - instr(r.case_number,'屆') - 1),'第','') AS INTEGER) WHEN instr(r.case_number,'屆') > 0 AND instr(r.case_number,'會期') > instr(r.case_number,'屆') THEN CAST(replace(substr(r.case_number,instr(r.case_number,'屆') + 1,instr(r.case_number,'會期') - instr(r.case_number,'屆') - 1),'第','') AS INTEGER) ELSE 0 END)";
const COUNCIL_KINDS = ["bill", "bill_gov", "bill_other", "ly_bill", "ly_interp", "council_transcript", "council_written_interpellation", "council_qa"];
const SIX_MUNICIPALITIES = ["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"];

function searchQuery(params, feed = false, maxLimit = 50) {
  const conditions = [], values = [];
  const q = (params.get("q") || "").trim();
  if (q.length > 1000 || q.includes("\0")) throw new Error("invalid q");
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  if (terms.length > 5) throw new Error("invalid q");
  const longTerms = terms.filter(term => [...term].length >= 3);
  const shortTerms = terms.filter(term => [...term].length < 3);
  const scopeCouncil = params.get("scope") === "council";
  const councilTypes = params.getAll("council_type");
  if (councilTypes.length > 1 || (councilTypes.length === 1
    && (!scopeCouncil || !["bill", "interpellation"].includes(councilTypes[0])))) throw new Error("invalid council type");
  const councilType = councilTypes[0];
  if (longTerms.length > 0) {
    if (scopeCouncil) {
      const jurisdiction = params.get("jurisdiction");
      const hasJurisdiction = typeof jurisdiction === "string" && jurisdiction !== "";
      for (const term of longTerms) {
        const synonyms = councilSynonyms(term);
        const extra = synonyms.map(() => " OR instr(title, ?) > 0 OR instr(outcome, ?) > 0").join("");
        const match = synonyms.length ? `(instr(outcome, ?) > 0${extra})` : "instr(outcome, ?) > 0";
        conditions.push(`r.id IN (SELECT rowid FROM records_fts WHERE records_fts MATCH ? UNION SELECT id FROM records WHERE kind = 'council_qa'${hasJurisdiction ? " AND jurisdiction = ?" : ""} AND ${match})`);
        values.push('"' + term.replaceAll('"', '""') + '"');
        if (hasJurisdiction) values.push(jurisdiction);
        values.push(term, ...synonyms.flatMap(synonym => [synonym, synonym]));
      }
    } else {
      conditions.push("r.id IN (SELECT rowid FROM records_fts WHERE records_fts MATCH ?)");
      values.push(longTerms.map(t => '"' + t.replaceAll('"', '""') + '"').join(" AND "));
    }
  }
  for (const term of shortTerms) {
    if (scopeCouncil) {
      const synonyms = councilSynonyms(term);
      const extra = synonyms.map(() => " OR instr(r.title, ?) > 0 OR instr(r.outcome, ?) > 0").join("");
      const match = synonyms.length ? `(instr(r.outcome, ?) > 0${extra})` : "instr(r.outcome, ?) > 0";
      conditions.push(`(r.title LIKE ? ESCAPE '\\' OR (r.kind = 'council_qa' AND ${match}))`);
      values.push(`%${term.replace(/[\\%_]/g, "\\$&")}%`, term, ...synonyms.flatMap(synonym => [synonym, synonym]));
    } else {
      conditions.push("r.title LIKE ? ESCAPE '\\'");
      values.push(`%${term.replace(/[\\%_]/g, "\\$&")}%`);
    }
  }
  for (const key of ["jurisdiction", "kind", "source_id"]) {
    if (params.has(key)) {
      const value = params.get(key);
      if (!value || value.length > 100) throw new Error("invalid filter");
      conditions.push(`r.${key} = ?`);
      values.push(value);
    }
  }
  if (params.has("topic")) {
    const topics = params.getAll("topic");
    if (topics.length !== 1 || topics[0] !== "police") throw new Error("invalid topic");
    // Kaohsiung 警消衛環 transcripts are police-committee meetings whose titles carry no police term.
    conditions.push(scopeCouncil
      ? "r.id IN (SELECT record_id FROM police_records UNION SELECT id FROM records WHERE source_id = 'N-COUNCIL-KHH-CAT' AND instr(case_number, '警消衛環') > 0)"
      : "r.id IN (SELECT record_id FROM police_records)");
  }
  if (params.has("region")) {
    const regions = params.getAll("region");
    if (regions.length !== 1 || regions[0] !== "six") throw new Error("invalid region");
    conditions.push(`r.jurisdiction IN (${SIX_MUNICIPALITIES.map(name => `'${name}'`).join(",")})`);
  }
  if (params.has("scope")) {
    const scopes = params.getAll("scope");
    if (scopes.length !== 1 || scopes[0] !== "council") throw new Error("invalid scope");
    const kinds = councilType === "bill" ? BILL_KINDS : councilType === "interpellation" ? INTERPELLATION_KINDS : COUNCIL_KINDS;
    conditions.push(`r.kind IN (${kinds.map(kind => `'${kind}'`).join(",")})`);
  }
  for (const [key, column, maxCount, maxLength] of [["exclude", "title", 20, 12], ["exclude_proposer", "proposer", 5, 8]]) {
    const items = params.getAll(key);
    if (items.length && (!scopeCouncil || items.length > maxCount || items.some(value => !value.trim() || value.includes("\0") || [...value].length < 2 || [...value].length > maxLength))) throw new Error("invalid exclusion");
    const exclusions = key === "exclude_proposer" ? items.flatMap(nameSpellings) : items;
    for (const value of exclusions) { conditions.push(`instr(COALESCE(r.${column}, ''), ?) = 0`); values.push(value); }
  }
  if (params.has("meeting")) {
    const meetings = params.getAll("meeting");
    if (meetings.length !== 1 || !scopeCouncil || !Object.hasOwn(COUNCIL_MEETINGS, meetings[0])) throw new Error("invalid meeting");
    const meeting = COUNCIL_MEETINGS[meetings[0]];
    // Records whose case_number names a different meeting are dropped; null or unlabelled ones stay.
    conditions.push(`((${meeting.own.map(() => "instr(COALESCE(r.case_number, ''), ?) > 0").join(" OR ")}) OR (${meeting.other.map(() => "instr(COALESCE(r.case_number, ''), ?) = 0").join(" AND ")}))`);
    values.push(...meeting.own, ...meeting.other);
  }
  if (params.has("district")) {
    const names = params.getAll("district"), city = params.get("jurisdiction");
    if (!scopeCouncil || names.length > 3 || !Object.hasOwn(DISTRICTS_BY_CITY, city)
      || names.some(name => !DISTRICTS_BY_CITY[city].includes(name))) throw new Error("invalid district");
    const matches = names.map(name => districtCondition(name, city));
    conditions.push("(" + matches.map(match => match.sql).join(" OR ") + ")");
    values.push(...matches.flatMap(match => match.values));
  }
  if (params.has("precinct")) {
    const precincts = params.getAll("precinct");
    if (precincts.length > 3 || !scopeCouncil || precincts.some(name => !PRECINCT_NAMES.includes(name))) throw new Error("invalid precinct");
    const spellings = precincts.flatMap(name => precinctSpellings(name));
    conditions.push(`(${spellings.map(() => "instr(COALESCE(r.title, ''), ?) > 0 OR instr(COALESCE(r.outcome, ''), ?) > 0 OR instr(COALESCE(r.authority, ''), ?) > 0").join(" OR ")})`);
    values.push(...spellings.flatMap(spelling => [spelling, spelling, spelling]));
  }
  if (params.has("answerer")) {
    const answerers = params.getAll("answerer");
    if (answerers.length > 10 || !scopeCouncil
      || answerers.some(value => !value.trim() || value.includes("\0") || value.length > 40 || !value.includes("局長"))) throw new Error("invalid answerer");
    conditions.push(`r.authority IN (${answerers.map(() => "?").join(",")})`);
    values.push(...answerers);
  }
  if (params.has("session")) {
    const sessions = params.getAll("session");
    if (sessions.length !== 1 || !scopeCouncil || parseSessionKey(sessions[0]) === null) throw new Error("invalid session");
    // The needles (第4屆第8次定期, and the zero-padded 第14屆第08次定期 spelling Taipei oral Q&A
    // labels carry) match both 定期會 case_number labels and 定期大會 Kaohsiung catalog titles,
    // with whitespace removed the same way on both sides.
    const session = parseSessionKey(sessions[0]);
    const needles = sessionNeedles(session);
    conditions.push(`((${needles.map(() => "instr(replace(COALESCE(r.case_number, ''), ' ', ''), ?) > 0").join(" OR ")}) OR (r.source_id = 'N-COUNCIL-KHH-CAT' AND instr(replace(COALESCE(r.title, ''), ' ', ''), ?) > 0) OR (r.source_id = 'N-COUNCIL-TNN-QA' AND (instr(replace(replace(r.official_url, '%20', ''), '%E3%80%80', ''), ?) > 0 OR instr(replace(replace(r.official_url, '%20', ''), '%E3%80%80', ''), ?) > 0)))`);
    values.push(...needles, sessionNeedle(session), ...sessionUrlNeedles(session));
  }
  if (params.has("bureau")) {
    const bureaus = params.getAll("bureau");
    if (bureaus.length !== 1 || !scopeCouncil || bureaus[0] !== "police") throw new Error("invalid bureau");
    // Taipei files 警政衛生 written interpellations under one catalog: a replied row (docReply?rid=N)
    // answered by another bureau has no matching N-COUNCIL-TPE-QA record (external_id 'tpe-dq-qa:N').
    conditions.push("(r.source_id <> 'N-COUNCIL-TPE-DQ' OR r.official_url IS NULL OR instr(r.official_url, '/pdf/docReply.html?rid=') = 0 OR EXISTS (SELECT 1 FROM records q WHERE q.source_id = 'N-COUNCIL-TPE-QA' AND q.external_id = 'tpe-dq-qa:' || substr(r.official_url, instr(r.official_url, '?rid=') + 5)))");
  }
  if (params.has("proposer")) {
    const proposer = params.get("proposer").trim();
    if (!proposer || proposer.length > 50 || proposer.includes("\0")) throw new Error("invalid proposer");
    if ([...proposer].length >= 3) {
      conditions.push("r.id IN (SELECT rowid FROM bill_people_fts WHERE bill_people_fts MATCH ?)");
      values.push(proposerMatch(proposer));
    } else {
      if (!scopeCouncil && !params.get("source_id")) throw new Error("short proposer requires source_id");
      const spellings = nameSpellings(proposer);
      // 兩字姓名進不了 FTS；議會範圍內把提案人清單的分隔符（、 ， , ； ; 空白）與「議員」
      // 正規化成逗號後整名比對，「李中」才不會誤中「李中興」。
      const condition = scopeCouncil
        ? "instr(',' || replace(replace(replace(replace(replace(replace(COALESCE(r.proposer, ''), '議員', ''), '、', ','), '，', ','), '；', ','), ';', ','), ' ', ',') || ',', ?) > 0"
        : "r.proposer LIKE ? ESCAPE '\\'";
      conditions.push(spellings.length === 1 ? condition : "(" + spellings.map(() => condition).join(" OR ") + ")");
      for (const name of spellings) values.push(scopeCouncil ? "," + name + "," : "%" + name.replace(/[\\%_]/g, "\\$&") + "%");
    }
  }
  for (const [key, operator] of [["from", ">="], ["to", "<="]]) {
    if (params.has(key)) {
      const value = params.get(key);
      if (!validDate(value)) throw new Error("invalid date");
      conditions.push(`r.event_date ${operator} ?`);
      values.push(value);
    }
  }
  if (params.has("from") && params.has("to") && params.get("from") > params.get("to")) throw new Error("invalid range");
  const sortValues = feed ? [] : params.getAll("sort");
  if (sortValues.length > 1 || (sortValues.length === 1 && sortValues[0] !== "recent" && sortValues[0] !== "term")) throw new Error("invalid sort");
  const sortRecent = sortValues[0] === "recent";
  let sortTerm = sortValues[0] === "term";
  if (feed) return { sql: `SELECT r.id,r.title,r.official_url,r.fetched_at,r.event_date,r.jurisdiction,r.kind,r.case_number FROM records r${conditions.length ? " WHERE " + conditions.join(" AND ") : ""} ORDER BY r.id DESC LIMIT 50`, values };
  const topicCount = longTerms.length === 0 && params.has("topic");
  const shortCount = !topicCount && longTerms.length === 0 && shortTerms.length > 0 && params.has("jurisdiction");
  const scopeCount = !topicCount && longTerms.length === 0 && shortTerms.length > 0 && params.has("scope") && !params.has("jurisdiction");
  const count = !params.has("cursor") && (longTerms.length > 0 || topicCount || shortCount || scopeCount) ? {
    sql: `SELECT COUNT(*) AS total FROM (SELECT 1 FROM records r WHERE ${conditions.join(" AND ")} LIMIT ${TOTAL_CAP + 1})`,
    values: [...values],
    ...(shortCount ? { onlyWhenMore: true } : {}) } : null;
  // Same conditions/values snapshot as count: a LIKE facet over every row is too
  // expensive, so only the full-text path, topic=police (bounded by
  // police_records), and short terms with scope=council (bounded by
  // COUNCIL_KINDS) get per-jurisdiction counts.
  let facet = null;
  if (params.has("facet")) {
    const facets = params.getAll("facet");
    if (facets.length !== 1 || facets[0] !== "jurisdiction") throw new Error("invalid facet");
    if ((longTerms.length > 0 || params.has("topic") || (shortTerms.length > 0 && params.has("scope"))) && !params.has("cursor")) {
      facet = {
        sql: `SELECT jurisdiction, COUNT(*) AS n FROM (SELECT r.jurisdiction AS jurisdiction FROM records r WHERE ${conditions.join(" AND ")} LIMIT ${TOTAL_CAP + 1}) GROUP BY jurisdiction ORDER BY n DESC, jurisdiction`,
        values: [...values],
      };
    }
  }
  if (params.has("cursor")) {
    const cursor = decodeCursor(params.get("cursor"), sortValues[0] ?? null);
    if (sortValues.length === 0 && cursor.sort === "term") sortTerm = true;
    if (sortTerm) {
      conditions.push(`(${TERM_SQL}, ${SESSION_SQL}, r.id) < (?, ?, ?)`);
      values.push(cursor.term, cursor.session, cursor.id);
    } else if (sortRecent) {
      conditions.push("r.id < ?");
      values.push(cursor.id);
    } else if (cursor.date === null) {
      // SQLite DESC puts null dates last; retain undated rows on every page.
      conditions.push("(r.event_date IS NULL AND r.id < ?)");
      values.push(cursor.id);
    } else {
      conditions.push("(r.event_date < ? OR (r.event_date = ? AND r.id < ?) OR r.event_date IS NULL)");
      values.push(cursor.date, cursor.date, cursor.id);
    }
  }
  const rawLimit = params.get("limit") ?? "20";
  if (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(Number(rawLimit)) || Number(rawLimit) < 1) throw new Error("invalid limit");
  const limit = Math.min(maxLimit, Number(rawLimit));
  values.push(limit + 1);
  return { sql: `SELECT ${sortTerm ? `${SELECT}, ${TERM_SQL} AS sort_term, ${SESSION_SQL} AS sort_session` : SELECT} FROM records r${conditions.length ? " WHERE " + conditions.join(" AND ") : ""} ORDER BY ${sortTerm ? `${TERM_SQL} DESC, ${SESSION_SQL} DESC, r.id DESC` : sortRecent ? "r.id DESC" : "r.event_date DESC,r.id DESC"} LIMIT ?`, values, limit, count, facet, sortRecent, sortTerm };
}

const xml = value => String(value ?? "").replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);

function feedXml(rows, url) {
  const filters = ["q", "jurisdiction", "kind", "source_id", "proposer", "topic", "region", "from", "to"]
    .filter(key => url.searchParams.get(key)?.trim())
    .map(key => key === "proposer" ? "proposer: 已啟用" : `${key}: ${url.searchParams.get(key).trim()}`);
  const items = rows.slice(0, 50).map(row => {
    const date = [row.fetched_at, row.event_date].map(value => value ? new Date(value) : null)
      .find(value => value && Number.isFinite(value.getTime()));
    const description = [row.jurisdiction, row.kind, row.case_number, row.event_date].filter(Boolean).join(" | ");
    return `<item><title>${xml(row.title)}</title><link>${xml(row.official_url)}</link><guid isPermaLink="false">${xml(`national-${row.id}`)}</guid>${date ? `<pubDate>${date.toUTCString()}</pubDate>` : ""}<description>${xml(description)}</description></item>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>議政雷達：最新官方資料</title><link>${xml(url.origin + "/national/search")}</link><description>${xml(filters.length ? filters.join("; ") : "所有資料")}</description>${items}</channel></rss>`;
}

export async function handleNational(request, env, responseJson, options = {}) {
  const reply = (payload, status) => responseJson(payload, status, request, env);
  const url = new URL(request.url);
  if (request.method !== "GET") return reply({ error: "NOT_FOUND" }, 404);
  const search = url.pathname === "/national/search";
  const feed = url.pathname === "/national/feed.xml";
  const record = url.pathname.startsWith("/national/record/");
  if (!search && !feed && !record) return reply({ error: "NOT_FOUND" }, 404);
  let query;
  try {
    if (search || feed) query = searchQuery(url.searchParams, feed, Number.isSafeInteger(options.maxLimit) && options.maxLimit >= 1 && options.maxLimit <= 250 ? options.maxLimit : 50);
    else {
      const id = url.pathname.slice("/national/record/".length);
      if (!positiveId(id)) throw new Error("invalid id");
      query = { sql: `SELECT ${SELECT} FROM records r WHERE r.id = ?`, values: [Number(id)] };
    }
  } catch {
    return reply({ error: "INVALID_ARGUMENTS" }, 400);
  }
  if (search && options.skipTotals === true) {
    query.count = null;
    query.facet = null;
  }
  try {
    if (!env.NATIONAL_DB) throw new Error("missing binding");
    const statement = env.NATIONAL_DB.prepare(query.sql).bind(...query.values);
    if (record) {
      const row = await statement.first();
      return row ? reply(project(row), 200) : reply({ error: "NOT_FOUND" }, 404);
    }
    const result = await statement.all();
    if (result.success === false || !Array.isArray(result.results)) throw new Error("query failed");
    if (feed) {
      const headers = new Headers(reply({}, 200).headers);
      headers.set("Content-Type", "application/rss+xml; charset=utf-8");
      return new Response(feedXml(result.results, url), { headers });
    }
    const rows = result.results.slice(0, query.limit);
    const cursorPage = url.searchParams.has("cursor");
    const complete = !cursorPage && result.results.length <= query.limit;
    // Cursor pages get neither a total nor a facet.
    const countWouldRun = !cursorPage && Boolean(query.count && (!query.count.onlyWhenMore || result.results.length > query.limit));
    // The facet is optional; a failed facet query must not fail the search itself,
    // and counts beyond the cap would be partial, so they are omitted instead.
    // Run it before the count so its sum can stand in for a separate COUNT scan.
    let jurisdiction_counts;
    let facetSum;
    if (query.facet && complete) {
      const counts = new Map();
      for (const row of rows) {
        const jurisdiction = typeof row.jurisdiction === "string" ? row.jurisdiction : null;
        counts.set(jurisdiction, (counts.get(jurisdiction) ?? 0) + 1);
      }
      jurisdiction_counts = [...counts].map(([jurisdiction, count]) => ({ jurisdiction, count }))
        .sort((a, b) => b.count - a.count
          || (a.jurisdiction === null ? -1 : b.jurisdiction === null ? 1
            : a.jurisdiction < b.jurisdiction ? -1 : a.jurisdiction > b.jurisdiction ? 1 : 0));
    } else if (query.facet && !cursorPage) {
      try {
        const facetResult = await env.NATIONAL_DB.prepare(query.facet.sql).bind(...query.facet.values).all();
        if (facetResult && facetResult.success !== false && Array.isArray(facetResult.results)
            && facetResult.results.every(row => Number.isSafeInteger(row.n) && row.n >= 0)) {
          /// Same conditions/values as the COUNT query, so its sum equals COUNT's total.
          facetSum = facetResult.results.reduce((accumulator, row) => accumulator + row.n, 0);
          if (facetSum <= TOTAL_CAP) {
            jurisdiction_counts = facetResult.results.map(row => ({ jurisdiction: typeof row.jurisdiction === "string" ? row.jurisdiction : null, count: row.n }));
          }
        }
      } catch { jurisdiction_counts = undefined; }
    }
    let total;
    if (complete) {
      total = rows.length;
    } else if (countWouldRun) {
      if (facetSum !== undefined) total = facetSum;
      else {
        // The total is optional; a failed count must not fail the search itself.
        try { total = (await env.NATIONAL_DB.prepare(query.count.sql).bind(...query.count.values).first())?.total; } catch { total = undefined; }
      }
    }
    const records = rows.map(project);
    if (options.canonicalNames === true) {
      for (const row of records) row.proposer = canonicalName(row.proposer);
    }
    return reply({ records, next_cursor: result.results.length > query.limit
      ? (query.sortTerm ? encodeTermCursor(rows.at(-1)) : query.sortRecent ? encodeRecentCursor(rows.at(-1)) : encodeCursor(rows.at(-1))) : null,
      ...(Number.isSafeInteger(total) && total >= 0 ? { total: Math.min(total, TOTAL_CAP), total_capped: total > TOTAL_CAP } : {}),
      ...(jurisdiction_counts ? { jurisdiction_counts } : {}) }, 200);
  } catch {
    return reply({ error: "NATIONAL_STORE_UNAVAILABLE" }, 503);
  }
}
