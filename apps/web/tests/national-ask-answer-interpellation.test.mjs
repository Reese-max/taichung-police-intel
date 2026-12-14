import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer, COUNCIL_INTERPELLATION_NOTE } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer appends the no-council-interpellation note to the count sentence", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }];
  const withNote = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "酒駕", jurisdiction: "臺中市" } });
  assert.equal(withNote.sentences[0].text, "共找到 1 筆符合條件的紀錄，本頁列出 1 筆。" + COUNCIL_INTERPELLATION_NOTE);
  const without = buildAskAnswer(records, { total: 1, total_capped: false, filters: { q: "酒駕", jurisdiction: "臺中市" } });
  assert.equal(withNote.sentences.length, without.sentences.length);
});

test("buildAskAnswer skips the note when the filter is 立法院", () => {
  const records = [{ id: 1, jurisdiction: "立法院" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "酒駕", jurisdiction: "立法院" } });
  assert.ok(!answer.sentences[0].text.includes(COUNCIL_INTERPELLATION_NOTE));
});

test("buildAskAnswer appends the note to the empty-result sentence", () => {
  assert.deepEqual(
    buildAskAnswer([], { asks_interpellation: true, filters: { q: "酒駕", jurisdiction: "高雄市" } }).sentences,
    [{ text: "查詢條件：關鍵字「酒駕」、轄區 高雄市；查不到符合條件的紀錄。" + COUNCIL_INTERPELLATION_NOTE, record_ids: [] }]);
});

test("buildAskAnswer appends the note when no jurisdiction is filtered", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "高雄市" }];
  const answer = buildAskAnswer(records, { total: 2, total_capped: false, asks_interpellation: true, filters: { q: "酒駕" } });
  assert.ok(answer.sentences[0].text.endsWith(COUNCIL_INTERPELLATION_NOTE));
});

test("buildAskAnswer output is unchanged when asks_interpellation is not true", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "高雄市" }];
  const without = buildAskAnswer(records, { filters: { q: "x" } });
  assert.deepEqual(without, buildAskAnswer(records, { filters: { q: "x" }, asks_interpellation: false }));
  assert.ok(without.sentences.every(sentence => !sentence.text.includes(COUNCIL_INTERPELLATION_NOTE)));
});

test("national ask answer notes missing council interpellations only for 質詢 questions", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 25; i++) {
    insert.run(i, String(i), `交通改善第${i}案`, `2026-01-${String(i).padStart(2, "0")}`, `https://example.org/${i}`);
  }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const ask = question => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  const originalError = console.error;
  console.error = () => {};
  try {
    const interp = await ask("臺中市交通改善質詢");
    assert.equal(interp.status, 200);
    const interpJson = await interp.json();
    assert.ok(interpJson.answer.sentences.some(sentence => sentence.text.endsWith(COUNCIL_INTERPELLATION_NOTE)));

    const bill = await ask("臺中市交通改善提案");
    assert.equal(bill.status, 200);
    const billJson = await bill.json();
    assert.ok(!billJson.answer.sentences.some(sentence => sentence.text.includes(COUNCIL_INTERPELLATION_NOTE)));
  } finally { console.error = originalError; sqlite.close(); }
});
