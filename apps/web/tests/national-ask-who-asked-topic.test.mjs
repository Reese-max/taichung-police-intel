import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { askedTopicSplit } from "../../../workers/query-gateway/src/national-asked-topic.js";
import { councilTermSentences } from "../../../workers/query-gateway/src/national-council-terms.js";
import { applyCouncilorRankLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const QUESTION = "臺中市議會哪些議員質詢過酒駕？";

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

const qa = (id, proposer, title, event_date = "2025-01-01") => ({
  id, kind: "council_qa", proposer, title: `${proposer}議員問警察局：${title}`, event_date,
  outcome: "酒駕與毒駕一併查緝",
});

test("split uses the question excerpt, synonyms and traffic terms", () => {
  const rows = [qa(1, "王甲明", "酒駕取締"), qa(2, "陳丙明", "酒測勤務"), qa(3, "李乙明", "毒駕查緝"),
    { ...qa(4, "李乙明", "毒駕查緝"), title: "毒駕查緝" }, null];
  const split = askedTopicSplit(rows, QUESTION);
  assert.deepEqual(split.topics, ["酒駕"]);
  assert.deepEqual(split.kept, [rows[0], rows[1], rows[3], null]);
  assert.deepEqual(split.excluded, [rows[2]]);
  assert.deepEqual(askedTopicSplit(rows, "哪些議員質詢過警察局？").kept, rows);
  assert.deepEqual(askedTopicSplit([qa(5, "王甲明", "違停檢舉")], "哪些議員質詢過交通？").excluded, []);
  assert.deepEqual(askedTopicSplit(null, QUESTION), { topics: ["酒駕"], kept: [], excluded: [] });
});

test("removes the unfiltered page sentence even when excluded records cannot be ranked", () => {
  const prefix = "依本頁質詢問答，提問議員與質詢日期：";
  const sentences = [{ text: `${prefix}李乙明`, record_ids: [] }, { text: "其他內容", record_ids: [] }];
  const onTopic = qa(1, "王甲明", "酒駕取締");
  for (const offTopic of [
    { ...qa(2, "李乙明", "毒駕查緝"), proposer: null },
    { ...qa(2, "李乙明", "毒駕查緝"), id: null },
  ]) {
    const result = applyCouncilorRankLead(sentences, [onTopic, offTopic], QUESTION);
    assert.ok(result[0].text.includes("王甲明"));
    assert.ok(result.every(sentence => !sentence.text.startsWith(prefix)));
    assert.ok(result.some(sentence => sentence.text === "其他內容"));
  }
});

test("worker ranks only councilors whose questions mention the topic", async () => {
  const rows = [qa(1, "王甲明", "酒駕取締"), qa(2, "陳丙明", "酒測勤務"),
    qa(3, "李乙明", "毒駕查緝", "2026-01-01"), qa(4, "李乙明", "毒駕查緝", "2026-01-02")];
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const rank = result.answer.sentences.find(s => s.text.includes("位議員提問"));
    assert.ok(rank?.text.includes("王甲明") && rank.text.includes("陳丙明"), rank?.text);
    assert.ok(!rank.text.includes("李乙明"));
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("另有 2 筆紀錄的質詢摘錄沒有提到「酒駕」")));
    const examples = result.answer.sentences.find(s => s.text.startsWith("這幾位議員最近問的題目"));
    assert.ok(examples && !examples.text.includes("李乙明"));
    assert.ok(result.answer.sentences.every(s => !s.text.startsWith("依本頁質詢問答，提問議員與質詢日期：")));
    const ids = new Set(result.records.map(r => r.id));
    for (const sentence of result.answer.sentences) for (const id of sentence.record_ids ?? []) assert.ok(ids.has(id));
  } finally { sqlite.close(); }
});

test("worker filters pooled records beyond the first page", async () => {
  const rows = Array.from({ length: 25 }, (_, i) => qa(i + 1, "王甲明", "酒駕取締"));
  for (let i = 0; i < 5; i++) rows.push(qa(i + 26, "李乙明", "毒駕查緝", "2026-01-01"));
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const rank = result.answer.sentences.find(s => s.text.includes("位議員提問"));
    assert.ok(rank?.text.includes("本次查詢 25 筆"), rank?.text);
    assert.ok(!rank.text.includes("李乙明"));
  } finally { sqlite.close(); }
});

test("worker does not name councilors when all excerpts are off topic", async () => {
  const sqlite = await seededDb([qa(1, "李乙明", "毒駕查緝"), qa(2, "李乙明", "毒駕查緝")]);
  try {
    const { status, result } = await ask(QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("本次查到的 2 筆紀錄，質詢摘錄都沒有提到「酒駕」")));
    assert.ok(result.answer.sentences.every(s => !s.text.includes("筆數最多的是")));
  } finally { sqlite.close(); }
});

test("term ranking filters each term independently", () => {
  const groups = [
    { term: 3, from: "2018-12-25", to: "2022-12-24", records: [qa(1, "王甲明", "酒駕取締", "2022-01-01")] },
    { term: 4, from: "2022-12-25", to: "2026-12-24", records: [qa(2, "李乙明", "毒駕查緝")] },
  ];
  const sentences = councilTermSentences(groups, QUESTION);
  assert.ok(sentences[0].text.includes("王甲明"));
  assert.ok(sentences[1].text.includes("查不到質詢摘錄提到「酒駕」"));
  assert.deepEqual(sentences[1].record_ids, []);
});
