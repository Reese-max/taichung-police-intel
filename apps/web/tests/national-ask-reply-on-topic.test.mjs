import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { isReplyOnTopic, replyPoolLeadSentence, replyTermSentences } from "../../../workers/query-gateway/src/national-reply-pool-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const HOW_QUESTION = "臺中市警察局對監視器的質詢怎麼答？";
const FIGURES_QUESTION = "臺中市警察局過去被問到警力不足時，答復提過哪些數字？";
const TERMS_QUESTION = "臺中市警察局對酒駕的質詢，第3屆和第4屆分別怎麼答？";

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
  return { id, kind: "council_qa", title: "王小明議員問警察局：監視器", proposer: "王小明", event_date: "2025-01-01", ...fields };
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

test("isReplyOnTopic checks the title subject against keyword topics", () => {
  assert.equal(isReplyOnTopic({ title: "王甲明議員問警察局：員額何時補足" }, ["警力不足"]), true);
  assert.equal(isReplyOnTopic({ title: "王乙明議員問警察局：酒測勤務" }, ["酒駕取締"]), true);
  assert.equal(isReplyOnTopic({ title: "王丙明議員問警察局：毒駕查緝" }, ["酒駕"]), false);
  assert.equal(isReplyOnTopic({ title: "王丙明議員問警察局：毒駕查緝" }, []), true);
});

test("one on-topic date is enough to keep a newer off-topic reply out", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { title: "王甲明議員問警察局：監視器增設", proposer: "王甲明", event_date: "2025-01-01", outcome: "已設置" }),
    qa(2, { title: "王乙明議員問警察局：交通執法", proposer: "王乙明", event_date: "2025-03-01", outcome: "會檢討監視器數量" }),
  ], HOW_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.deepEqual(lead.record_ids, [1]);
  assert.ok(lead.text.includes("另有 1 筆答復的質詢摘錄沒有提到「監視器」"), lead.text);
});

test("figures mode keeps the on-topic figure over a newer off-topic one", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { title: "王甲明議員問警察局：警力不足", proposer: "王甲明", event_date: "2025-01-01", outcome: "已補實126人" }),
    qa(2, { title: "王乙明議員問警察局：噪音稽查", proposer: "王乙明", event_date: "2025-03-01", outcome: "編列59.1萬元，並視警力調度" }),
  ], FIGURES_QUESTION, "警力");
  assert.ok(lead !== null);
  assert.deepEqual(lead.record_ids, [1]);
  assert.ok(!lead.text.includes("59.1萬"), lead.text);
});

test("figures mode warns when only an off-topic reply has a figure", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { title: "王甲明議員問警察局：警力不足", proposer: "王甲明", event_date: "2025-01-01", outcome: "會持續補實" }),
    qa(2, { title: "王乙明議員問警察局：噪音稽查", proposer: "王乙明", event_date: "2025-03-01", outcome: "編列59.1萬元，並視警力調度" }),
  ], FIGURES_QUESTION, "警力");
  assert.ok(lead !== null);
  assert.ok(lead.text.startsWith("本次查詢查不到質詢摘錄提到「警力」、答復又有數字或時程的紀錄。"), lead.text);
});

test("worker warns instead of presenting a single off-topic reply as the answer", async () => {
  const { status, result } = await askWithParser(HOW_QUESTION, [
    { id: 1, title: "王丙明議員問警察局：交通執法", event_date: "2025-05-01", proposer: "王丙明", outcome: "將持續檢討監視器設置" },
  ]);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("本次查詢查不到質詢摘錄提到「監視器」的警察局答復。"), first.text);
  assert.ok(!result.answer.sentences.some(sentence => typeof sentence.text === "string"
    && sentence.text.includes("最近一次答復在 ")), JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
  const present = new Set(result.records.map(row => row.id));
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
    assert.ok(Object.keys(sentence).every(key => ["text", "source_text", "record_ids"].includes(key)),
      JSON.stringify(Object.keys(sentence)));
  }
});

test("replyTermSentences marks an off-topic term and counts only on-topic ones", () => {
  const groups = [
    { term: 3, from: "2018-12-25", to: "2022-12-24", more: false, records: [
      { id: 31, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：酒駕取締", outcome: "已加強酒測勤務", event_date: "2021-05-01" },
    ] },
    { term: 4, from: "2022-12-25", to: "2026-12-24", more: false, records: [
      { id: 41, kind: "council_qa", proposer: "陳大同", title: "陳大同議員問警察局：毒駕查緝", outcome: "酒駕與毒駕一併查緝", event_date: "2025-03-01" },
    ] },
  ];
  const sentences = replyTermSentences(groups, TERMS_QUESTION, "酒駕");
  assert.ok(sentences[1].text.includes("主題可能不同"), sentences[1].text);
  assert.deepEqual(sentences[1].record_ids, [41]);
  const last = sentences[sentences.length - 1];
  assert.equal(last.text, "只有第3屆查得到質詢摘錄提到「酒駕」的答復，無法比對前後說法。");
  assert.deepEqual(last.record_ids, []);
});

test("every record on-topic keeps the lead free of off-topic notes", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { outcome: "答復甲" }),
    qa(2, { event_date: "2025-03-01", outcome: "答復乙" }),
  ], HOW_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.ok(!lead.text.includes("主題可能不同") && !lead.text.includes("未列入"), lead.text);
});
