import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilQaIntentPrefix, IMPROVEMENT_PLEDGE_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";
import { FOLLOWUP_PHRASES } from "../../../workers/query-gateway/src/national-answer.js";
import { classifyCommitment, classifyTracked, pendingReplyMatch } from "../../../workers/query-gateway/src/national-commitment-kind.js";
import { councilCaseListSentence } from "../../../workers/query-gateway/src/national-council-case-list.js";
import { followupCommitmentLeadSentence } from "../../../workers/query-gateway/src/national-followup-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const FOLLOWUP_PREFIX = "答復中含會後追蹤承諾";
const MIXED_QUESTION = "警察局答應會後補資料或限期改善的事項，哪些還查不到結案紀錄？";
const TPE_MIXED_QUESTION = "臺北市警察局在議會答應會後補資料、再研議或限期改善的事項，目前有哪些還查不到結案紀錄？";
const FOLLOWUP_QUESTION = "答復中有哪些會後追蹤承諾？";
const NAMES = ["王甲明", "陳乙明", "林丙明", "張丁明", "黃戊明", "李己明"];
const routineNote = count => `另有 ${count} 筆只是持續加強等一般措施，沒有承諾後續提供或改善事項，未列入。`;

function qa(id, fields = {}) {
  const proposer = fields.proposer ?? NAMES[(id - 1) % NAMES.length];
  return {
    id, kind: "council_qa", title: `${proposer}議員問警察局：補資料研議限期改善結案紀錄`,
    proposer, event_date: "2025-01-01", authority: "警察局", ...fields,
  };
}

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

test("pendingReplyMatch keeps replies still being prepared", () => {
  for (const outcome of [
    "彙辦中，俟彙整後回復",
    "俟會勘完成後再行函復",
    "待資料彙整後提供議員",
    "另案函復",
    "後續再回復",
    "已提供初步資料，其餘俟彙整後回復",
  ]) assert.notEqual(pendingReplyMatch(outcome), null, outcome);
  for (const outcome of [
    "期待未來再提供更好的服務",
    "不待通知即前往說明",
    "俟彙整後已回復",
    "彙辦中案件，已全數回復",
    "持續加強取締",
    "",
    null,
  ]) assert.equal(pendingReplyMatch(outcome), null, String(outcome));
});

test("classifyTracked upgrades pending replies to future and otherwise matches classifyCommitment", () => {
  const tracked = classifyTracked("彙辦中，俟彙整後回復", FOLLOWUP_PHRASES);
  assert.ok(tracked !== null);
  assert.equal(tracked.kind, "future");
  for (const outcome of ["會後提供書面資料", "補充資料今年四月已有送件", "持續加強取締"]) {
    assert.deepEqual(classifyTracked(outcome, FOLLOWUP_PHRASES), classifyCommitment(outcome, FOLLOWUP_PHRASES), outcome);
  }
});

test("mixed 改善 questions take the follow-up intent prefix", () => {
  assert.equal(councilQaIntentPrefix("警察局答應會後補資料或限期改善的事項，哪些還查不到結案紀錄？"), FOLLOWUP_PREFIX);
  assert.equal(councilQaIntentPrefix("需要追蹤改善的事項有哪些？"), FOLLOWUP_PREFIX);
  assert.equal(councilQaIntentPrefix("桃園市警察局長在工作報告中承諾要改善的事項有哪些？"), IMPROVEMENT_PLEDGE_PREFIX);
  assert.equal(councilQaIntentPrefix("答復中有哪些改善承諾？"), IMPROVEMENT_PLEDGE_PREFIX);
  assert.equal(councilQaIntentPrefix("最近一次質詢，警察局答應會後改善哪些？"), IMPROVEMENT_PLEDGE_PREFIX);
});

test("mixed case list counts pending and concrete pledges, routine measures only counted in the note", () => {
  const records = [
    qa(1, { outcome: "彙辦中，俟彙整後回復" }),
    qa(2, { outcome: "會後提供書面資料" }),
    qa(3, { outcome: "將改善路口號誌" }),
    qa(4, { outcome: "持續加強巡邏" }),
    qa(5, { outcome: "已完成改善" }),
  ];
  const lead = councilCaseListSentence(records, MIXED_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("找到 3 筆"), lead.text);
  assert.deepEqual(lead.record_ids, [1, 2, 3]);
  assert.ok(!lead.text.includes("持續加強巡邏"), lead.text);
  assert.ok(lead.text.includes(routineNote(1)), lead.text);

  const routineOnly = councilCaseListSentence([qa(9, { outcome: "持續加強巡邏" })], MIXED_QUESTION);
  assert.ok(routineOnly !== null);
  assert.ok(routineOnly.text.includes("查不到尚待追蹤的承諾"), routineOnly.text);
  assert.ok(routineOnly.text.includes(routineNote(1)), routineOnly.text);
});

test("a named councilor scopes the list and the routine count", () => {
  const scoped = councilCaseListSentence([
    qa(1, { proposer: "王甲明", outcome: "會後提供書面資料" }),
    qa(2, { proposer: "陳乙明", outcome: "持續加強巡邏" }),
    qa(3, { proposer: "陳乙明", outcome: "會後提供書面資料" }),
  ], "王甲明議員質詢警察局答應會後補資料或限期改善的事項，哪些還查不到結案紀錄？");
  assert.ok(scoped !== null);
  assert.ok(scoped.text.includes("找到 1 筆"), scoped.text);
  assert.deepEqual(scoped.record_ids, [1]);
  assert.ok(!scoped.text.includes("陳乙明"), scoped.text);
  assert.ok(!scoped.text.includes(routineNote(1)), scoped.text);
});

test("followup lead names a pending reply; mixed questions share the case list", () => {
  const lead = followupCommitmentLeadSentence([qa(7, { proposer: "王甲明", outcome: "彙辦中，俟彙整後回復" })], FOLLOWUP_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("俟彙整後回復"), lead.text);
  assert.deepEqual(lead.record_ids, [7]);

  const records = [
    qa(1, { outcome: "彙辦中，俟彙整後回復" }),
    qa(2, { outcome: "會後提供書面資料" }),
    qa(3, { outcome: "將改善路口號誌" }),
    qa(4, { outcome: "持續加強巡邏" }),
    qa(5, { outcome: "已完成改善" }),
  ];
  assert.deepEqual(followupCommitmentLeadSentence(records, MIXED_QUESTION), councilCaseListSentence(records, MIXED_QUESTION));
});

test("end to end: the mixed question lists replies still owed on one page and pooled", async () => {
  const outcomes = ["彙辦中，俟彙整後回復", "會後提供書面資料", "將改善路口號誌", "持續加強巡邏", "已完成改善"];
  for (const count of [5, 30]) {
    const rows = [];
    for (let i = 0; i < count; i++) {
      const proposer = NAMES[i % NAMES.length];
      rows.push({
        id: i + 1, jurisdiction: "臺北市",
        title: `${proposer}議員問警察局：補資料研議限期改善結案紀錄`,
        event_date: dayAfter("2025-01-01", i), proposer, outcome: outcomes[i % outcomes.length], authority: "警察局",
      });
    }
    const sqlite = await seededDb(rows);
    try {
      const { status, result } = await ask(TPE_MIXED_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const joined = result.answer.sentences.map(sentence => sentence.text).join("\n");
      assert.ok(joined.includes("俟彙整後回復"), joined);
      for (const sentence of result.answer.sentences) {
        assert.ok(!(sentence.text.includes("承諾") && sentence.text.includes("持續加強巡邏")), sentence.text);
      }
      const present = new Set(result.records.map(record => record.id));
      for (const sentence of result.answer.sentences) {
        for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
      }
    } finally { sqlite.close(); }
  }
});
