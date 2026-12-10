import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { verifyLlmAnswerSentences } from "../../../workers/query-gateway/src/national-ask.js";

const R1 = { id: 1, event_date: "2026-03-05T00:00:00", jurisdiction: "臺中市", title: "詐騙防制質詢", outcome: "警察局答復將加強宣導，已破獲35件", case_number: "第4屆第3次定期會" };
const R2 = { id: 2, event_date: "2026-04-10", jurisdiction: "臺中市", title: "交通改善", outcome: null, case_number: "" };

test("verifyLlmAnswerSentences keeps sentences whose facts match the cited records", () => {
  assert.deepEqual(verifyLlmAnswerSentences([{ text: "2026年3月5日警察局答復已破獲35件。[1]", record_ids: [1] }], [R1, R2]),
    [{ text: "2026年3月5日警察局答復已破獲35件。", record_ids: [1] }]);
  assert.deepEqual(verifyLlmAnswerSentences([{ text: "115年3月5日警察局答復已破獲35件。[1]", record_ids: [1] }], [R1, R2]),
    [{ text: "115年3月5日警察局答復已破獲35件。", record_ids: [1] }]);
  assert.deepEqual(verifyLlmAnswerSentences([{ text: "警察局表示「將加強宣導」。[1]", record_ids: [1] }], [R1, R2]),
    [{ text: "警察局表示「將加強宣導」。", record_ids: [1] }]);
});

test("verifyLlmAnswerSentences drops unverifiable sentences and returns null when all are bad", () => {
  const one = item => verifyLlmAnswerSentences([item], [R1, R2]);
  assert.equal(one({ text: "警方加強宣導。", record_ids: [99] }), null);
  assert.equal(one({ text: "2026-03-06警察局答復加強宣導。", record_ids: [1] }), null);
  assert.equal(one({ text: "警察局表示「會加強宣導」。", record_ids: [1] }), null);
  assert.equal(one({ text: "警察局答復已破獲36件。", record_ids: [1] }), null);
  assert.equal(one({ text: "2026-03-05臺中市議會審議交通改善案。", record_ids: [2] }), null);
  assert.equal(one({ text: "詳見 https://example.org", record_ids: [1] }), null);
  assert.equal(one({ text: "案".repeat(201), record_ids: [1] }), null);
  const thirteen = Array.from({ length: 13 }, (_, index) => ({ id: index + 1 }));
  assert.equal(verifyLlmAnswerSentences([{ text: "議會曾審議本案。", record_ids: [13] }], thirteen), null);
});

test("verifyLlmAnswerSentences returns kept sentences unless more than half were dropped", () => {
  const good1 = { text: "2026年3月5日警察局答復已破獲35件。", record_ids: [1] };
  const good2 = { text: "臺中市議會曾審議交通改善案。", record_ids: [2] };
  const bad = { text: "警察局答復已破獲36件。", record_ids: [1] };
  assert.deepEqual(verifyLlmAnswerSentences([good1, bad, good2], [R1, R2]), [good1, good2]);
  assert.deepEqual(verifyLlmAnswerSentences([good1, bad], [R1, R2]), [good1]);
  assert.equal(verifyLlmAnswerSentences([good1, bad, { text: "已破獲37件。", record_ids: [1] }], [R1, R2]), null);
});

test("national ask falls back to the template when the written answer fails verification", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "交通改善", "2026-01-01", "https://example.org/1");
  insert.run(2, "臺中市", "2", "交通改善", "2026-02-01", "https://example.org/2");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async () => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "交通" }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  let respond = () => new Response("missing mock", { status: 500 });
  globalThis.fetch = async (_url, options) => respond();
  try {
    env.NATIONAL_ASK_LLM_ANSWER = "false";
    const baseline = (await request()).answer.sentences;

    env.NATIONAL_ASK_LLM_ANSWER = "true";
    respond = () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"2025-12-31臺中市議會審議交通改善案。","ids":[2]}]}' } }] });
    let result = await request();
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "MODEL_ANSWER_UNVERIFIED");
    assert.deepEqual(result.answer.sentences, baseline);

    respond = () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"臺中市議會曾審議交通改善案。","ids":[2]}]}' } }] });
    result = await request();
    assert.equal(result.answer.kind, "llm");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
