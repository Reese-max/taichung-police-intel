import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask retries by councilor name before falling back to rules", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  insert.run(1, "1", "吳佩芸議員問警察局：詐騙案件增加", "2025-05-01", "https://example.org/1", "吳佩芸");
  insert.run(2, "2", "交通違規取締", "2026-06-01", "https://example.org/2", "陳大文");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = '{"q":"警察局監視器詐騙","jurisdiction":"臺中市"}';
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    let result = await request("臺中市議會吳佩芸議員問過警察局什麼？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.proposer, "吳佩芸");
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.ok(result.notice.includes("已改依議員姓名查詢"));
    const ids = new Set(result.records.map(row => row.id));
    for (const sentence of result.answer.sentences)
      for (const id of sentence.record_ids) assert.ok(ids.has(id));
    content = '{"q":"警察局監視器詐騙","jurisdiction":"臺中市","from":"2026-01-01","to":"2026-12-31"}';
    result = await request("臺中市議會吳佩芸議員問過警察局什麼？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.proposer, "吳佩芸");
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.notice.includes("已改依議員姓名查詢"));
    assert.ok(result.notice.includes("捨棄日期範圍"));
    content = '{"q":"警察局監視器詐騙","jurisdiction":"臺中市"}';
    result = await request("臺中市議會警察局問題");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "臺中市" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    // 沒有日期範圍：單一詞「取締」本可命中他人紀錄，但指名議員時仍先依議員姓名查詢
    content = '{"q":"酒駕取締","jurisdiction":"臺中市"}';
    result = await request("臺中市議會吳佩芸議員問過警察局什麼？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.proposer, "吳佩芸");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.notice.includes("已改依議員姓名查詢"));
    // 有日期範圍：單一詞「取締」在範圍內命中他人紀錄，仍不得搶先於不限日期的議員姓名重試
    content = '{"q":"酒駕取締","jurisdiction":"臺中市","from":"2026-01-01","to":"2026-12-31"}';
    result = await request("臺中市議會吳佩芸議員問過警察局什麼？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.proposer, "吳佩芸");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.notice.includes("已改依議員姓名查詢"));
    assert.ok(result.notice.includes("捨棄日期範圍"));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
