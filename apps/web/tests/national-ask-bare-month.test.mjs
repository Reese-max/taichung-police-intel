import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange, standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";
import { bareMonthPeriod, stripBareMonths } from "../../../workers/query-gateway/src/national-asked-period.js";
import { monthWithPreviousYear } from "../../../workers/query-gateway/src/national-followup-period.js";

const day = "2026-12-30";
const range = (from, to) => ({ from, to });

test("bare month and day boundaries", () => {
  for (const [text, expected] of [
    ["8月", range("2026-08-01", "2026-08-31")], ["８月份", range("2026-08-01", "2026-08-31")],
    ["八月", range("2026-08-01", "2026-08-31")], ["8月31日", range("2026-08-31", "2026-08-31")],
    ["9月到11月", range("2026-09-01", "2026-11-30")], ["8月6日到31日", range("2026-08-06", "2026-08-31")],
    ["11月到2月", range("2025-11-01", "2026-02-28")], ["8月以來", range("2026-08-01", day)],
    ["8月以前", { to: "2026-08-31" }], ["8月之前", { to: "2026-07-31" }], ["12月", range("2026-12-01", day)],
  ]) assert.deepEqual(bareMonthPeriod(text, day), expected, text);
  assert.deepEqual(bareMonthPeriod("12月", "2027-01-05"), range("2026-12-01", "2026-12-31"));
  for (const text of ["近3月", "過去三月", "最近3個月", "2025年9月", "2025年3月至5月", "去年8月", "第4屆8月", "8月和10月", "2月30日", "詐騙"]) {
    assert.equal(bareMonthPeriod(text, day), null, text);
    assert.equal(stripBareMonths(text), text);
  }
  for (const text of ["99年3月至5月", "120年3月至5月", "民國99年3月至5月", "民國120年3月至5月"]) {
    assert.equal(bareMonthPeriod(text, day), null, text);
    assert.equal(stripBareMonths(text), text);
  }
  for (const year of ["99年", "120年", "114年", "2025年", "去年"]) {
    assert.equal(monthWithPreviousYear("9月", `臺中市議會${year}8月詐騙質詢`), `${year}9月`);
  }
  assert.equal(monthWithPreviousYear("9月", "99年和120年的詐騙質詢"), "9月");
  assert.equal(stripBareMonths("從8月6日到31日期間的詐騙"), "的詐騙");
  assert.deepEqual(impliedDateRange("臺中市議會8月有哪些詐騙質詢？", day), range("2026-08-01", "2026-08-31"));
  assert.deepEqual(impliedDateRange("2025年3月至5月的詐騙質詢", day), range("2025-03-01", "2025-05-31"));
  for (const text of ["8月有哪些警政統計通報？", "臺中市議會8月有哪些詐騙提案？"]) assert.deepEqual(impliedDateRange(text, day), {});
});

test("rules, model, and follow-ups retain the month", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T04:00:00Z") });
  const sqlite = new DatabaseSync(":memory:");
  const originalFetch = globalThis.fetch;
  try {
    sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
    sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
    const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, '詐騙質詢', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
    for (const [id, date] of [[1, "2026-08-31"], [2, "2026-09-10"], [3, "2025-08-20"]]) insert.run(id, String(id), date);
    const db = { prepare(sql) {
      const statement = sqlite.prepare(sql);
      const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) });
      return { ...wrap([]), bind: (...values) => wrap(values) };
    } };
    const ask = async (question, env = {}, history = []) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }),
    }), { NATIONAL_DB: db, ...env })).json();
    const question = "臺中市議會8月有哪些詐騙質詢？";
    let result = await ask(question);
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    result = await ask("臺中市議會8月31日有哪些詐騙質詢？");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    result = await ask("臺中市議會7月有哪些詐騙質詢？");
    assert.deepEqual(result.records, []);
    assert.ok(result.answer.sentences.every(sentence => !sentence.record_ids?.some(id => [1, 2, 3].includes(id))));
    const previous = "臺中市議會8月哪些議員質詢過詐騙？";
    result = await ask("那9月呢？", {}, [{ question: previous }]);
    assert.deepEqual(result.records.map(row => row.id), [2]);
    const standalone = standaloneFromHistory("那9月呢？", ["臺中市議會2025年8月哪些議員質詢過詐騙？"]);
    assert.ok(standalone.includes("2025年9月") && standalone.includes("詐騙") && !standalone.includes("8月"));
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "詐騙", jurisdiction: "臺中市", from: "2025-08-01", to: "2025-08-31" }) } }] });
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    result = await ask(question, env);
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.from, "2026-08-01");
    assert.equal(result.filters.to, "2026-08-31");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    sqlite.prepare("DELETE FROM records WHERE id = ?").run(1);
    result = await ask(question, env);
    assert.deepEqual(result.records, []);
    assert.ok(!JSON.stringify(result.notice).includes("已捨棄日期範圍"));
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});
