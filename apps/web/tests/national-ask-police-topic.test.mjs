import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('治安')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, jurisdiction, title, date] of [
    [1, "臺中市", "強化治安巡邏", "2026-01-03"],
    [2, "臺中市", "公園綠化", "2026-01-02"],
    [3, "臺北市", "警察局監視器採購", "2026-01-01"],
    [4, "臺中市", "監視器設置", "2026-01-04"],
    [5, "臺中市", "治安監視器擴增", "2026-01-05"],
  ]) insert.run(id, jurisdiction, String(id), title, date, `https://example.org/${id}`);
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

test("rules select the police topic only for matching phrases", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    for (const [question, filters, ids] of [
      ["臺中市警政相關的提案", { jurisdiction: "臺中市", topic: "police" }, [5, 1]],
      ["警察有關的提案", { topic: "police" }, [5, 1, 3]],
      // 泛稱尾詞（議題／問題）不能留在 q，否則會把主題搜尋變成空結果
      ["警察有關的議題", { topic: "police" }, [5, 1, 3]],
      ["治安方面的問題", { topic: "police" }, [5, 1, 3]],
      ["臺中市治安議題的監視器", { jurisdiction: "臺中市", topic: "police", q: "監視器" }, [5]],
      ["臺北市警察局監視器", { jurisdiction: "臺北市", q: "警察局監視器" }, [3]],
    ]) {
      const result = await ask({ NATIONAL_DB: db }, question);
      assert.deepEqual(result.filters, filters);
      assert.deepEqual(result.records.map(row => row.id), ids);
    }
  } finally { console.error = originalError; sqlite.close(); }
});

test("model parsing and date retry retain the police topic", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let modelFilters = { q: "監視器", jurisdiction: "臺中市" };
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(modelFilters) } }] });
  console.error = () => {};
  try {
    let result = await ask(env, "臺中市治安議題的監視器");
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.deepEqual(result.filters, { q: "監視器", jurisdiction: "臺中市", topic: "police" });
    assert.deepEqual(result.records.map(row => row.id), [5]);

    modelFilters = { q: "監視器", jurisdiction: "臺中市", from: "2030-01-01" };
    result = await ask(env, "臺中市治安議題的監視器");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "監視器", jurisdiction: "臺中市", topic: "police" });
    assert.ok(result.notice.includes("日期"));
    assert.deepEqual(result.records.map(row => row.id), [5]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
