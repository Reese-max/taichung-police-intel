import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";
import { explicitPeriod } from "../../../workers/query-gateway/src/national-asked-period.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  for (const [id, kind, jurisdiction, title, date, proposer] of [
    [1, "council_qa", "臺中市", "李大華議員問警察局：詐騙", "2025-05-01", "李大華"],
    [2, "council_qa", "臺中市", "王明哲議員問警察局：詐騙", "2026-05-01", "王明哲"],
    [3, "bill", "臺中市", "詐騙防制自治條例", null, null],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`, proposer);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

const day = "2026-12-07";
const year2025 = { from: "2025-01-01", to: "2025-12-31" };

test("impliedDateRange reads whole-year, full-date and open-ended wordings", () => {
  for (const q of [
    "臺中市議會2025全年度詐騙質詢",
    "2025年全年詐騙質詢",
    "民國114全年度詐騙質詢",
    "２０２５年詐騙質詢",
    "2025年1月1日至2025年12月31日詐騙質詢",
    "2025/1/1-2025/12/31",
    "2025-01-01至2025-12-31",
    "去年1月1日至12月31日",
  ]) assert.deepEqual(impliedDateRange(q, day), year2025, q);

  assert.deepEqual(impliedDateRange("2025年9月1日至11月30日", day), { from: "2025-09-01", to: "2025-11-30" });
  assert.deepEqual(impliedDateRange("2025年9月1日至15日", day), { from: "2025-09-01", to: "2025-09-15" });
  assert.deepEqual(impliedDateRange("2025年12月1日至1月15日", day), { from: "2025-12-01", to: "2026-01-15" });
  assert.deepEqual(impliedDateRange("2025年3月15日的質詢", day), { from: "2025-03-15", to: "2025-03-15" });
  assert.deepEqual(impliedDateRange("2025年3月15日以來", day), { from: "2025-03-15", to: "2026-12-07" });

  for (const q of ["2024年和2025年", "2024、2025年", "113、114年"])
    assert.deepEqual(impliedDateRange(q, day), { from: "2024-01-01", to: "2025-12-31" }, q);
  assert.deepEqual(impliedDateRange("110、114年", day), year2025);

  for (const q of ["2023年到現在", "2023年到今年"])
    assert.deepEqual(impliedDateRange(q, day), { from: "2023-01-01", to: "2026-12-07" }, q);
  assert.deepEqual(impliedDateRange("2025年3月到現在", day), { from: "2025-03-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2021年起至2024年", day), { from: "2021-01-01", to: "2024-12-31" });

  assert.deepEqual(impliedDateRange("2026全年度", day), { from: "2026-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2027年1月1日至2027年3月31日", day), {});
  assert.deepEqual(impliedDateRange("110全年無休", day), {});
});

test("explicitPeriod leaves every other wording to the older rules", () => {
  for (const q of ["2025年", "2025年3月至5月", "2024年至2025年", "2025年第三季", "2025年2月30日"])
    assert.equal(explicitPeriod(q, day), null, q);
});

test("rules parser keeps the named period end to end", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議會2025年1月1日至2025年12月31日有哪些詐騙質詢？");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, "2025-01-01");
    assert.equal(result.filters.to, "2025-12-31");

    result = await ask(env, "臺中市議會2025全年度有哪些詐騙質詢？");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, "2025-01-01");
    assert.equal(result.filters.to, "2025-12-31");

    result = await ask(env, "臺中市議會2024全年度有哪些詐騙質詢？");
    assert.deepEqual(result.records, []);
    assert.equal(result.filters.from, "2024-01-01");
    assert.equal(result.filters.to, "2024-12-31");
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("不列出其他日期的紀錄")));
  } finally { sqlite.close(); }
});

test("the user's own dates win over what the model wrote", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "k",
    NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const realFetch = globalThis.fetch, realError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({
      choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2025-01-01","to":"2025-01-31"}' } }],
    });
    let result = await ask(env, "臺中市議會2025年1月1日至2025年12月31日有哪些詐騙質詢？");
    assert.equal(result.filters.to, "2025-12-31");
    assert.deepEqual(result.records.map(row => row.id), [1]);

    globalThis.fetch = async () => Response.json({
      choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市"}' } }],
    });
    result = await ask(env, "臺中市議會2024全年度有哪些詐騙質詢？");
    assert.deepEqual(result.records, []);
    assert.ok(!result.notice.includes("已捨棄日期範圍"));
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
    sqlite.close();
  }
});
