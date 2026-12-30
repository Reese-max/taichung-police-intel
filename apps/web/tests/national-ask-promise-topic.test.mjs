import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { splitCasesByTopic, councilCaseListSentence, dropCaseSentences } from "../../../workers/query-gateway/src/national-council-case-list.js";
import { improvementPledgeLeadSentence } from "../../../workers/query-gateway/src/national-pledge-lead.js";
import { unclearReplyLeadSentence } from "../../../workers/query-gateway/src/national-unclear-reply-lead.js";
import { reaskLeadSentence } from "../../../workers/query-gateway/src/national-reask-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);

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

const question = "臺中市議會質詢監視器時，警察局承諾會後提供哪些資料？";
const rows = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王甲明議員問警察局：監視器增設", proposer: "王甲明", event_date: "2026-03-01", outcome: "會後提供設置清單" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "李乙明議員問警察局：路口壅塞", proposer: "李乙明", event_date: "2026-05-01", outcome: "會後提供疏導計畫。監視器部分已完成。" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "陳丙明議員問警察局：公園安全", proposer: "陳丙明", event_date: "2026-04-01", outcome: "監視器設置點位會後提供議員參考" },
];

async function ask(records) {
  const sqlite = await seededDb(records);
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), { NATIONAL_DB: wrapDb(sqlite), NATIONAL_ASK_ENABLED: "false" });
    return { status: response.status, result: await response.json() };
  } finally { sqlite.close(); }
}

test("topic scope matches the title or the promise sentence", () => {
  const { topics, kept, excluded } = splitCasesByTopic(rows, question);
  assert.deepEqual(topics, ["監視器"]);
  assert.deepEqual(kept.map(row => row.id), [1, 3]);
  assert.deepEqual(excluded.map(row => row.id), [2]);
  const scoped = councilCaseListSentence(rows, question);
  assert.deepEqual(new Set(scoped.record_ids), new Set([1, 3]));
  const all = councilCaseListSentence(rows, "答復中有哪些會後追蹤承諾？");
  assert.deepEqual(new Set(all.record_ids), new Set([1, 2, 3]));
  assert.ok(!all.text.includes("主題可能不同"));
  assert.equal(splitCasesByTopic([{ ...rows[1], title: "路口壅塞" }], question).excluded.length, 0);
  assert.equal(splitCasesByTopic(rows, null).excluded.length, 0);
  assert.equal(splitCasesByTopic([{ ...rows[1], title: "李乙明議員問警察局：違停取締" }], "交通承諾有哪些？").excluded.length, 0);
  assert.equal(splitCasesByTopic([{ ...rows[1], outcome: "監視 系統會 後提供資料" }], question).excluded.length, 0);
});

test("worker removes unrelated promise and preserves citations", async () => {
  const { status, result } = await ask(rows);
  assert.equal(status, 200);
  const lead = result.answer.sentences.find(sentence => sentence.text.includes("含會後追蹤承諾的答復有 1 筆"));
  assert.ok(lead);
  assert.ok(result.answer.sentences.some(sentence => sentence.text.startsWith("另有 2 筆紀錄的質詢摘錄沒有提到「監視器」")));
  assert.ok(!lead.text.includes("李乙明"));
  assert.ok(!lead.record_ids.includes(2));
  assert.ok(result.answer.sentences.every(sentence => !sentence.text.startsWith("答復中含會後追蹤承諾")));
  const ids = new Set(result.records.map(row => row.id));
  for (const sentence of result.answer.sentences) for (const id of sentence.record_ids ?? []) assert.ok(ids.has(id));
});

test("worker explains when all matching records are off topic", async () => {
  const { status, result } = await ask([rows[1]]);
  assert.equal(status, 200);
  assert.ok(result.answer.sentences.some(sentence => sentence.text.startsWith("本次查到的 1 筆紀錄，質詢摘錄都沒有提到「監視器」")));
  assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("承諾用語：")));
});

test("other page leads exclude unrelated cases", () => {
  const checks = [
    [improvementPledgeLeadSentence, "臺中市議會監視器有哪些改善承諾？", "會加強巡邏"],
    [unclearReplyLeadSentence, "臺中市議會監視器哪些沒有明確答復？", "將研議辦理"],
    [reaskLeadSentence, "臺中市議會監視器承諾後同一議員有再追問嗎？", "會後提供資料"],
  ];
  for (const [lead, q, outcome] of checks) {
    const result = lead([{ ...rows[0], outcome }, { ...rows[1], outcome }], q);
    assert.ok(result, q);
    assert.ok(result.text.includes("主題可能不同"), result.text);
    assert.ok(!result.record_ids.includes(2), result.text);
  }
});

test("dropCaseSentences preserves identity unless topic filtering applies", () => {
  const sentences = [{ text: "答復中含會後追蹤承諾：舊清單" }, { text: "其他" }];
  const prefix = "答復中含會後追蹤承諾";
  assert.equal(dropCaseSentences(sentences, rows, "答復中有哪些會後追蹤承諾？", prefix), sentences);
  assert.deepEqual(dropCaseSentences(sentences, rows, question, prefix), [sentences[1]]);
});


test("topic matching recognizes improvement and unclear phrases in the same sentence", () => {
  const cases = [
    { ...rows[1], id: 4, outcome: "監視器會加強巡查。" },
    { ...rows[1], id: 5, outcome: "監視器將研議辦理。" },
  ];
  assert.deepEqual(splitCasesByTopic(cases, question).kept.map(row => row.id), [4, 5]);
});
