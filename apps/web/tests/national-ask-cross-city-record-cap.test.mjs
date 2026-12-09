import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask caps cross-city extras so every cited id stays within the first 48 records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  const cities = [["臺北市", 1, "2026-11-01"], ["新北市", 21, "2026-10-01"], ["桃園市", 41, "2026-09-01"], ["臺中市", 61, "2026-08-01"]];
  for (const [city, firstId, firstDay] of cities) {
    const base = Date.parse(firstDay + "T00:00:00Z");
    for (let i = 0; i < 20; i++) {
      const id = firstId + i;
      insert.run(id, "council_written_interpellation", city, String(id), `詐騙防制質詢${id}`, new Date(base + i * 86400000).toISOString().slice(0, 10));
    }
  }
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙"}' } }] });
    const result = await (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "六都議會同時都有人問的詐騙議題有哪些？" }),
    }), env)).json();
    assert.equal(result.parser.kind, "llm");
    assert.ok(result.records.length <= 48);
    const ids = result.records.map(row => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids.slice(0, 20), Array.from({ length: 20 }, (_, i) => 20 - i));
    for (const city of ["新北市", "桃園市", "臺中市"]) assert.ok(result.records.some(row => row.jurisdiction === city));
    const sentences = result.answer.sentences.filter(sentence => sentence.text.startsWith("依本頁六都紀錄，各市標題較常出現的警政詞："));
    assert.equal(sentences.length, 1);
    assert.ok(sentences[0].text.includes("臺中市 詐騙 20 筆"));
    assert.ok(sentences[0].text.includes("新北市 詐騙 20 筆"));
    for (const sentence of result.answer.sentences) {
      for (const id of sentence.record_ids ?? []) assert.ok(ids.includes(id));
    }
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
