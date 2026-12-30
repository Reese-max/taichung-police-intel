import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { asksTopicGrowth, topicGrowthWindows, topicGrowthSentences } from "../../../workers/query-gateway/src/national-topic-growth.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const QUESTION = "臺中市議會2023年和2024年質詢次數增加最多的警政議題是什麼？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('詐騙'),('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null);
  return sqlite;
}

function wrapDb(sqlite, { failOnRecordsAll } = {}) {
  let allCalls = 0;
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const counted = /FROM records\b/.test(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => {
        if (counted) {
          allCalls += 1;
          if (allCalls === failOnRecordsAll) throw new Error("store down");
        }
        return { success: true, results: statement.all(...values) };
      } });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}

async function ask(question, db) {
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

function growthRows() {
  const rows = [];
  let id = 0;
  for (let i = 0; i < 30; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：酒駕取締", event_date: dayAfter("2023-03-01", i), proposer: "陳志強" });
  for (let i = 0; i < 10; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2023-05-01", i), proposer: "陳志強" });
  for (let i = 0; i < 25; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2024-03-01", i), proposer: "陳志強" });
  for (let i = 0; i < 12; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：酒駕取締", event_date: dayAfter("2024-05-01", i), proposer: "陳志強" });
  return rows;
}

test("topicGrowthWindows splits a stated period into two equal halves", () => {
  assert.deepEqual(topicGrowthWindows({ from: "2023-01-01", to: "2024-12-31" }, "2026-12-30"), {
    older: { from: "2023-01-01", to: "2023-12-31" },
    newer: { from: "2024-01-01", to: "2024-12-31" },
  });
  assert.deepEqual(topicGrowthWindows({}, "2026-12-30"), {
    older: { from: "2024-12-31", to: "2025-12-30" },
    newer: { from: "2025-12-31", to: "2026-12-30" },
  });
  assert.equal(topicGrowthWindows({ from: "2024-06-01", to: "2024-06-01" }, "2026-12-30"), null);
  const clamped = topicGrowthWindows({ from: "2026-01-01", to: "2030-06-30" }, "2026-12-30");
  assert.equal(clamped.newer.to, "2026-12-30");
  assert.deepEqual(clamped, {
    older: { from: "2026-01-01", to: "2026-07-01" },
    newer: { from: "2026-07-02", to: "2026-12-30" },
  });
});

test("asksTopicGrowth only accepts growth questions that ask for a topic", () => {
  assert.equal(asksTopicGrowth(QUESTION), true);
  assert.equal(asksTopicGrowth("桃園市議員質詢監視器的數量增加了嗎？"), false);
  assert.equal(asksTopicGrowth("警察局對數量增加最多的詐騙議題怎麼答？"), false);
  assert.equal(asksTopicGrowth(null), false);
});

test("national ask compares two equal date windows for topic growth", async (t) => {
  await t.test("reports the topic that actually grew, with both window dates and counts", async () => {
    const sqlite = await seededDb(growthRows());
    try {
      const { status, result } = await ask(QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.includes("「詐騙」（10→25 筆）"), first.text);
      assert.ok(first.text.includes("2023-01-01 至 2023-12-31"), first.text);
      assert.ok(first.text.includes("2024-01-01 至 2024-12-31"), first.text);
      assert.ok(!first.text.includes("酒駕"), first.text);
      assert.ok(!first.text.includes("本頁"), first.text);
      assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("前一段 40 筆、後一段 37 筆")));
      assert.ok(!result.answer.sentences.some(sentence => sentence.text.startsWith("警政詞筆數前後比較：")));
      const present = new Set(result.records.map(row => row.id));
      for (const sentence of result.answer.sentences) {
        for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
      }
      const expected = [...result.records].sort((a, b) => (b.event_date ?? "").localeCompare(a.event_date ?? "") || b.id - a.id).slice(0, 20).map(row => row.id);
      assert.deepEqual(result.records.slice(0, 20).map(row => row.id), expected);
    } finally { sqlite.close(); }
  });

  await t.test("a window with no records is stated openly, never ranked", async () => {
    const sqlite = await seededDb(growthRows().slice(40));
    try {
      const { status, result } = await ask(QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.includes("無法比較"), first.text);
      assert.ok(first.text.includes("有 0 筆"), first.text);
      assert.ok(!result.answer.sentences.some(sentence => sentence.text.includes("增加最多的警政議題是")));
    } finally { sqlite.close(); }
  });
});

test("topicGrowthSentences never ranks an incomplete window", () => {
  const windows = { older: { from: "2024-01-01", to: "2024-06-30" }, newer: { from: "2024-07-01", to: "2024-12-31" } };
  const rows = [{ id: 1, kind: "council_qa", title: "詐騙車手", event_date: "2024-03-01" }];
  for (const sides of [
    [{ records: rows, complete: false }, { records: rows, complete: true }],
    [{ records: rows, complete: true }, { records: rows, complete: false }],
    [{ records: rows, complete: false }, { records: rows, complete: false }],
  ]) {
    const sentences = topicGrowthSentences(windows, ...sides, "哪個警政議題增加最多？");
    assert.equal(sentences.length, 1);
    assert.ok(sentences[0].text.includes("無法可靠比較"), sentences[0].text);
    assert.deepEqual(sentences[0].record_ids, []);
  }
});

test("topicGrowthSentences counts only written interpellations for 書面質詢 questions", () => {
  const windows = { older: { from: "2024-01-01", to: "2024-06-30" }, newer: { from: "2024-07-01", to: "2024-12-31" } };
  const older = { records: [
    { id: 1, kind: "council_written_interpellation", title: "監視器增設", event_date: "2024-02-01" },
    { id: 2, kind: "council_qa", title: "王議員問警察局：詐騙", event_date: "2024-02-02" },
    { id: 3, kind: "council_qa", title: "王議員問警察局：詐騙", event_date: "2024-02-03" },
  ], complete: true };
  const newer = { records: [
    { id: 4, kind: "council_written_interpellation", title: "監視器維修", event_date: "2024-08-01" },
    { id: 5, kind: "council_written_interpellation", title: "監視器增設", event_date: "2024-08-02" },
    { id: 6, kind: "council_qa", title: "王議員問警察局：詐騙", event_date: "2024-08-03" },
  ], complete: true };
  const sentences = topicGrowthSentences(windows, older, newer, "最近書面質詢增加最多的警政議題是什麼？");
  assert.ok(sentences[0].text.includes("「監視器」（1→2 筆）"), sentences[0].text);
  assert.ok(!sentences[0].text.includes("詐騙"), sentences[0].text);
  assert.ok(sentences[1].text.includes("前一段 1 筆、後一段 2 筆"), sentences[1].text);
});

test("topicGrowthSentences says nothing grew when every topic held or fell", () => {
  const windows = { older: { from: "2024-01-01", to: "2024-06-30" }, newer: { from: "2024-07-01", to: "2024-12-31" } };
  const older = { records: [
    { id: 1, kind: "council_qa", title: "王議員問警察局：詐騙車手", event_date: "2024-02-01" },
    { id: 2, kind: "council_qa", title: "王議員問警察局：詐騙宣導", event_date: "2024-02-02" },
    { id: 3, kind: "council_qa", title: "王議員問警察局：酒駕取締", event_date: "2024-02-03" },
  ], complete: true };
  const newer = { records: [
    { id: 4, kind: "council_qa", title: "王議員問警察局：詐騙車手", event_date: "2024-08-01" },
    { id: 5, kind: "council_qa", title: "王議員問警察局：酒駕取締", event_date: "2024-08-02" },
  ], complete: true };
  const sentences = topicGrowthSentences(windows, older, newer, "哪個警政議題增加最多？");
  assert.ok(sentences[0].text.includes("沒有警政議題的質詢筆數增加"), sentences[0].text);
  assert.equal(sentences.length, 2);
  assert.ok(sentences[1].text.includes("前一段 3 筆、後一段 2 筆"), sentences[1].text);
});
