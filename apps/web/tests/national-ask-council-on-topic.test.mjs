import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { onTopicRecords } from "../../../workers/query-gateway/src/national-topic-scope.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const WHO_ASKED = "臺中市議會哪些議員質詢過監視器？";
const PROMISE = "臺中市警察局對監視器的質詢，承諾過哪些會後提供的資料？";
const TERMS = "臺中市議會第3屆和第4屆，哪些議員最常質詢監視器？";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
  return sqlite;
}

function wrapDb(sqlite) {
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}

async function ask(question, db) {
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

function qa(id, fields) {
  return { id, kind: "council_qa", title: "陳丙明議員問警察局：路口交通壅塞", proposer: "陳丙明", event_date: "2026-01-01", outcome: "將調閱監視器了解車流", ...fields };
}

async function askWithParser(question, rows) {
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"臺中市"}' } }] });
    return await ask(question, wrapDb(sqlite));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
}

function onTopic(id, name, title, event_date, outcome) {
  return { id, kind: "council_qa", title: `${name}議員問警察局：${title}`, proposer: name, event_date, outcome };
}

test("who-asked ranks only councilors whose questions mention the topic", async () => {
  const rows = [
    onTopic(1, "王甲明", "監視器增設", "2025-01-01", "已設置"),
    onTopic(2, "王甲明", "路口監視器維修", "2025-02-01", "已修復"),
    onTopic(3, "王乙明", "監視器汰換", "2025-03-01", "編列預算"),
    qa(4, { event_date: "2026-01-01" }),
    qa(5, { event_date: "2026-02-01" }),
    qa(6, { event_date: "2026-03-01" }),
    qa(7, { event_date: "2026-04-01" }),
    qa(8, { event_date: "2026-05-01" }),
  ];
  const { status, result } = await askWithParser(WHO_ASKED, rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("依本頁 3 筆質詢紀錄"), first.text);
  assert.ok(result.answer.sentences.every(sentence => !/陳丙明（\d+ 筆/.test(sentence.text)),
    JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
  assert.ok(result.answer.sentences.some(sentence =>
    sentence.text.startsWith("另有 5 筆紀錄的質詢摘錄沒有提到「監視器」")));
  assert.equal(result.records.length, 8);
});

test("who-asked pools beyond the first page and reports pooled exclusions", async () => {
  const rows = [
    ...Array.from({ length: 30 }, (_, i) => qa(100 + i, { event_date: `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}` })),
    onTopic(1, "王甲明", "監視器增設", "2025-01-01", "已設置"),
    onTopic(2, "王甲明", "監視器增設", "2025-02-01", "已設置"),
    onTopic(3, "王甲明", "路口監視器維修", "2025-03-01", "已修復"),
    onTopic(4, "王乙明", "監視器汰換", "2025-04-01", "編列預算"),
    onTopic(5, "王乙明", "監視器盲區", "2025-05-01", "會盤點"),
  ];
  const { status, result } = await askWithParser(WHO_ASKED, rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.includes("本次查詢 5 筆"), first.text);
  assert.ok(result.answer.sentences.some(sentence =>
    sentence.text.startsWith("另有 30 筆紀錄的質詢摘錄沒有提到「監視器」"),
    JSON.stringify(result.answer.sentences.map(sentence => sentence.text))));
  const present = new Set(result.records.map(row => row.id));
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
  }
});

test("promise list leaves out rows whose reply only mentions the topic", async () => {
  const rows = [
    onTopic(1, "王甲明", "監視器汰換", "2025-01-01", "會後提供監視器汰換清冊"),
    qa(2, { event_date: "2026-01-01", outcome: "會後提供書面資料，並檢視監視器" }),
  ];
  const { status, result } = await askWithParser(PROMISE, rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.includes("有 1 筆"), first.text);
  assert.ok(!first.text.includes("書面資料"), first.text);
  assert.ok(!first.text.includes("檢視監視器"), first.text);
});

test("all off-topic rows produce the no-statistics note instead of a ranking", async () => {
  const rows = [
    qa(1, { event_date: "2026-01-01" }),
    qa(2, { event_date: "2026-02-01" }),
  ];
  const { status, result } = await askWithParser(WHO_ASKED, rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("本次查到的 2 筆紀錄，質詢摘錄都沒有提到「監視器」"), first.text);
  assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("筆數最多的是")));
});

test("per-term rankings filter each term and merge exclusions into one note", async () => {
  const rows = [
    onTopic(1, "王甲明", "監視器增設", "2021-03-01", "已設置"),
    qa(2, { event_date: "2021-05-01" }),
    qa(3, { event_date: "2021-06-01" }),
    onTopic(4, "王乙明", "監視器汰換", "2025-03-01", "編列預算"),
  ];
  const { status, result } = await askWithParser(TERMS, rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("第3屆（2018-12-25 至 2022-12-24）本站查到 1 筆"), first.text);
  const notes = result.answer.sentences.filter(sentence => sentence.text.includes("另有 2 筆"));
  assert.equal(notes.length, 1, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
});

test("onTopicRecords keeps synonyms and non-council_qa rows, no-ops on unknown keywords", () => {
  const staffing = { id: 1, kind: "council_qa", title: "王甲明議員問警察局：員額何時補足", proposer: "王甲明", event_date: "2025-01-01" };
  const off = { id: 2, kind: "council_qa", title: "王乙明議員問警察局：路口壅塞", proposer: "王乙明", event_date: "2025-02-01" };
  const kept = onTopicRecords([staffing, off], WHO_ASKED, "警力");
  assert.deepEqual(kept.records.map(row => row.id), [1]);
  assert.equal(kept.offTopicCount, 1);
  assert.equal(kept.topic, "警力");
  const written = { id: 3, kind: "council_written_interpellation", title: "路口改善", proposer: "王甲明", event_date: "2025-03-01" };
  const scoped = onTopicRecords([staffing, written], WHO_ASKED, "監視器");
  assert.ok(scoped.records.includes(written));
  assert.equal(scoped.records.includes(staffing), false);
  for (const keyword of ["冷氣", "警察局", 42]) {
    const rows = [staffing, off];
    const same = onTopicRecords(rows, WHO_ASKED, keyword);
    assert.equal(same.records, rows, String(keyword));
    assert.equal(same.offTopicCount, 0);
  }
});
