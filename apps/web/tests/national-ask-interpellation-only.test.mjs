import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { KHH_CATALOG_KEYWORD_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('監視器')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const ask = async (env, question, history) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(history === undefined ? { question } : { question, history }),
  }), env)).json();
  return { sqlite, db, insert, ask };
}

const envFor = db => ({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" });

test("a 質詢 question that finds none says so and only counts the bills apart", async () => {
  const { sqlite, db, insert, ask } = await setup();
  insert.run(1, "bill", "高雄市", "1", "詐騙防制宣導", null, null, null, null);
  insert.run(2, "bill", "高雄市", "2", "防制詐騙條例", null, null, null, null);
  const env = envFor(db);
  const originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask(env, "高雄市詐騙質詢");
    assert.deepEqual(result.records, []);
    assert.equal(result.council_type, "interpellation");
    assert.ok(result.answer.sentences[0].text.includes("僅限質詢類紀錄"), result.answer.sentences[0].text);
    const note = result.answer.sentences.find(sentence => sentence.text.includes("因此不列出議案"));
    assert.ok(note !== undefined, JSON.stringify(result.answer.sentences));
    assert.ok(note.text.includes("議案另有 2 筆"), note.text);
    assert.deepEqual(note.record_ids, []);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes(KHH_CATALOG_KEYWORD_NOTE)));
    for (const sentence of result.answer.sentences) {
      for (const id of sentence.record_ids ?? []) assert.ok(![1, 2].includes(id), `bill ${id} cited`);
    }

    result = await ask(env, "那高雄呢？", [{ question: "臺中市詐騙質詢" }]);
    assert.deepEqual(result.records, []);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("因此不列出議案") && sentence.text.includes("議案另有 2 筆")));

    result = await ask(env, "臺南市詐騙質詢");
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("本站查不到符合條件的質詢紀錄，因此不列出議案。")));
    assert.ok(!result.answer.sentences.some(sentence => sentence.text.includes("議案另有")));

    result = await ask(env, "高雄市詐騙議案");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("after a 質詢 question finds nothing, a retry still reaches the real record", async () => {
  const { sqlite, db, insert, ask } = await setup();
  insert.run(10, "bill", "臺中市", "10", "監視器路燈改善", null, null, null, null);
  insert.run(11, "council_qa", "臺中市", "11", "王小明議員問警察局：監視器", "2026-12-01", null, null, "王小明");
  const env = { ...envFor(db), NATIONAL_ASK_ENABLED: "true" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "監視器路燈", jurisdiction: "臺中市" }) } }] });
  try {
    const result = await ask(env, "臺中市議會有哪些議員質詢過監視器路燈？");
    assert.deepEqual(result.records.map(row => row.id), [11]);
    assert.ok(!result.answer.sentences.some(sentence => sentence.text.includes("因此不列出議案")));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
