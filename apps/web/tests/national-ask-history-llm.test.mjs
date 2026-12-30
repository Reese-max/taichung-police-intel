import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask rewrites follow-ups inside the same model parse call", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "詐騙防制", "https://example.org/1");
  insert.run(2, "臺中市", "2", "酒駕防制", "https://example.org/2");
  insert.run(3, "高雄市", "3", "酒駕防制", "https://example.org/3");
  sqlite.exec("UPDATE records SET kind = 'council_qa' WHERE id IN (1, 2, 3)");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = "{}";
  const calls = [];
  globalThis.fetch = async (_url, init) => {
    calls.push(JSON.parse(init.body));
    return Response.json({ choices: [{ message: { content } }] });
  };
  console.error = () => {};
  const post = body => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), env);
  const ids = result => result.records.map(row => row.id).sort((a, b) => a - b);
  try {
    content = '{"q":"酒駕","jurisdiction":"臺中市","standalone_question":"臺中市酒駕質詢"}';
    let response = await post({ question: "改問酒駕的部分", history: [{ question: "臺中市詐騙質詢" }] });
    assert.equal(response.status, 200);
    let result = await response.json();
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.standalone_question, "臺中市酒駕質詢");
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.equal(result.filters.q, "酒駕");
    assert.equal(result.filters.standalone_question, undefined);
    assert.deepEqual(ids(result), [2]);
    assert.ok(calls[0].messages[0].content.includes("standalone_question"));
    assert.equal(calls[0].messages[1].content, "先前的問題：\n1. 臺中市詐騙質詢\n目前的問題：改問酒駕的部分");

    calls.length = 0;
    content = '{"q":"詐騙","jurisdiction":"臺中市","standalone_question":"別的問題"}';
    result = await (await post({ question: "臺中市詐騙質詢" })).json();
    assert.equal(result.standalone_question, "臺中市詐騙質詢");
    assert.equal(calls[0].messages[1].content, "臺中市詐騙質詢");
    assert.ok(!calls[0].messages[0].content.includes("standalone_question"));

    calls.length = 0;
    content = '{"q":"酒駕","standalone_question":""}';
    result = await (await post({ question: "那高雄呢？", history: [{ question: "臺中市酒駕質詢" }] })).json();
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.standalone_question, "高雄市酒駕質詢");
    assert.equal(result.filters.jurisdiction, "高雄市");
    assert.deepEqual(ids(result), [3]);

    content = `{"q":"酒駕","standalone_question":"${"字".repeat(201)}"}`;
    result = await (await post({ question: "那高雄呢？", history: [{ question: "臺中市酒駕質詢" }] })).json();
    assert.equal(result.standalone_question, "高雄市酒駕質詢");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
