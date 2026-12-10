import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { llmAnswerRecordLines } from "../../../workers/query-gateway/src/national-ask.js";

test("llmAnswerRecordLines lists at most twelve records without URLs", () => {
  const line = llmAnswerRecordLines([{ id: 7, event_date: "2026-03-05T00:00:00", jurisdiction: "臺中市", title: "字".repeat(70), outcome: "答".repeat(130), case_number: "第4屆", official_url: "https://example.org/7" }]);
  assert.ok(line.startsWith("[7] 2026-03-05｜臺中市｜"));
  assert.ok(line.includes("字".repeat(60)));
  assert.ok(!line.includes("字".repeat(61)));
  assert.ok(line.includes("答".repeat(120)));
  assert.ok(!line.includes("答".repeat(121)));
  assert.ok(line.endsWith("｜第4屆"));
  assert.ok(!line.includes("https://"));
  const many = Array.from({ length: 13 }, (_, index) => ({ id: index + 1 }));
  assert.equal(llmAnswerRecordLines(many).split("\n").length, 12);
  assert.equal(llmAnswerRecordLines([{ id: "x" }]), "");
  const missing = llmAnswerRecordLines([{ id: 3, title: "採購" }]);
  assert.ok(missing.includes("未標示日期"));
  assert.ok(missing.includes("未標示轄區"));
});

test("national ask writes the answer with MiniMax and falls back to the template", async () => {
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
  let calls = 0, bodies = [], respond = () => new Response("missing mock", { status: 500 });
  globalThis.fetch = async (_url, options) => { calls++; bodies.push(JSON.parse(options.body)); return respond(); };
  try {
    respond = () => Response.json({ choices: [{ message: { content: '<think>x</think>{"sentences":[{"text":"臺中市議會曾審議交通改善案。","ids":[2]}]}' } }] });
    calls = 0; bodies = [];
    const written = await request();
    assert.equal(written.answer.kind, "llm");
    assert.equal(written.answer.fallback_reason, undefined);
    assert.deepEqual(written.answer.sentences.at(-1), { text: "臺中市議會曾審議交通改善案。", record_ids: [2] });
    assert.match(written.answer.sentences[0].text, /共找到|本頁列出/);
    assert.equal(calls, 1);
    assert.equal(bodies[0].temperature, 0.2);
    assert.equal(bodies[0].max_tokens, 800);
    assert.equal(bodies[0].model, "MiniMax-M2.7");
    assert.ok(bodies[0].messages[0].content.includes("[1]") && bodies[0].messages[0].content.includes("[2]"));
    assert.ok(!bodies[0].messages[0].content.includes("https://example.org"));
    assert.equal(bodies[0].messages[1].content, "交通");

    env.NATIONAL_ASK_LLM_ANSWER = "false";
    calls = 0;
    const disabled = await request();
    assert.equal(calls, 0);
    assert.equal(disabled.answer.kind, "template");
    assert.equal(disabled.answer.fallback_reason, "DISABLED");
    const baseline = disabled.answer.sentences;

    env.NATIONAL_ASK_LLM_ANSWER = "true";
    respond = () => Response.json({ choices: [{ message: { content: "not json" } }] });
    let result = await request();
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "MODEL_OUTPUT_INVALID");
    assert.deepEqual(result.answer.sentences, baseline);

    respond = () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"x","ids":[]}]}' } }] });
    result = await request();
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "MODEL_OUTPUT_INVALID");

    respond = () => { throw Object.assign(new Error("aborted"), { name: "AbortError" }); };
    result = await request();
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "MODEL_TIMEOUT");
    assert.deepEqual(result.answer.sentences, baseline);

    respond = () => new Response("x", { status: 500 });
    result = await request();
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "MODEL_HTTP_500");

    delete env.MINIMAX_API_KEY;
    calls = 0;
    result = await request();
    assert.equal(calls, 0);
    assert.equal(result.answer.kind, "template");
    assert.equal(result.answer.fallback_reason, "KEY_MISSING");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
