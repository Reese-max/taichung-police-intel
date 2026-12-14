import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { emptyResultHintSentence, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence puts the councilor-name check before the filter suggestions", () => {
  assert.deepEqual(emptyResultHintSentence({ jurisdiction: "臺中市" }, "", "王小明"),
    { text: "可以改這樣問：確認議員姓名「王小明」與所屬議會是否正確，或拿掉議員姓名改用議題關鍵字（例如酒駕、詐騙）；拿掉轄區「臺中市」改查全國。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence skips the generic fallback when only the councilor suggestion exists", () => {
  assert.equal(emptyResultHintSentence({}, "", "王小明").text,
    "可以改這樣問：確認議員姓名「王小明」與所屬議會是否正確，或拿掉議員姓名改用議題關鍵字（例如酒駕、詐騙）。" + EMPTY_COVERAGE_NOTE);
});

test("emptyResultHintSentence ignores unusable councilor values", () => {
  const baseline = emptyResultHintSentence({ q: "詐騙" }, "");
  for (const councilor of [undefined, null, "", "  ", 42, "ABC", "王小明王小明"]) {
    assert.deepEqual(emptyResultHintSentence({ q: "詐騙" }, "", councilor), baseline);
  }
});

test("national ask hint names the councilor when a named-councilor question finds nothing", async () => {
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
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市議會王小明議員最近問過警察局什麼？" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    const last = json.answer.sentences[json.answer.sentences.length - 1];
    assert.ok(last.text.startsWith("可以改這樣問：確認議員姓名「王小明」"));
    assert.deepEqual(last.record_ids, []);
  } finally { console.error = originalError; sqlite.close(); }
});
