import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { emptyResultHintSentence, uncoveredSourceNotes, EMPTY_COVERAGE_NOTE, LAW_ORDER_SUGGESTION, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredSourceNotes flags law questions", () => {
  assert.equal(uncoveredSourceNotes("酒駕罰則是什麼"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("道路交通管理處罰條例第35條"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("第一百條"), UNCOVERED_LAW_NOTE);
});

test("uncoveredSourceNotes flags statistics questions", () => {
  assert.equal(uncoveredSourceNotes("去年詐騙統計"), UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes joins law and statistics notes", () => {
  assert.equal(uncoveredSourceNotes("法規與統計"), UNCOVERED_LAW_NOTE + UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes stays silent for other or non-string input", () => {
  assert.equal(uncoveredSourceNotes("臺中市交通改善"), "");
  assert.equal(uncoveredSourceNotes(undefined), "");
  assert.equal(uncoveredSourceNotes(null), "");
  assert.equal(uncoveredSourceNotes(42), "");
});

test("emptyResultHintSentence appends the uncovered-source note for law questions", () => {
  const hint = emptyResultHintSentence({}, "酒駕罰則是什麼");
  assert.equal(hint.text, "可以改這樣問：寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）；" + LAW_ORDER_SUGGESTION + "。" + UNCOVERED_LAW_NOTE + EMPTY_COVERAGE_NOTE);
  assert.deepEqual(hint.record_ids, []);
});

test("emptyResultHintSentence is unchanged when the question matches nothing", () => {
  assert.equal(emptyResultHintSentence({ q: "詐騙" }).text, emptyResultHintSentence({ q: "詐騙" }, "臺中市交通改善").text);
});

test("national ask tells the officer that law text is not covered", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "道路交通管理處罰條例第35條罰則" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    const last = json.answer.sentences[json.answer.sentences.length - 1];
    assert.ok(last.text.startsWith("可以改這樣問："));
    assert.ok(last.text.includes(UNCOVERED_LAW_NOTE));
    assert.deepEqual(last.record_ids, []);
  } finally { console.error = originalError; sqlite.close(); }
});
