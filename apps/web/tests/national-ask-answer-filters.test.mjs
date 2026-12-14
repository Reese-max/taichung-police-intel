import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";

test("describeFilters lists every searched condition", () => {
  assert.equal(
    describeFilters({ q: "詐騙", jurisdiction: "高雄市", from: "2025-12-07", to: "2026-12-07", topic: "police", scope: "council" }),
    "查詢條件：關鍵字「詐騙」、轄區 高雄市、日期 2025-12-07 至 2026-12-07、警政主題、僅限議案與質詢類紀錄");
  assert.equal(describeFilters({ q: "監視器" }), "查詢條件：關鍵字「監視器」、轄區不限");
});

test("describeFilters validates dates and reports partial ranges", () => {
  assert.equal(describeFilters({ q: "x", from: "bad" }), "查詢條件：關鍵字「x」、轄區不限");
  assert.equal(describeFilters({ q: "a", to: "2026-12-07" }), "查詢條件：關鍵字「a」、轄區不限、日期至 2026-12-07");
  assert.equal(describeFilters({ q: "a", from: "2026-01-01" }), "查詢條件：關鍵字「a」、轄區不限、日期 2026-01-01 起");
});

test("describeFilters returns an empty string for non-object input", () => {
  assert.equal(describeFilters(null), "");
  assert.equal(describeFilters([]), "");
  assert.equal(describeFilters("x"), "");
  assert.equal(describeFilters(undefined), "");
});

test("buildAskAnswer states the searched conditions on empty results", () => {
  assert.deepEqual(buildAskAnswer([], { filters: { q: "詐騙", jurisdiction: "高雄市" } }).sentences,
    [{ text: "查詢條件：關鍵字「詐騙」、轄區 高雄市；查不到符合條件的紀錄。", record_ids: [] }]);
});

test("buildAskAnswer prefixes the jurisdiction-distribution sentence with conditions", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "臺中市" }];
  const answer = buildAskAnswer(records, { filters: { q: "交通", jurisdiction: "臺中市" } });
  assert.deepEqual(answer.sentences[1],
    { text: "查詢條件：關鍵字「交通」、轄區 臺中市；本頁紀錄的轄區分布：臺中市 2 筆。", record_ids: [1, 2] });
  assert.equal(answer.sentences[0].text, "本頁列出 2 筆符合條件的紀錄。");
});

test("buildAskAnswer output is unchanged without valid filters", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "臺中市" }];
  assert.deepEqual(buildAskAnswer(records, { filters: null }), buildAskAnswer(records));
});

test("national ask answer states the searched conditions", async () => {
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
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市交通改善" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.ok(json.answer.sentences.some(sentence => sentence.text.startsWith("查詢條件：關鍵字「交通改善」、轄區 臺中市；本頁紀錄的轄區分布：")));
  } finally { console.error = originalError; sqlite.close(); }
});
