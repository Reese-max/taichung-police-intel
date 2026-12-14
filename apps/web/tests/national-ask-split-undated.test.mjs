import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask retries the split keyword after dropping the date range", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "增設監視器與改善路燈", "https://example.org/1");
  insert.run(2, "2", "公園綠化", "https://example.org/2");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = '{"q":"監視器路燈"}';
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    let result = await request("今年各縣市議會對監視器路燈有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.filters.q.includes(" "));
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, undefined);
    assert.ok(result.notice.includes("原關鍵字「監視器路燈」查無結果"));
    assert.ok(result.notice.includes("已捨棄日期範圍重試"));
    assert.ok(result.answer.sentences.slice(2).some(sentence => sentence.text.startsWith("在 ")));
    const ids = new Set(result.records.map(row => row.id));
    for (const sentence of result.answer.sentences)
      for (const id of sentence.record_ids) assert.ok(ids.has(id));
    content = '{"q":"停車場"}';
    result = await request("今年各縣市議會對停車場有什麼提案？");
    assert.equal(result.parser.kind, "rules");
    assert.equal(result.parser.fallback_reason, "MODEL_NO_RESULTS");
    assert.equal(result.records.length, 0);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
