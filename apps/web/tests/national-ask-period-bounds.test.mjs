import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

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

test("ranges that end in a named year and month keep that month", () => {
  assert.deepStrictEqual(impliedDateRange("去年9月到今年3月的詐騙質詢", day), { from: "2025-09-01", to: "2026-03-31" });
  assert.deepStrictEqual(impliedDateRange("前年9月到去年3月", day), { from: "2024-09-01", to: "2025-03-31" });
  assert.deepStrictEqual(impliedDateRange("2024年到2025年6月", day), { from: "2024-01-01", to: "2025-06-30" });
  assert.deepStrictEqual(impliedDateRange("2023年到今年6月", day), { from: "2023-01-01", to: "2026-06-30" });
  assert.deepStrictEqual(impliedDateRange("去年9月到今年3月15日", day), { from: "2025-09-01", to: "2026-03-15" });
  assert.deepStrictEqual(impliedDateRange("2025年2月到2024年11月", day), { from: "2024-11-01", to: "2025-02-28" });
  assert.deepStrictEqual(impliedDateRange("去年9月到今年12月", day), { from: "2025-09-01", to: "2026-12-07" });
});

test("open boundaries 以後／之後／以前／之前 honour the named year and month", () => {
  assert.deepStrictEqual(impliedDateRange("2023年以後", day), { from: "2023-01-01", to: "2026-12-07" });
  assert.deepStrictEqual(impliedDateRange("112年之後", day), { from: "2023-01-01", to: "2026-12-07" });
  assert.deepStrictEqual(impliedDateRange("2025年3月以後", day), { from: "2025-03-01", to: "2026-12-07" });
  assert.deepStrictEqual(impliedDateRange("2023年以前", day), { to: "2023-12-31" });
  assert.deepStrictEqual(impliedDateRange("2023年之前", day), { to: "2022-12-31" });
  assert.deepStrictEqual(impliedDateRange("2025年3月1日之前", day), { to: "2025-02-28" });
  assert.deepStrictEqual(impliedDateRange("今年以前", day), { to: "2025-12-31" });
  assert.deepStrictEqual(impliedDateRange("2027年以後", day), {});
  assert.deepStrictEqual(impliedDateRange("議員以前問過詐騙", day), {});
});

test("wordings the older rules already read stay the same", () => {
  assert.deepStrictEqual(impliedDateRange("2025年3月至5月", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepStrictEqual(impliedDateRange("2023年到今年", day), { from: "2023-01-01", to: "2026-12-07" });
  assert.deepStrictEqual(impliedDateRange("2024年至2025年", day), { from: "2024-01-01", to: "2025-12-31" });
});

test("rules parser honours the end month and the open boundary end to end", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議會2024年到2025年6月有哪些詐騙質詢？");
    assert.deepStrictEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, "2024-01-01");
    assert.equal(result.filters.to, "2025-06-30");

    result = await ask(env, "臺中市議會2023年以後有哪些詐騙質詢？");
    const ids = result.records.map(row => row.id);
    assert.ok(ids.includes(1) && ids.includes(2));
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, "2023-01-01");

    result = await ask(env, "臺中市議會2025年以前有哪些詐騙質詢？");
    assert.deepStrictEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, "2025-12-31");
  } finally { sqlite.close(); }
});

test("the stated bounds win over what the model wrote", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "k",
    NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const Y = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(new Date()));
  const realFetch = globalThis.fetch, realError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({
      choices: [{ message: { content: `{"q":"詐騙","jurisdiction":"臺中市","from":"${Y - 2}-09-01","to":"${Y - 1}-03-31"}` } }],
    });
    let result = await ask(env, "臺中市議會前年9月到去年3月有哪些詐騙質詢？");
    assert.equal(result.filters.from, `${Y - 2}-09-01`);
    assert.equal(result.filters.to, `${Y - 1}-03-31`);

    globalThis.fetch = async () => Response.json({
      choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2025-01-01","to":"2025-12-31"}' } }],
    });
    result = await ask(env, "臺中市議會2025年以前有哪些詐騙質詢？");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, "2025-12-31");
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
    sqlite.close();
  }
});
