import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { usesCouncilPool, applyCouncilPool } from "../../../workers/query-gateway/src/national-council-pool.js";
import { councilCaseListSentence } from "../../../workers/query-gateway/src/national-council-case-list.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const UNCLEAR_QUESTION = "桃園市議員問過監視器的事，有沒有明確答復？";
const REASK_QUESTION = "承諾後同一議員有沒有再追問？";
const PLEDGE_QUESTION = "答復中有哪些改善承諾？";
const FOLLOWUP_QUESTION = "答復中有哪些會後追蹤承諾？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

export async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
  return sqlite;
}

export function wrapDb(sqlite) {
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

function qa(id, fields) {
  return { id, kind: "council_qa", title: "王小明議員問警察局：監視器", proposer: "王小明", event_date: "2025-01-01", ...fields };
}

test("national ask lists no-clear-reply cases found in the pooled records", async () => {
  const rows = [];
  for (let i = 0; i < 25; i++) {
    rows.push({ id: i + 1, jurisdiction: "桃園市", title: "陳一新議員問警察局：監視器增設進度", event_date: dayAfter("2026-05-01", i), proposer: "陳一新", outcome: "已完成增設" });
  }
  const older = [
    { proposer: "王甲明", outcome: "會後提供書面資料" },
    { proposer: "王乙明", outcome: "本案再了解後回復" },
    { proposer: "王丙明", outcome: "現場無法回答" },
    { proposer: "王丁明", outcome: "將研議辦理" },
    { proposer: "王戊明", outcome: "評估後再議" },
    { proposer: "王己明", outcome: "手上沒有資料" },
  ];
  older.forEach((row, i) => rows.push({ id: 26 + i, jurisdiction: "桃園市", title: `${row.proposer}議員問警察局：監視器覆蓋率`, event_date: dayAfter("2025-01-01", i), proposer: row.proposer, outcome: row.outcome }));
  const sqlite = await seededDb(rows);
  try {
    const { status, result } = await ask(UNCLEAR_QUESTION, wrapDb(sqlite));
    assert.equal(status, 200);
    const first = result.answer.sentences[0];
    assert.ok(first.text.startsWith("警察局當場沒有明確答復的質詢，本次查詢找到 6 筆，列出 5 筆"), first.text);
    const names = new Set([...first.text.matchAll(/([一-鿿]{3})議員問「/g)].map(match => match[1]));
    assert.equal(names.size, 5);
    const ids = result.records.map(row => row.id);
    assert.equal(new Set(ids).size, ids.length);
    const present = new Set(ids);
    for (const sentence of result.answer.sentences) {
      for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
    }
  } finally { sqlite.close(); }
});

test("unclear-reply cases: deferred before study-only, figures and 再查獲 excluded", () => {
  const lead = councilCaseListSentence([
    qa(1, { proposer: "王甲明", event_date: "2026-06-01", outcome: "將研議辦理" }),
    qa(2, { proposer: "王乙明", event_date: "2025-01-01", outcome: "會後提供完整資料" }),
    qa(3, { proposer: "王丙明", event_date: "2026-05-01", outcome: "嫌犯再查獲到案" }),
    qa(4, { proposer: "王丁明", event_date: "2026-04-01", outcome: "研議中，預計3個月內完成" }),
  ], UNCLEAR_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("本次查詢找到 2 筆"));
  assert.ok(lead.text.indexOf("王乙明") < lead.text.indexOf("王甲明"), lead.text);
  assert.deepEqual(lead.record_ids, [2, 1]);
});

test("re-ask pairs a promise with a later same-councilor question on a shared topic", () => {
  const pair = councilCaseListSentence([
    qa(1, { title: "王小明議員問警察局：大甲分局巡邏", event_date: "2025-05-01", outcome: "會後提供巡邏表" }),
    qa(2, { title: "王小明議員問警察局：大甲分局監視器", event_date: "2026-04-01", outcome: "評估中" }),
  ], REASK_QUESTION);
  assert.ok(pair !== null);
  assert.ok(pair.text.startsWith("有。警察局承諾後，同一議員又再問同一主題的，本次查詢找到 1 組，列出 1 組"), pair.text);
  assert.deepEqual(pair.record_ids, [1, 2]);

  assert.equal(councilCaseListSentence([
    qa(1, { title: "王小明議員問警察局：大甲分局巡邏", event_date: "2025-05-01", outcome: "會後提供巡邏表" }),
    qa(2, { proposer: "陳大同", title: "陳大同議員問警察局：大甲分局監視器", event_date: "2026-04-01", outcome: "評估中" }),
  ], REASK_QUESTION), null);

  assert.equal(councilCaseListSentence([
    qa(1, { title: "王小明議員問警察局：大甲分局巡邏", event_date: "2025-05-01", outcome: "會後提供巡邏表" }),
    qa(2, { title: "王小明議員問警察局：大甲分局監視器", event_date: "2025-05-01", outcome: "評估中" }),
  ], REASK_QUESTION), null);

  assert.equal(councilCaseListSentence([
    qa(1, { title: "王小明議員問警察局：警察值勤", event_date: "2025-05-01", outcome: "會後提供資料" }),
    qa(2, { title: "王小明議員問警察局：警察值勤", event_date: "2026-04-01", outcome: "評估中" }),
  ], REASK_QUESTION), null);

  const noReply = councilCaseListSentence([
    qa(1, { title: "王小明議員問警察局：大甲分局巡邏", event_date: "2025-05-01", outcome: "會後提供巡邏表" }),
    qa(2, { title: "王小明議員問警察局：大甲分局監視器", event_date: "2026-04-01", outcome: null }),
  ], REASK_QUESTION);
  assert.ok(noReply !== null);
  assert.ok(noReply.text.includes("該次議事錄未見警察局答復"), noReply.text);
});

test("pledge and commitment lists show at most five while counting every case", () => {
  const pledges = [];
  for (let i = 0; i < 7; i++) {
    pledges.push(qa(i + 1, { proposer: `陳${["一", "二", "三", "四", "五", "六", "七"][i]}明`, event_date: dayAfter("2025-01-01", i), outcome: "會加強巡邏" }));
  }
  const pledge = councilCaseListSentence(pledges, PLEDGE_QUESTION);
  assert.ok(pledge !== null);
  assert.ok(pledge.text.startsWith("警察局答復中承諾改善或加強的事項，本次查詢找到 7 筆，列出 5 筆"), pledge.text);
  assert.equal(pledge.record_ids.length, 5);

  const commitments = [];
  for (let i = 0; i < 6; i++) {
    commitments.push(qa(i + 1, { proposer: `林${["一", "二", "三", "四", "五", "六"][i]}明`, event_date: dayAfter("2025-01-01", i), outcome: "會後提供資料" }));
  }
  const followup = councilCaseListSentence(commitments, FOLLOWUP_QUESTION);
  assert.ok(followup !== null);
  assert.ok(followup.text.startsWith("警察局答復中承諾會後提供或後續辦理的事項，本次查詢找到 6 筆，列出 5 筆"), followup.text);

  const named = councilCaseListSentence(commitments, "林三明議員關心的案子，答復中有哪些會後追蹤承諾？");
  assert.ok(named !== null);
  assert.ok(named.text.includes("找到 1 筆"), named.text);
  assert.deepEqual(named.record_ids, [3]);
});

test("a phrase past character 60 stays inside the quote and source_text is bounded", () => {
  const longOutcome = "甲".repeat(70) + "會後提供完整資料。" + "乙".repeat(40);
  const names = ["陳一明", "陳二明", "陳三明", "陳四明", "陳五明"];
  const records = names.map((name, i) => qa(i + 1, { proposer: name, event_date: dayAfter("2025-01-01", i), outcome: longOutcome }));
  const lead = councilCaseListSentence(records, UNCLEAR_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("會後提供"), lead.text);
  assert.ok(typeof lead.source_text === "string");
  assert.ok([...lead.source_text].length <= 1200, [...lead.source_text].length);
});

test("usesCouncilPool accepts the four follow-up intents", () => {
  assert.equal(usesCouncilPool(UNCLEAR_QUESTION), true);
  assert.equal(usesCouncilPool(REASK_QUESTION), true);
  assert.equal(usesCouncilPool(PLEDGE_QUESTION), true);
  assert.equal(usesCouncilPool(FOLLOWUP_QUESTION), true);
  assert.equal(usesCouncilPool("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料？"), false);
});

test("applyCouncilPool returns the sentences and no extras when no case and no lead match", () => {
  const sentences = [{ text: "共找到 2 筆符合條件的紀錄，本頁列出 2 筆。", record_ids: [1, 2] }];
  const pool = [
    qa(1, { proposer: "王甲明", event_date: "2025-01-01", outcome: "已完成增設" }),
    qa(2, { proposer: "王乙明", event_date: "2025-01-02", outcome: "已完成增設" }),
  ];
  const { sentences: next, extras } = applyCouncilPool(sentences, pool, pool, "臺中市議員問過監視器的事，有沒有明確答復？", { more: false });
  assert.equal(next, sentences);
  assert.deepEqual(extras, []);
});
