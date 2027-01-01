import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { FOLLOWUP_PHRASES } from "../../../workers/query-gateway/src/national-answer.js";
import { classifyTracked, pendingReplyMatch } from "../../../workers/query-gateway/src/national-commitment-kind.js";
import { councilCaseListSentence } from "../../../workers/query-gateway/src/national-council-case-list.js";
import { councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";
import { reaskLeadSentence } from "../../../workers/query-gateway/src/national-reask-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const TRACKING_QUESTION = "警察局答應會後補資料、研議或改善的事項，哪些還查不到結案紀錄？";
const REASK_QUESTION = "承諾後同一議員有沒有再追問？";
const NAMES = ["王甲明", "陳乙明", "林丙明", "張丁明", "黃戊明", "李己明"];

function qa(id, fields = {}) {
  const proposer = fields.proposer ?? NAMES[(id - 1) % NAMES.length];
  return {
    id, kind: "council_qa", title: `${proposer}議員問警察局：補資料研議限期改善結案紀錄`,
    proposer, event_date: "2025-01-01", authority: "警察局", ...fields,
  };
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "新北市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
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

test("pendingReplyMatch counts report-back and study promises", () => {
  for (const outcome of [
    "這個我再了解一下，再跟議員回報。",
    "本案再了解後回報",
    "了解之後再向議員說明",
    "會再向議員回報",
    "派出所的設置我們會再研議",
    "將研議增設派出所",
    "我們會來規劃",
    "已加強巡邏，另將研議增設派出所",
  ]) assert.notEqual(pendingReplyMatch(outcome), null, outcome);
  for (const outcome of [
    "經了解後說明如下",
    "我們有去了解，報告議員，目前正常",
    "已再了解並回報議員",
    "再了解後回報，資料已回報議員",
    "不會再研議",
    "社會研究顯示治安良好",
    "議會研議中的條例",
    "將研究報告送交",
    "研議中",
    "民眾會回報勤務中心",
    "將審慎評估",
    "",
    null,
  ]) assert.equal(pendingReplyMatch(outcome), null, String(outcome));
});

test("classifyTracked marks 再了解後回報 as a future promise", () => {
  const tracked = classifyTracked("這個我再了解一下，再跟議員回報。", FOLLOWUP_PHRASES);
  assert.ok(tracked !== null);
  assert.equal(tracked.kind, "future");
});

test("tracking list names 再了解後回報 and 會再研議, skips 已回報議員", () => {
  const records = [
    qa(1, { outcome: "本案再了解後回報" }),
    qa(2, { outcome: "派出所的設置我們會再研議" }),
    qa(3, { outcome: "資料已回報議員" }),
  ];
  const lead = councilCaseListSentence(records, TRACKING_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("找到 2 筆"), lead.text);
  assert.ok(lead.text.includes("再了解後回報"), lead.text);
  assert.ok(lead.text.includes("會再研議"), lead.text);
  assert.ok(!lead.text.includes("已回報"), lead.text);
  assert.ok(lead.text.includes("不代表尚未辦理"), lead.text);
  assert.deepEqual(lead.record_ids, [1, 2]);
});

test("re-ask pairs a 會再研議 promise with a later same-councilor same-topic question", () => {
  const records = [
    qa(1, { proposer: "王甲明", event_date: "2025-01-01", title: "王甲明議員問警察局：派出所設置", outcome: "派出所的設置我們會再研議" }),
    qa(2, { proposer: "王甲明", event_date: "2025-03-01", title: "王甲明議員問警察局：派出所經費", outcome: "目前正常" }),
    qa(3, { proposer: "陳乙明", event_date: "2025-04-01", title: "陳乙明議員問警察局：派出所位置", outcome: "目前正常" }),
    qa(4, { proposer: "王甲明", event_date: "2025-01-01", title: "王甲明議員問警察局：派出所人力", outcome: "目前正常" }),
    qa(5, { proposer: "王甲明", event_date: "2025-05-01", title: "王甲明議員問警察局：交通違規取締", outcome: "目前正常" }),
  ];
  const list = councilCaseListSentence(records, REASK_QUESTION);
  assert.ok(list !== null);
  assert.ok(list.text.includes("找到 1 組"), list.text);
  assert.deepEqual(list.record_ids, [1, 2]);

  const lead = reaskLeadSentence(records, REASK_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("1 筆含承諾用語"), lead.text);
  assert.deepEqual(lead.record_ids, [1, 2]);
});

test("latest-day follow-up lists a 再了解後回報 reply as a promise", () => {
  const records = [
    qa(1, { outcome: "這個我再了解一下，再跟議員回報。" }),
    qa(2, { outcome: "目前正常" }),
  ];
  const lead = councilQaLatestDayFollowupSentence(records);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("1 筆答復含承諾用語"), lead.text);
  assert.ok(lead.text.includes("回報"), lead.text);
  assert.deepEqual(lead.record_ids, [1]);
});

test("end to end: 新北市 tracking question names the councilor and date of a 再了解後回報 reply", async () => {
  const outcomes = ["目前正常", "已加強巡邏", "已有送件"];
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const proposer = NAMES[i % NAMES.length];
    rows.push({
      id: i + 1, jurisdiction: "新北市",
      title: `${proposer}議員問警察局：補資料研議限期改善結案紀錄`,
      event_date: "2025-01-01", proposer, outcome: outcomes[i % outcomes.length], authority: "警察局",
    });
  }
  rows[6] = {
    id: 7, kind: "council_qa", jurisdiction: "新北市",
    title: "周勝考議員問警察局：派出所設置規劃與改善", proposer: "周勝考",
    event_date: "2025-02-03", outcome: "這個我再了解一下，再跟議員回報。", authority: "警察局",
  };
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask("新北市警察局在議會答應會後補資料、研議或改善的事項，哪些還查不到結案紀錄？", wrapDb(sqlite));
    assert.equal(status, 200);
    const joined = result.answer.sentences.map(sentence => sentence.text).join("\n");
    assert.ok(joined.includes("周勝考"), joined);
    assert.ok(joined.includes("2025-02-03"), joined);
    const present = new Set(result.records.map(record => record.id));
    for (const sentence of result.answer.sentences) {
      for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
    }
  } finally { sqlite.close(); }
});
