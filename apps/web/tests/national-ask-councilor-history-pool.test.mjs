import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { applyCouncilorHistoryPool } from "../../../workers/query-gateway/src/national-councilor-history-pool.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null);
  return sqlite;
}

function wrapDb(sqlite, { failOnRecordsAll, failExtraPage } = {}) {
  let allCalls = 0;
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const counted = /FROM records\b/.test(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => {
        if (counted) {
          allCalls += 1;
          if (allCalls === failOnRecordsAll || (failExtraPage && values.at(-1) === 251)) throw new Error("store down");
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

const question = "臺中市議會王小明議員問過警察局哪些事？";
const rows = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, proposer: "王小明",
  title: `王小明議員問警察局：${i < 25 ? "酒駕取締" : "監視器故障"}`,
  event_date: i < 25 ? dayAfter("2024-01-01", i) : dayAfter("2026-01-01", i - 25) }));

test("councilor history uses the pooled records and preserves citations", async () => {
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(question, wrapDb(sqlite));
    assert.equal(status, 200);
    const sentences = result.answer.sentences;
    assert.ok(sentences[0].text.startsWith("王小明議員在本次查詢有 45 筆質詢紀錄（2024-01-01 至 2026-01-20）"));
    const topics = sentences.find(s => s.text.includes("這 45 筆質詢紀錄"));
    assert.ok(topics && topics.text.includes("「酒駕」25 筆") && topics.text.indexOf("「酒駕」25 筆") < topics.text.indexOf("「監視器」20 筆"));
    assert.ok(sentences.some(s => s.text.startsWith("以上統計本次查詢")));
    assert.ok(!sentences.some(s => s.text.startsWith("依本頁質詢問答，提問議員與質詢日期：") || s.text.startsWith("依本頁質詢問答排序，議員較常問警察局的警政詞：")));
    const ids = result.records.map(r => r.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids.slice(0, 20), Array.from({ length: 20 }, (_, i) => 45 - i));
    for (const sentence of sentences) for (const id of sentence.record_ids ?? []) assert.ok(ids.includes(id));
  } finally { sqlite.close(); }
});

test("count and earliest date use the pool", async () => {
  const sqlite = await seededDb(rows);
  try {
    const count = (await ask("臺中市議會王小明議員質詢過警察局幾次？", wrapDb(sqlite))).result.answer.sentences[0].text;
    assert.ok(count.includes("有 45 筆質詢紀錄") && count.includes("45 個質詢日期（2024-01-01 至 2026-01-20）") && !count.includes("本頁"));
    const earliest = (await ask("臺中市議會王小明議員最早是什麼時候質詢警察局的？", wrapDb(sqlite))).result.answer.sentences[0].text;
    assert.ok(earliest.includes("最早一次質詢是 2024-01-01"));
  } finally { sqlite.close(); }
});

test("pool limit reports older records omitted", async () => {
  const many = Array.from({ length: 1100 }, (_, i) => ({ id: i + 1, proposer: "王小明", title: "王小明議員問警察局：酒駕取締", event_date: dayAfter("2020-01-01", i) }));
  const sqlite = await seededDb(many);
  try {
    const { result } = await ask(question, wrapDb(sqlite));
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("以上統計本次查詢 1020 筆紀錄") && s.text.includes("更早的紀錄未計入")));
  } finally { sqlite.close(); }
});

test("single page keeps the page-level answer", async () => {
  const sqlite = await seededDb(rows.slice(0, 15));
  try {
    const { result } = await ask(question, wrapDb(sqlite));
    assert.ok(result.answer.sentences.some(s => s.text.includes("在本頁有 15 筆質詢紀錄")));
    assert.ok(!result.answer.sentences.some(s => s.text.includes("本次查詢")));
  } finally { sqlite.close(); }
});

test("failed first extra page keeps the page-level answer", async () => {
  const sqlite = await seededDb(rows);
  try {
    const { result } = await ask(question, wrapDb(sqlite, { failExtraPage: true }));
    assert.ok(result.answer.sentences.some(s => s.text.includes("在本頁有 20 筆質詢紀錄")));
    assert.ok(!result.answer.sentences.some(s => s.text.includes("本次查詢")));
  } finally { sqlite.close(); }
});

test("unrelated questions retain the same sentences reference", () => {
  const sentences = [{ text: "原文", record_ids: [] }];
  const result = applyCouncilorHistoryPool(sentences, rows.slice(0, 20), rows, "今天天氣如何？");
  assert.equal(result.sentences, sentences);
  assert.deepEqual(result.extras, []);
});
