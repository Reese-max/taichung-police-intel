import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_qa", "臺南市", "1", "張有義議員問酒駕案件", "2026-03-01", "臺南市議會議事錄 市政總質詢", "警察局答復酒駕案件稽查作為", "張有義");
  insert.run(2, "council_qa", "臺南市", "2", "陳大明議員問酒駕執法", "2026-04-01", "臺南市議會議事錄 業務質詢（市政府業務報告及質詢）", "警察局答復酒駕執法成效", "陳大明");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  return { sqlite, ask };
}

test("labelled Tainan records answer only the named meeting", async () => {
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask("臺南市政府警察局在市政總質詢怎麼答復酒駕問題？");
    assert.deepEqual(result.records.map(row => row.id), [1], JSON.stringify(result));
    assert.equal(result.meeting, "general");
    assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("沒有標示會議種類")),
      JSON.stringify(result.answer.sentences));

    result = await ask("臺南市政府警察局在業務質詢怎麼答復酒駕問題？");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    assert.equal(result.meeting, "business");
    assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("沒有標示會議種類")),
      JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); }
});
