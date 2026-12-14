import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

// The governed policy fixture contains publication and rights metadata, not a
// national records database. Do not manufacture records to pass these checks.
for (const { label } of CHAT_STARTER_QUESTIONS) {
  test(`starter ${label} returns governed fixture records`, { skip: "governed policy fixture has no national records database" }, () => {});
}

test("keyword retries use the effective term and preserve exact matches", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '桃園市', ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "詐騙質詢", "https://example.org/1");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const question = "桃園市政府警察局在市政總質詢怎麼答復詐騙問題？";
  const ask = async () => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"桃園市"}' } }] });
  try {
    let result = await ask();
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.match(result.notice, /單一詞「詐騙」/);
    for (const item of chatFollowUpSuggestions(question, result)) assert.doesNotMatch(item.question, /怎麼答復|詐騙防制/);
    for (const item of chatEmptyRetrySuggestions(question, { ...result, records: [] })) assert.match(item.question, /詐騙/);
    insert.run(2, "2", "詐騙防制", "https://example.org/2");
    result = await ask();
    assert.equal(result.filters.q, "詐騙防制");
    assert.deepEqual(result.records.map(row => row.id), [2]);
    assert.doesNotMatch(result.notice, /單一詞/);
    env.NATIONAL_ASK_ENABLED = "false";
    result = await ask();
    assert.equal(result.filters.q, "詐騙");
    assert.ok(result.filters.q.length <= 6);
    assert.doesNotMatch(result.filters.q, /怎麼|答復|問題/);
    const noTopic = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "桃園市政府警察局怎麼答復問題？" }),
    }), env);
    const noTopicResult = await noTopic.json();
    assert.equal(noTopicResult.filters.jurisdiction, "桃園市");
    assert.equal(noTopicResult.filters.q, undefined);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});
