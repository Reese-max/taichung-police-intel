import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import * as nationalAsk from "../../../workers/query-gateway/src/national-ask.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_qa", "臺中市", "1", "王小明議員問警察局：監視器何時補齊", "2026-05-01");
  insert.run(2, "dataset", "臺中市", "2", "臺中市政府警察局監視器設置點位", "2026-12-01");
  insert.run(3, "tender", "臺中市", "3", "臺中市政府警察局監視器採購", "2026-12-02");
  insert.run(4, "council_qa", "桃園市", "4", "李小華議員問警察局：交通執法", "2026-04-01");
  insert.run(5, "dataset", "桃園市", "5", "桃園市政府警察局巡邏箱位置", "2026-12-03");
  insert.run(6, "dataset", "臺中市", "6", "無人機飛行空域", "2026-12-04");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async (question, history) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(history === undefined ? { question } : { question, history }),
  }), env)).json();
  return { sqlite, env, ask };
}

test("national ask infers council scope for councilor and police reply questions", async () => {
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask("臺中市議會議員問過警察局哪些事？");
    assert.equal(result.scope, "council");
    assert.ok(result.records.some(row => row.id === 1));
    assert.ok(result.records.every(row => row.kind !== "dataset" && row.kind !== "tender"));

    result = await ask("臺中市警察局當時怎麼答復監視器？");
    assert.equal(result.scope, "council");
    assert.deepEqual(result.records.map(row => row.id), [1]);

    result = await ask("六都議會議員問過哪些警政議題？");
    assert.equal(result.scope, "council");
    assert.ok(result.records.some(row => row.id === 1));
    assert.ok(result.records.some(row => row.id === 4));
    assert.ok(result.records.every(row => row.kind !== "dataset" && row.kind !== "tender"));

    result = await ask("臺中市議會議員問過哪些無人機問題？");
    assert.equal(result.scope, "council");
    assert.deepEqual(result.records, []);

    result = await ask("那桃園市呢？", [{ question: "臺中市議會議員問過警察局哪些事？" }]);
    assert.equal(result.scope, "council");
    assert.equal(result.filters.jurisdiction, "桃園市");
    assert.ok(result.records.every(row => row.kind !== "dataset"));
  } finally { console.error = originalError; sqlite.close(); }
});

test("national ask keeps inferred council scope under model parsing", async () => {
  const { sqlite, env, ask } = await setup();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  env.NATIONAL_ASK_ENABLED = "true";
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"警察局","jurisdiction":"臺中市"}' } }] });
    const result = await ask("臺中市警察局長在工作報告中承諾要改善哪些事項？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.scope, "council");
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("asksCouncilRecords rules", () => {
  assert.equal(nationalAsk.asksCouncilRecords("臺中市議會監視器提案"), true);
  assert.equal(nationalAsk.asksCouncilRecords("立委問過警政署長哪些事？"), true);
  assert.equal(nationalAsk.asksCouncilRecords("臺中市議會監視器"), false);
  assert.equal(nationalAsk.asksCouncilRecords("請問臺中市議會監視器"), false);
  assert.equal(nationalAsk.asksCouncilRecords("臺中市監視器問題"), false);
  assert.equal(nationalAsk.asksCouncilRecords("臺中市警察局承諾過的監視器採購案"), false);
  assert.equal(nationalAsk.asksCouncilRecords("警政署長怎麼回應打詐成效？"), false);
  assert.equal(nationalAsk.asksCouncilRecords(null), false);
});
