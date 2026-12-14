import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer returns a fixed message for empty input", () => {
  const expected = { as_of: null, sentences: [{ text: "查不到符合條件的紀錄。", record_ids: [] }] };
  assert.deepEqual(buildAskAnswer([]), expected);
  assert.deepEqual(buildAskAnswer(null), expected);
});

test("buildAskAnswer builds five sentences bound to record ids", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "臺中市", event_date: "2026-03-01", fetched_at: "2026-12-06T01:00:00Z" },
    { id: 2, jurisdiction: "臺中市", title: "警力增補", case_number: "A-12", event_date: "2026-05-02", fetched_at: "2026-12-06T01:00:00Z" },
    { id: 3, jurisdiction: "高雄市", event_date: null, fetched_at: "2026-12-06T01:00:00Z" },
    { id: 4, jurisdiction: "新北市", event_date: "2026-05-02", fetched_at: "2026-12-05T00:00:00Z" },
    { id: 5, jurisdiction: "臺南市", event_date: "2025-01-01", fetched_at: "2026-12-05T00:00:00Z" },
    { id: 6, jurisdiction: "臺中市", event_date: null, fetched_at: "2026-12-05T00:00:00Z" },
  ], { total: 42, total_capped: false });
  assert.equal(answer.as_of, "2026-12-06");
  assert.equal(answer.sentences.length, 5);
  assert.deepEqual(answer.sentences[0], { text: "共找到 42 筆符合條件的紀錄，本頁列出 6 筆。", record_ids: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(answer.sentences[1], { text: "本頁紀錄的轄區分布：臺中市 3 筆、高雄市 1 筆、新北市 1 筆等 4 個轄區。", record_ids: [1, 2, 3, 4, 6] });
  assert.deepEqual(answer.sentences[2], { text: "日期最新的 3 筆：臺中市「警力增補」（2026-05-02，案號 A-12）；新北市「（無標題）」（2026-05-02）；臺中市「（無標題）」（2026-03-01）。", record_ids: [2, 4, 1] });
  assert.deepEqual(answer.sentences[3], { text: "其中 2 筆沒有標示日期。", record_ids: [3, 6] });
  assert.deepEqual(answer.sentences[4], { text: "這些紀錄最近一次同步於 2026-12-06（資料截至日期）。", record_ids: [1, 2, 3] });
});

test("buildAskAnswer handles missing total and capped totals", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "臺中市" }];
  const missing = buildAskAnswer(records);
  assert.equal(missing.sentences[0].text, "本頁列出 2 筆符合條件的紀錄。");
  const capped = buildAskAnswer(records, { total: 7, total_capped: true });
  assert.ok(capped.sentences[0].text.startsWith("共找到 7+ 筆"));
});

test("buildAskAnswer truncates long titles and reports undated pages", () => {
  const records = [
    { id: 1, jurisdiction: "臺中市", title: "警".repeat(50), event_date: "2026-01-01" },
    { id: 2, jurisdiction: "臺中市" },
  ];
  const answer = buildAskAnswer(records);
  assert.ok(answer.sentences[2].text.includes(`「${"警".repeat(40)}…」`));

  const undated = buildAskAnswer([
    { id: 1, jurisdiction: "臺中市", fetched_at: "t" },
    { id: 2, jurisdiction: "高雄市" },
  ]);
  assert.equal(undated.as_of, null);
  assert.equal(undated.sentences.length, 3);
  assert.deepEqual(undated.sentences[2], { text: "本頁紀錄都沒有標示日期；本頁前 2 筆：臺中市「（無標題）」；高雄市「（無標題）」。請以官方連結確認時間。", record_ids: [1, 2] });
  assert.equal(undated.sentences.some(sentence => sentence.text.startsWith("其中 ")), false);
});

test("buildAskAnswer ignores entries that are not records with integer ids", () => {
  const answer = buildAskAnswer([null, "x", { id: "y" }, { id: 1, jurisdiction: "臺中市" }]);
  assert.deepEqual(answer.sentences[0].record_ids, [1]);
  assert.equal(answer.sentences[0].text, "本頁列出 1 筆符合條件的紀錄。");
});

test("national ask response includes a deterministic answer bound to records", async () => {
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
    assert.ok(json.answer.sentences.some(sentence => sentence.text === "共找到 25 筆符合條件的紀錄，本頁列出 20 筆。"));
    const ids = new Set(json.records.map(record => record.id));
    for (const sentence of json.answer.sentences) {
      for (const id of sentence.record_ids) assert.ok(ids.has(id));
    }
  } finally { console.error = originalError; sqlite.close(); }
});
