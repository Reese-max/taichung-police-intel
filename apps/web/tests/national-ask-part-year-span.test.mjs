import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange, standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";
import { explicitPeriod, stripExplicitPeriod } from "../../../workers/query-gateway/src/national-asked-period.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const NOW = Date.parse("2026-12-30T04:00:00Z");
const day = "2026-12-30";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
  return sqlite;
}

function wrapDb(sqlite) {
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}

async function ask(question, db, env = {}, history = []) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }),
  }), { NATIONAL_DB: db, ...env });
  return { status: response.status, result: await response.json() };
}

const ROW1 = { id: 1, title: "王小明議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "王小明", outcome: "持續滾動檢討", authority: "警察局", case_number: "臺中市議會議事錄" };
const ROW2 = { id: 2, title: "林小美議員問警察局：詐騙防制", event_date: "2025-09-10", proposer: "林小美", outcome: "持續加強宣導與查緝", authority: "警察局", case_number: "臺中市議會議事錄" };
const ROW3 = { id: 3, title: "陳大同議員問警察局：詐騙防制", event_date: "2026-05-01", proposer: "陳大同", outcome: "已成立打詐專責隊", authority: "警察局", case_number: "臺中市議會議事錄" };
const P = "臺中市議會第4屆哪些議員質詢過詐騙？";

test("impliedDateRange reads half-year spans as the period asked", () => {
  const toNow = { from: "2025-07-01", to: "2026-12-30" };
  for (const q of ["2025年下半年到現在", "2025年下半年以來", "去年下半年至今"]) assert.deepEqual(impliedDateRange(q, day), toNow, q);
  const across = { from: "2025-07-01", to: "2026-06-30" };
  for (const q of ["去年下半年到今年上半年", "去年下半年至今年上半年", "2025年下半年和2026年上半年"]) assert.deepEqual(impliedDateRange(q, day), across, q);
  assert.deepEqual(impliedDateRange("2025年上半年和下半年", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2024年到今年上半年", day), { from: "2024-01-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("2025下半年", day), { from: "2025-07-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2025年上半年以前", day), { to: "2025-06-30" });
  assert.deepEqual(impliedDateRange("2025年下半年之前", day), { to: "2025-06-30" });
  assert.deepEqual(impliedDateRange("2027年上半年到下半年", day), {});
});

test("impliedDateRange reads quarter spans and 年初/年底 edges", () => {
  const q1q3 = { from: "2025-01-01", to: "2025-09-30" };
  for (const q of ["2025年第1季到第3季", "2025年Q1至Q3", "2025年第1季、第2季和第3季"]) assert.deepEqual(impliedDateRange(q, day), q1q3, q);
  assert.deepEqual(impliedDateRange("2025年第四季到第一季", day), { from: "2025-10-01", to: "2026-03-31" });
  for (const q of ["去年底到現在", "去年年底以來"]) assert.deepEqual(impliedDateRange(q, day), { from: "2025-12-01", to: "2026-12-30" }, q);
  for (const q of ["2025第三季", "2025Q3"]) assert.deepEqual(impliedDateRange(q, day), { from: "2025-07-01", to: "2025-09-30" }, q);
});

test("explicitPeriod leaves single-year-ed units and non-contiguous lists to the older rules", () => {
  for (const q of ["2025年第三季", "去年下半年", "去年底", "2024年上半年和2025年上半年", "今年初任警員", "110上半年"])
    assert.equal(explicitPeriod(q, day), null, q);
});

test("stripExplicitPeriod removes the whole part-year phrase from the keyword text", () => {
  assert.equal(stripExplicitPeriod("臺中市議會2025年下半年到現在有哪些詐騙質詢？"), "臺中市議會有哪些詐騙質詢？");
  assert.equal(stripExplicitPeriod("臺中市議會2025下半年有哪些詐騙質詢？"), "臺中市議會有哪些詐騙質詢？");
  assert.equal(stripExplicitPeriod("2025年下半年和2026年上半年的詐騙質詢"), "的詐騙質詢");
  assert.equal(stripExplicitPeriod("2025年第1季到第3季的詐騙質詢"), "的詐騙質詢");
  assert.equal(stripExplicitPeriod("去年底到現在的詐騙"), "的詐騙");
  assert.equal(stripExplicitPeriod("2025年第三季詐騙"), "詐騙");
  assert.equal(stripExplicitPeriod("去年下半年的詐騙"), "的詐騙");
  assert.equal(stripExplicitPeriod("2024年上半年和2025年上半年的詐騙"), "的詐騙");
  for (const stripped of ["2025年下半年到現在", "2025年第1季到第3季", "去年底到現在"])
    assert.ok(!/下半年|季|底|到現在|2025|2026/.test(stripExplicitPeriod(`問${stripped}的詐騙`)), stripped);
});

test("rules parser lists only records inside the asked half-year span", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    let { result } = await ask("臺中市議會2025年下半年到現在有哪些詐騙質詢？", wrapDb(sqlite));
    assert.equal(result.filters.q, "詐騙", JSON.stringify(result.filters));
    assert.equal(result.filters.from, "2025-07-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2026-12-30", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);

    ({ result } = await ask("臺中市議會2025下半年有哪些詐騙質詢？", wrapDb(sqlite)));
    assert.equal(result.filters.from, "2025-07-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2025-12-31", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id), [2]);
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("the asked half-year span overrides dates the model wrote", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({
      q: "詐騙", jurisdiction: "臺中市", from: "2025-07-01", to: "2025-12-31" }) } }] });
    const { result } = await ask("臺中市議會2025年下半年到現在有哪些詐騙質詢？", wrapDb(sqlite), env);
    assert.equal(result.filters.from, "2025-07-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2026-12-30", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("part-year follow-ups keep the topic and drop the old term", () => {
  for (const q of ["那2025年第1季到第3季呢？", "那去年底到現在呢？", "那2025下半年呢？", "那2025年下半年到現在呢？"]) {
    const resolved = standaloneFromHistory(q, [P]);
    assert.ok(resolved.includes("詐騙"), resolved);
    assert.ok(!resolved.includes("第4屆"), resolved);
  }
  assert.equal(standaloneFromHistory("那2025年第1季到第3季呢？", [P]), "2025年第1季到第3季臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那2025下半年呢？", [P]), "2025下半年臺中市議會哪些議員質詢過詐騙？");
});

test("「那2025年下半年到現在呢？」 queries the asked span end to end", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    const { result } = await ask("那2025年下半年到現在呢？", wrapDb(sqlite), {}, [{ question: P }]);
    assert.equal(result.filters.from, "2025-07-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2026-12-30", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);
  } finally { sqlite.close(); mock.timers.reset(); }
});
