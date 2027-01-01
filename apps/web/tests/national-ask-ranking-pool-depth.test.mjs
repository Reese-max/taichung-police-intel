import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const RANK_QUESTION = "臺中市議會哪些議員最常質詢詐騙？";
const FORECAST_QUESTION = "臺中市議會下個會期最可能被追問的警政議題是什麼？";
const HISTORY_QUESTION = "臺中市議會王小明議員問過警察局哪些事？";
const REPLY_QUESTION = "臺中市警察局對監視器的質詢，過去怎麼答？前後說法一致嗎？";
const GROWTH_QUESTION = "臺中市議會2023年和2024年質詢次數增加最多的警政議題是什麼？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('詐騙'),('酒駕'),('監視器')");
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

async function askWithParser(question, rows) {
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"臺中市"}' } }] });
    const env = { NATIONAL_DB: wrapDb(sqlite), NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), env);
    return { status: response.status, result: await response.json() };
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
}

// Live council_qa rows carry long titles and reply excerpts (~1 KB each), so a
// 250-record pool page exceeds the public response byte budget. The internal
// page fetch must not apply that budget or the pool stays at the first 20.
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

// 300 older 陳志強 rows and 100 newer 林小美 rows, all about 詐騙車手: the
// first page holds only the newest 20, so the older 300 only count via the pool.
function rankingRows() {
  const rows = [];
  for (let i = 0; i < 300; i++) {
    rows.push({ id: i + 1, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2023-01-01", Math.floor(i / 3)), proposer: "陳志強" });
  }
  for (let i = 0; i < 100; i++) {
    rows.push({ id: 301 + i, title: "林小美議員問警察局：詐騙車手", event_date: dayAfter("2024-01-01", Math.floor(i / 3)), proposer: "林小美" });
  }
  return rows;
}

test("councilor ranking counts all 400 stored records, not the newest 20", async () => {
  const sqlite = await seededDb(rankingRows());
  try {
    const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.includes("陳志強（300 筆"), first.text);
    assert.ok(first.text.indexOf("陳志強（300 筆") < first.text.indexOf("林小美（100 筆"), first.text);
    const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上統計本次查詢 400 筆紀錄"));
    assert.ok(scope !== undefined, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
    assert.ok(!scope.text.includes("更早的紀錄未計入"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("topic forecast counts all 400 stored records, not the newest 20", async () => {
  const rows = [];
  for (let i = 0; i < 300; i++) {
    rows.push({ id: i + 1, title: "陳志強議員問警察局：酒駕取締", event_date: dayAfter("2023-01-01", Math.floor(i / 3)), proposer: "陳志強" });
  }
  for (let i = 0; i < 100; i++) {
    rows.push({ id: 301 + i, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2024-01-01", Math.floor(i / 3)), proposer: "陳志強" });
  }
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(FORECAST_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.includes("酒駕"), first.text);
    const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上統計本次查詢 400 筆紀錄"));
    assert.ok(scope !== undefined, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
    assert.ok(!scope.text.includes("更早的紀錄未計入"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("councilor history counts all 400 stored records", async () => {
  const rows = [];
  for (let i = 0; i < 400; i++) {
    rows.push({ id: i + 1, title: "王小明議員問警察局：酒駕取締", event_date: dayAfter("2023-01-01", i), proposer: "王小明" });
  }
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(HISTORY_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.includes("有 400 筆質詢紀錄"), first.text);
    assert.ok(first.text.includes("2023-01-01"), first.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("reply timeline pools 400 stored records and cites the oldest", async () => {
  const names = ["王甲明", "王乙明", "王丙明", "王丁明", "王戊明"];
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const name = names[i % names.length];
    rows.push({ id: i + 1, title: `${name}議員問警察局：監視器增設`, event_date: dayAfter("2023-01-01", i), proposer: name, outcome: `第${i + 1}種答復` });
  }
  const { status, result } = await askWithParser(REPLY_QUESTION, rows);
  assert.equal(status, 200);
  const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上依本次查詢 400 筆紀錄整理"));
  assert.ok(scope !== undefined, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
  const cited = new Set(result.answer.sentences.flatMap(sentence => sentence.record_ids ?? []));
  assert.ok(cited.has(1), "oldest record is cited");
  assertCitations(result);
});

test("topic growth compares two fully-read 300-record windows", async () => {
  const rows = [];
  let id = 0;
  for (let i = 0; i < 200; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：酒駕取締", event_date: dayAfter("2023-01-05", Math.floor(i / 3)), proposer: "陳志強" });
  for (let i = 0; i < 100; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2023-06-01", Math.floor(i / 3)), proposer: "陳志強" });
  for (let i = 0; i < 100; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：酒駕取締", event_date: dayAfter("2024-01-05", Math.floor(i / 3)), proposer: "陳志強" });
  for (let i = 0; i < 200; i++) rows.push({ id: ++id, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2024-06-01", Math.floor(i / 3)), proposer: "陳志強" });
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(GROWTH_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.includes("「詐騙」（100→200 筆）"), first.text);
    assert.ok(!result.answer.sentences.some(sentence => sentence.text.includes("無法可靠比較")));
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("ranking still pools 400 records when titles and outcomes are long", async () => {
  const sqlite = await seededDb(fatRows(rankingRows()));
  try {
    const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.includes("陳志強（300 筆"), first.text);
    assert.ok(first.text.indexOf("陳志強（300 筆") < first.text.indexOf("林小美（100 筆"), first.text);
    const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上統計本次查詢 400 筆紀錄"));
    assert.ok(scope !== undefined, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
    assert.ok(!scope.text.includes("更早的紀錄未計入"), scope.text);
    assertCitations(result);
  } finally { sqlite.close(); }
});

test("public search stays capped at 50 records", async () => {
  const sqlite = await seededDb(rankingRows().slice(0, 300));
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
