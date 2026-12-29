import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange, rulesFiltersWithPeriod } from "../../../workers/query-gateway/src/national-ask.js";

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

test("rules keep the asked period", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議會 2025 年有哪些詐騙質詢？");
    assert.equal(result.parser.kind, "rules");
    assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "詐騙", from: "2025-01-01", to: "2025-12-31" });
    assert.deepEqual(result.records.map(row => row.id), [1]);

    const realFetch = globalThis.fetch, realError = console.error;
    globalThis.fetch = async () => new Response("upstream error", { status: 500 });
    console.error = () => {};
    try {
      result = await ask({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "k",
        NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" }, "臺中市議會 2025 年有哪些詐騙質詢？");
      assert.equal(result.parser.fallback_reason, "MODEL_HTTP_500");
      assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "詐騙", from: "2025-01-01", to: "2025-12-31" });
      assert.deepEqual(result.records.map(row => row.id), [1]);
    } finally {
      globalThis.fetch = realFetch;
      console.error = realError;
    }

    result = await ask(env, "臺中市議會 2024 年有哪些詐騙質詢？");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, undefined);
    const ids = result.records.map(row => row.id);
    assert.ok(ids.includes(1) && ids.includes(2));
    assert.ok(result.notice.includes("已改列不限日期的結果"));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("在 2024-01-01 至 2024-12-31 期間查不到符合條件的紀錄")));

    result = await ask(env, "臺中市議會王明哲議員 2025 年質詢警察局什麼？");
    assert.deepEqual(result.records.map(row => row.id), [2]);
    assert.equal(result.filters.proposer, "王明哲");
    assert.equal(result.filters.from, undefined);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("在 2025-01-01 至 2025-12-31 期間查不到符合條件的紀錄")));

    result = await ask(env, "臺中市議會最近有哪些詐騙質詢？");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, undefined);

    result = await ask(env, "臺中市議會 2025 年有哪些詐騙議案？");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, undefined);
  } finally { sqlite.close(); }
});

test("rulesFiltersWithPeriod and impliedDateRange vague flag", () => {
  const period = rulesFiltersWithPeriod("六都議會最近半年都在問哪些警政議題？", "2026-12-29");
  assert.equal(period.from, "2026-06-29");
  assert.equal(period.to, "2026-12-29");
  assert.equal(period.region, "six");
  assert.deepEqual(impliedDateRange("最近的質詢", "2026-12-29"), { from: "2025-12-29", to: "2026-12-29" });
  assert.deepEqual(impliedDateRange("最近的質詢", "2026-12-29", undefined, { vague: false }), {});
});
