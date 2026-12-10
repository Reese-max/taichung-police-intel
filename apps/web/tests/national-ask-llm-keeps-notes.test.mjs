import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("llm answer keeps the uncovered-source note and the data-as-of sentence", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'stats_bulletin', '全國', ?, ?, ?, ?, ?, 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "交通違規統計", "2026-11-25", "https://example.org/1", "2026-12-09T00:00:00Z");
  insert.run(2, "2", "失蹤人口統計", "2026-12-09", "https://example.org/2", "2026-12-09T00:00:00Z");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async () => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "統計" }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"警政署曾發布失蹤人口統計通報。","ids":[2]}]}' } }] });
  try {
    const written = await request();
    assert.equal(written.answer.kind, "llm");
    const uncovered = written.answer.sentences.find(sentence => sentence.text.includes("本站目前還沒有收錄警政統計數字的完整資料表"));
    assert.ok(uncovered);
    assert.deepEqual([...uncovered.record_ids].sort(), [1, 2]);
    const llmIndex = written.answer.sentences.findIndex(sentence => sentence.text === "警政署曾發布失蹤人口統計通報。"
      && Array.isArray(sentence.record_ids) && sentence.record_ids.length === 1 && sentence.record_ids[0] === 2);
    assert.ok(llmIndex >= 0);
    assert.ok(llmIndex > written.answer.sentences.indexOf(uncovered));
    assert.equal(written.answer.sentences.at(-1).text, "這些紀錄最近一次同步於 2026-12-09（資料截至日期）。");

    env.NATIONAL_ASK_LLM_ANSWER = "false";
    const disabled = await request();
    assert.equal(disabled.answer.kind, "template");
    assert.equal(disabled.answer.sentences.at(-1).text, "這些紀錄最近一次同步於 2026-12-09（資料截至日期）。");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
