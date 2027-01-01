import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { usesCaseListPool } from "../../../workers/query-gateway/src/national-council-pool.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const REASK_QUESTION = "臺中市警察局承諾後，同一議員有沒有再追問？";
const FOLLOWUP_QUESTION = "臺中市議會答復中有哪些會後追蹤承諾？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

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
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

// Filler council_qa rows for 臺中市: 陳志強 asking about 監視器, dates from 2024-01-01 on
// (several rows may share a day).
function fillerRows(count, startId = 1) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    rows.push({
      id: startId + i,
      title: "陳志強議員問警察局：監視器增設進度",
      event_date: dayAfter("2024-01-01", Math.floor(i / 3)),
      proposer: "陳志強",
      outcome: "已完成增設",
    });
  }
  return rows;
}

function wangRows(startId) {
  return [
    { id: startId, title: "王小明議員問警察局：大甲分局重建進度", event_date: "2023-03-01", proposer: "王小明", outcome: "會後提供重建時程資料" },
    { id: startId + 1, title: "王小明議員問警察局：大甲分局重建何時動工", event_date: "2023-11-01", proposer: "王小明", outcome: "目前辦理設計中" },
  ];
}

// Live council_qa rows carry long titles and reply excerpts (~1 KB each), so a
// 250-record pool page exceeds the public response byte budget. Regression for
// the case where the internal page failed that budget and the pool stayed 20.
const FILLER_TEXT = "議員追問警察局辦理進度與具體期程，".repeat(16);
function fatRows(rows) {
  return rows.map(row => ({ ...row, title: row.title + FILLER_TEXT, outcome: (row.outcome ?? "") + FILLER_TEXT }));
}

function assertCitations(result) {
  const ids = result.records.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length, "result.records has duplicate ids");
  const present = new Set(ids);
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
  }
}

test("old promise and later re-ask are found beyond the first page", async () => {
  const rows = [...fillerRows(600), ...wangRows(601)];
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(REASK_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const sentence = result.answer.sentences.find(item => item.text.startsWith("有。警察局承諾後，同一議員又再問同一主題的"));
    assert.ok(sentence, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(sentence.text.includes("王小明"), sentence.text);
    assert.ok(sentence.text.includes("2023-03-01"), sentence.text);
    assert.ok(sentence.text.includes("2023-11-01"), sentence.text);
    const ids = new Set(result.records.map(row => row.id));
    assert.ok(ids.has(601) && ids.has(602));
    const scope = result.answer.sentences.find(item => item.text.startsWith("以上統計本次查詢"));
    assert.ok(scope, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(scope.text.startsWith("以上統計本次查詢 602 筆紀錄"), scope.text);
    assert.ok(!scope.text.includes("更早的紀錄未計入"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("pool pages larger than the public byte budget still apply", async () => {
  const rows = [...fatRows(fillerRows(400)), ...wangRows(401)];
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(REASK_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const sentence = result.answer.sentences.find(item => item.text.startsWith("有。警察局承諾後，同一議員又再問同一主題的"));
    assert.ok(sentence, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(sentence.text.includes("王小明"), sentence.text);
    const scope = result.answer.sentences.find(item => item.text.startsWith("以上統計本次查詢"));
    assert.ok(scope, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(scope.text.startsWith("以上統計本次查詢 402 筆紀錄"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("old 會後追蹤 commitment is found beyond the first page", async () => {
  const rows = [...fillerRows(600), ...wangRows(601)];
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(FOLLOWUP_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const sentence = result.answer.sentences.find(item => item.text.startsWith("警察局答復中承諾會後提供或後續辦理的事項"));
    assert.ok(sentence, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(sentence.text.includes("王小明"), sentence.text);
    assert.ok(sentence.text.includes("2023-03-01"), sentence.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("the pool stops at 1,020 records and reports older records unread", async () => {
  const rows = [...fillerRows(1100), { id: 1101, title: "陳志強議員問警察局：監視器增設進度", event_date: dayAfter("2024-01-01", 400), proposer: "陳志強", outcome: "會後提供書面資料" }];
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(FOLLOWUP_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const scope = result.answer.sentences.find(item => item.text.startsWith("以上統計本次查詢"));
    assert.ok(scope, JSON.stringify(result.answer.sentences.map(item => item.text)));
    assert.ok(scope.text.startsWith("以上統計本次查詢 1020 筆紀錄"), scope.text);
    assert.ok(scope.text.includes("更早的紀錄未計入"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("public search stays capped at 50 records", async () => {
  const sqlite = await seededDb(fillerRows(300));
  try {
    const env = { NATIONAL_DB: wrapDb(sqlite) };
    for (const extra of ["", "&maxLimit=250"]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?jurisdiction=${encodeURIComponent("臺中市")}&limit=250${extra}`), env);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.records.length, 50);
      assert.ok(body.next_cursor !== null);
    }
  } finally { sqlite.close(); }
});

test("usesCaseListPool accepts the four follow-up intents only", () => {
  assert.equal(usesCaseListPool(REASK_QUESTION), true);
  assert.equal(usesCaseListPool(FOLLOWUP_QUESTION), true);
  assert.equal(usesCaseListPool("臺中市議員問過監視器的事，有沒有明確答復？"), true);
  assert.equal(usesCaseListPool("答復中有哪些改善承諾？"), true);
  assert.equal(usesCaseListPool("臺中市議會哪些議員最常質詢詐騙？"), false);
  assert.equal(usesCaseListPool("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料？"), false);
  assert.equal(usesCaseListPool(null), false);
});
