import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("national ask names jurisdictions whose matches fall outside the date window", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺南市", "1", "詐騙防制宣導", "2026-06-01");
  insert.run(2, "高雄市", "2", "詐騙防制專案", null);
  insert.run(3, "臺中市", "3", "加強詐騙防制", null);
  insert.run(4, "高雄市", "4", "詐騙防制補助", null);
  insert.run(5, "臺南市", "5", "詐騙防制講座", "2024-01-01");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","from":"2026-01-01","to":"2026-12-31"}' } }] });
    let result = await request("哪些縣市議會最近有詐騙防制的提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    const outside = result.answer.sentences.find(sentence => sentence.text.startsWith("不限日期時"));
    assert.ok(outside);
    assert.equal(outside.text, "不限日期時，另有 高雄市 2 筆、臺中市 1 筆 符合條件；這些紀錄未標示日期或日期不在查詢範圍內，未計入上面的筆數。");
    assert.deepEqual(outside.record_ids, []);
    assert.ok(result.answer.sentences.length <= 5);

    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"臺南市","from":"2026-01-01","to":"2026-12-31"}' } }] });
    result = await request("臺南市議會最近有詐騙防制的提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(!result.answer.sentences.some(sentence => sentence.text.startsWith("不限日期時")));

    const records = [{ id: 1, jurisdiction: "臺南市", title: "t", event_date: "2026-06-01" }];
    const filters = { q: "x", from: "2026-01-01", to: "2026-12-31" };
    const many = buildAskAnswer(records, { filters, outside_range_counts: ["甲縣", "乙縣", "丙縣", "丁縣", "戊縣", "己縣", "庚縣"].map(jurisdiction => ({ jurisdiction, count: 1 })) });
    const clipped = many.sentences.find(sentence => sentence.text.startsWith("不限日期時"));
    assert.ok(clipped);
    assert.ok(clipped.text.startsWith("不限日期時，另有 甲縣 1 筆、乙縣 1 筆、丙縣 1 筆、丁縣 1 筆、戊縣 1 筆等 7 個轄區 符合條件；"));
    const plain = buildAskAnswer(records, { filters });
    assert.ok(!plain.sentences.some(sentence => sentence.text.startsWith("不限日期時")));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
