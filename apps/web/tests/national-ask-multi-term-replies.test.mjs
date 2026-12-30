import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { replyTermSentences } from "../../../workers/query-gateway/src/national-reply-pool-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const QUESTION = "臺南市警察局對詐騙的質詢，第3屆和第4屆分別怎麼答？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺南市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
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

async function askWithParser(question, rows) {
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺南市"}' } }] });
    return await ask(question, wrapDb(sqlite));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
}

function rows(withOldTerm = true) {
  const rows = [];
  if (withOldTerm) {
    rows.push({ id: 1, title: "王小明議員問警察局：詐騙防制", event_date: "2021-06-01", proposer: "王小明", outcome: "已成立打詐專責隊", authority: "警察局", case_number: "臺南市議會議事錄" });
    rows.push({ id: 2, title: "陳大同議員問警察局：詐騙防制", event_date: "2021-09-15", proposer: "陳大同", outcome: "持續加強宣導與查緝", authority: "警察局", case_number: "臺南市議會議事錄" });
  }
  for (let i = 0; i < 30; i++) {
    rows.push({ id: 100 + i, title: "林小美議員問警察局：詐騙防制", event_date: dayAfter("2025-10-01", i), proposer: "林小美", outcome: `第${i + 1}種答復`, authority: "警察局", case_number: "臺南市議會議事錄" });
  }
  return rows;
}

test("a reply question naming two terms lists each term's own replies", async () => {
  const { status, result } = await askWithParser(QUESTION, rows());
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("第3屆（2018-12-25 至 2022-12-24）警察局對「詐騙」的答復查到 2 筆"), first.text);
  assert.ok(first.text.includes("2021-"), first.text);
  const second = result.answer.sentences[1];
  assert.ok(second.text.startsWith("第4屆（2022-12-25 至 2026-12-24）警察局對「詐騙」的答復查到 30 筆"), second.text);
  assert.equal(second.record_ids.length, 3);
  assert.ok(!result.answer.sentences.some(sentence => typeof sentence.text === "string"
    && sentence.text.startsWith("警察局對「詐騙」的答復，本次查詢")));
  const present = new Set(result.records.map(row => row.id));
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
  }
});

test("a term without replies says so and the closing notes only one term answered", async () => {
  const { status, result } = await askWithParser(QUESTION, rows(false));
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("第3屆（2018-12-25 至 2022-12-24）本站查不到警察局對「詐騙」的答復"), first.text);
  assert.deepEqual(first.record_ids, []);
  const second = result.answer.sentences[1];
  assert.ok(second.text.startsWith("第4屆（2022-12-25 至 2026-12-24）"), second.text);
  const closing = result.answer.sentences[2];
  assert.ok(closing.text.includes("只有第4屆查得到答復"), closing.text);
});

test("a named councilor scopes every term so another councilor never fills one", () => {
  const groups = [
    { term: 3, from: "2018-12-25", to: "2022-12-24", more: false, records: [
      { id: 11, kind: "council_qa", proposer: "陳大同", title: "陳大同議員問警察局：詐騙防制", outcome: "陳案的答復", event_date: "2021-05-01", case_number: "臺南市議會議事錄" },
    ] },
    { term: 4, from: "2022-12-25", to: "2026-12-24", more: false, records: [
      { id: 12, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：詐騙防制", outcome: "王案的答復", event_date: "2025-03-01", case_number: "臺南市議會議事錄" },
    ] },
  ];
  const sentences = replyTermSentences(groups, "王小明問詐騙，臺南市警察局第3屆和第4屆分別怎麼答？", "詐騙");
  assert.ok(sentences[0].text.includes("查不到"), sentences[0].text);
  assert.deepEqual(sentences[0].record_ids, []);
  assert.deepEqual(sentences[1].record_ids, [12]);
  assert.ok(!sentences.some(sentence => (sentence.record_ids ?? []).includes(11)));
});

test("a record outside the term range is skipped and more prints 筆以上", () => {
  const groups = [
    { term: 4, from: "2022-12-25", to: "2026-12-24", more: true, records: [
      { id: 21, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：詐騙", outcome: "答復甲", event_date: "2025-01-01", case_number: "臺南市議會議事錄" },
      { id: 22, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：詐騙", outcome: "答復乙", event_date: "2027-01-01", case_number: "臺南市議會議事錄" },
    ] },
  ];
  const sentences = replyTermSentences(groups, QUESTION, "詐騙");
  assert.ok(sentences[0].text.includes("筆以上"), sentences[0].text);
  assert.deepEqual(sentences[0].record_ids, [21]);
  assert.ok(!sentences[0].text.includes("2027-01-01"), sentences[0].text);
});

test("a reply question that also writes the period as dates still lists each term", async () => {
  const { status, result } = await askWithParser(
    "臺南市議會第3屆和第4屆，從2018年12月25日到2026年12月24日，警察局對詐騙的質詢分別怎麼答？請分屆列給我看。",
    rows());
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("第3屆（2018-12-25 至 2022-12-24）警察局對「詐騙」的答復查到 2 筆"), first.text);
  const second = result.answer.sentences[1];
  assert.ok(second.text.startsWith("第4屆（2022-12-25 至 2026-12-24）警察局對「詐騙」的答復查到 30 筆"), second.text);
  assert.equal(second.record_ids.length, 3);
  const present = new Set(result.records.map(row => row.id));
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
  }
});

test("a change-comparison reply question with a stated date range lists each term", async () => {
  const { status, result } = await askWithParser(
    "2018年12月25日至2026年12月24日，臺南市第3屆與第4屆警察局對詐騙的答復有什麼變化？請把兩屆的答復分開列出",
    rows());
  assert.equal(status, 200);
  assert.ok(result.answer.sentences[0].text.startsWith("第3屆（2018-12-25 至 2022-12-24）"), result.answer.sentences[0].text);
  assert.ok(result.answer.sentences[1].text.startsWith("第4屆（2022-12-25 至 2026-12-24）"), result.answer.sentences[1].text);
  assert.ok(result.answer.sentences.some(sentence => typeof sentence.text === "string"
    && sentence.text.includes("請比對各筆官方原文")), JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
});

test("a reply question naming no term keeps the pooled answer", async () => {
  const { status, result } = await askWithParser("臺南市警察局對詐騙的質詢怎麼答？", rows());
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("警察局對「詐騙」的答復，本次查詢找到"), first.text);
});

test("a ranking question naming two terms keeps the per-term ranking", async () => {
  const { status, result } = await askWithParser("臺南市議會第3屆和第4屆，哪些議員最常質詢詐騙？請分屆排名", rows());
  assert.equal(status, 200);
  assert.ok(result.answer.sentences.some(sentence => typeof sentence.text === "string"
    && sentence.text.includes("提問最多的議員")), JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
});
