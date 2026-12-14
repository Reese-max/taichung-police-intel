import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer states the all-hit jurisdiction distribution when counts are provided", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "臺中市" },
    { id: 2, jurisdiction: "高雄市" },
  ], {
    filters: { q: "監視器" },
    jurisdiction_counts: [
      { jurisdiction: "臺中市", count: 12 },
      { jurisdiction: "高雄市", count: 5 },
      { jurisdiction: null, count: 2 },
    ],
  });
  assert.deepEqual(answer.sentences[1], {
    text: "查詢條件：關鍵字「監視器」、轄區不限；全部命中的轄區分布：臺中市 12 筆、高雄市 5 筆、未標示轄區 2 筆。",
    record_ids: [1, 2],
  });
});

test("buildAskAnswer lists at most twelve jurisdictions and only page ids that match", () => {
  const jurisdiction_counts = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"]
    .map((name, index) => ({ jurisdiction: name, count: 13 - index }));
  const answer = buildAskAnswer([{ id: 1, jurisdiction: "臺中市" }], { jurisdiction_counts });
  assert.ok(answer.sentences[1].text.includes("A 13 筆"));
  assert.ok(answer.sentences[1].text.includes("L 2 筆"));
  assert.ok(answer.sentences[1].text.endsWith("等 13 個轄區。"));
  assert.ok(!answer.sentences[1].text.includes("M 1 筆"));
  assert.deepEqual(answer.sentences[1].record_ids, []);
});

test("buildAskAnswer ignores invalid jurisdiction_counts", () => {
  const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "高雄市" }];
  const baseline = buildAskAnswer(records, { filters: { q: "監視器" } });
  for (const jurisdiction_counts of [
    [{ jurisdiction: "臺中市", count: -1 }],
    [{ jurisdiction: "臺中市", count: "3" }],
    [{ jurisdiction: "臺中市", count: 0 }],
    [],
    "x",
  ]) {
    assert.deepEqual(buildAskAnswer(records, { filters: { q: "監視器" }, jurisdiction_counts }), baseline);
  }
});

test("national ask returns jurisdiction_counts only for questions without a jurisdiction", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, '監視器設置', '2026-02-01', 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1");
  insert.run(2, "臺中市", "2");
  insert.run(3, "高雄市", "3");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalError = console.error;
  console.error = () => {};
  try {
    let result = await request("全國議會有哪些關於監視器的提案？");
    assert.deepEqual(result.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 2 },
      { jurisdiction: "高雄市", count: 1 },
    ]);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("全部命中的轄區分布：臺中市 2 筆、高雄市 1 筆")));
    result = await request("臺中市議會監視器");
    assert.ok(!("jurisdiction_counts" in result));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("本頁紀錄的轄區分布")));
  } finally { console.error = originalError; sqlite.close(); }
});
