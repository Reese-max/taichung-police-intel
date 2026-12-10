import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_RECORDS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredSourceSentence appends the records note for law questions", () => {
  assert.deepEqual(uncoveredSourceSentence("酒駕罰則是什麼"), { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] });
});

test("uncoveredSourceSentence appends the records note for statistics questions", () => {
  assert.equal(uncoveredSourceSentence("去年詐騙統計").text, UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE);
});

test("uncoveredSourceSentence stays silent for other or non-string input", () => {
  assert.equal(uncoveredSourceSentence("臺中市交通改善"), null);
  assert.equal(uncoveredSourceSentence(undefined), null);
  assert.equal(uncoveredSourceSentence(42), null);
});

async function ask(question, titles) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, '2026-02-01', 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY')");
  titles.forEach((title, index) => insert.run(index + 1, String(index + 1), title));
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return await response.json();
  } finally { console.error = originalError; sqlite.close(); }
}

test("ask opens with the uncovered-records note when a law question still finds records", async () => {
  const json = await ask("臺中市議會監視器法規", ["監視器法規修正草案", "監視器法規修正草案"]);
  assert.ok(json.records.length > 0);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE);
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
  assert.ok(!json.answer.sentences.slice(1).some(sentence => sentence.text.includes(UNCOVERED_RECORDS_NOTE)));
});

test("ask adds no uncovered-records note when the question is not about law or statistics", async () => {
  const json = await ask("臺中市議會監視器的提案", ["監視器設置", "監視器設置"]);
  assert.ok(json.records.length > 0);
  assert.ok(!json.answer.sentences.some(sentence => sentence.text.includes(UNCOVERED_RECORDS_NOTE)));
});
