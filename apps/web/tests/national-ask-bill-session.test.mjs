import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { billSessionRequest, billSessionSentences } from "../../../workers/query-gateway/src/national-bill-session.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const POLICE = "警消環衛委員會-警察";
const LATEST_QUESTION = "臺中市議會最近一個會期決議研究辦理的警政議案有哪些？";
const REVIEWED_QUESTION = "臺中市議會這個會期審查了哪些警察局議案？結果如何？";
const SESSION7_QUESTION = "臺中市議會第4屆第7次定期會的警察局議案審查結果？";
const MISSING_QUESTION = "臺中市議會第3屆第1次定期會的警察局議案審查結果？";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TXG','p','臺中市議會','臺中市','r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,committee,outcome) VALUES (?,?,?,?,?,?,?,?,'https://example.org','t','h','METADATA_ONLY',?,?,?)");
  for (const row of rows) {
    insert.run(row.id, row.source_id ?? "N-COUNCIL-TXG", row.kind ?? "bill", row.jurisdiction ?? "臺中市",
      `e${row.id}`, row.title, row.case_number ?? null, row.event_date ?? null, row.proposer ?? null,
      row.committee ?? null, row.outcome === undefined ? null : row.outcome);
  }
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

function failBillsDb(sqlite) {
  return { prepare(sql) {
    const bills = sql.includes("%-警察");
    const statement = bills ? null : sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => {
        if (bills) throw new Error("store down");
        return { success: true, results: statement.all(...values) };
      } });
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

const PASSED = "照案通過；照審查意見通過。";
function billRows({ researchOutcome = "審查通過；送市府研究辦理。" } = {}) {
  const rows = [
    { id: 1, title: "建議市府加強校園周邊巡邏", case_number: "第4屆 第8次 定期會 議警字第020號", proposer: "王小明", committee: POLICE, outcome: researchOutcome },
    { id: 2, title: "建請提升路口監視器妥善率", case_number: "第4屆 第8次 定期會 議警字第021號", proposer: "陳美麗", committee: POLICE, outcome: PASSED },
    { id: 3, title: "要求警察局改善夜間勤務配置", case_number: "第4屆 第8次 定期會 議警字第022號", proposer: "陳美麗", committee: POLICE, outcome: PASSED },
    { id: 4, title: "建議改善老人交通安全宣導", case_number: "第4屆 第8次 定期會 議警字第023號", proposer: "李建國", committee: POLICE, outcome: PASSED },
    { id: 5, title: "建請增設社區照明設備", case_number: "第4屆 第8次 定期會 議警字第024號", proposer: "李建國", committee: POLICE, outcome: PASSED },
    { id: 6, title: "警察局應檢討交通尖峰疏導", case_number: "第4屆 第8次 定期會 議警字第025號", proposer: "周文雄", committee: POLICE, outcome: PASSED },
    { id: 7, title: "建議擴大反詐騙宣導", case_number: "第4屆 第8次 定期會 議警字第026號", proposer: "周文雄", committee: POLICE, outcome: PASSED },
    { id: 8, title: "建請強化校園安全維護", case_number: "第4屆 第8次 定期會 議警字第027號", proposer: "吳雅婷", committee: POLICE, outcome: null },
    { id: 9, title: "要求警察局檢討破案率", case_number: "第4屆 第7次 定期會 議警字第010號", proposer: "王小明", committee: POLICE, outcome: "修正通過；送市府研究辦理。" },
    { id: 10, title: "建議更新警用裝備", case_number: "第4屆 第7次 定期會 議警字第011號", proposer: "陳美麗", committee: POLICE, outcome: "照案通過；送請市府研究辦理。" },
    { id: 11, title: "警察局報告臨時提案", case_number: "第4屆 第12次 臨時會 議警字第030號", proposer: "王小明", committee: POLICE, outcome: PASSED },
    { id: 12, title: "建議改善市區交通號誌", case_number: "第4屆 第8次 定期會 交字第005號", proposer: "林志明", committee: "交通", outcome: PASSED },
  ];
  for (let i = 0; i < 25; i++) {
    rows.push({ id: 100 + i, kind: "council_qa", title: `林大同議員問警察局：警政議題第${i + 1}題`,
      case_number: "第4屆 第8次 定期會 市政總質詢", event_date: `2026-0${(i % 9) + 1}-15`, proposer: "林大同" });
  }
  return rows;
}

function citedIds(result) {
  const ids = [];
  for (const sentence of result.answer.sentences) for (const id of sentence.record_ids ?? []) ids.push(id);
  return ids;
}

test("national ask bill session lists the latest session's police bills", async (t) => {
  await t.test("latest session with a resolved outcome lists only matching bills", async () => {
    const sqlite = await seededDb(billRows());
    try {
      const { status, result } = await ask(LATEST_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.includes("第4屆第8次定期會"), first.text);
      assert.ok(first.text.includes("收錄 8 案"), first.text);
      assert.ok(first.text.includes("有 1 案"), first.text);
      assert.ok(first.text.includes("議警字第020號"), first.text);
      assert.ok(first.text.includes("王小明"), first.text);
      assert.deepEqual(first.record_ids, [1]);
      const cited = new Set(citedIds(result));
      assert.ok(!cited.has(9) && !cited.has(10) && !cited.has(11) && !cited.has(12));
    } finally { sqlite.close(); }
  });

  await t.test("without an outcome every bill of the session is listed with the result breakdown", async () => {
    const sqlite = await seededDb(billRows());
    try {
      const { status, result } = await ask(REVIEWED_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const firstTwo = result.answer.sentences.slice(0, 2).flatMap(sentence => sentence.record_ids ?? []);
      assert.deepEqual([...firstTwo].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
      assert.ok(!firstTwo.includes(11) && !firstTwo.includes(12));
      const breakdown = result.answer.sentences.find(sentence => sentence.text.startsWith("這 8 案的審議結果："));
      assert.ok(breakdown !== undefined);
      assert.ok(breakdown.text.includes("照案通過 6 案"), breakdown.text);
      assert.ok(breakdown.text.includes("尚無審議結果 1 案"), breakdown.text);
    } finally { sqlite.close(); }
  });

  await t.test("a latest-session question does not fall back to an older session", async () => {
    const sqlite = await seededDb(billRows({ researchOutcome: PASSED }));
    try {
      const { status, result } = await ask(LATEST_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.includes("第4屆第8次定期會"), first.text);
      assert.ok(first.text.includes("沒有決議「研究辦理」的議案"), first.text);
      const cited = new Set(citedIds(result));
      assert.ok(!cited.has(9) && !cited.has(10));
    } finally { sqlite.close(); }
  });

  await t.test("a named session lists its bills and a missing session says so", async () => {
    const sqlite = await seededDb(billRows());
    try {
      const session7 = await ask(SESSION7_QUESTION, wrapDb(sqlite));
      assert.equal(session7.status, 200);
      const first = session7.result.answer.sentences[0];
      assert.ok(first.text.includes("第4屆第7次定期會"), first.text);
      const cited = new Set(first.record_ids);
      assert.ok(cited.has(9) && cited.has(10) && cited.size === 2);
      const missing = await ask(MISSING_QUESTION, wrapDb(sqlite));
      assert.equal(missing.status, 200);
      assert.ok(missing.result.answer.sentences[0].text.includes("本站沒有收錄臺中市議會第3屆第1次定期會的警察類議案"), missing.result.answer.sentences[0].text);
      assert.equal(missing.result.answer.sentences.length, 1);
      assert.equal(missing.result.total, missing.result.records.length);
      assert.equal(missing.result.total_capped, false);
    } finally { sqlite.close(); }
  });

  await t.test("every cited id resolves and record ids are unique", async () => {
    const sqlite = await seededDb(billRows());
    try {
      for (const question of [LATEST_QUESTION, REVIEWED_QUESTION, SESSION7_QUESTION, MISSING_QUESTION]) {
        const { status, result } = await ask(question, wrapDb(sqlite));
        assert.equal(status, 200);
        const ids = result.records.map(row => row.id);
        assert.equal(new Set(ids).size, ids.length);
        const present = new Set(ids);
        for (const sentence of result.answer.sentences) {
          for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
        }
      }
    } finally { sqlite.close(); }
  });

  await t.test("a failed bill query still answers 200 with a non-empty answer", async () => {
    const sqlite = await seededDb(billRows());
    try {
      const { status, result } = await ask(LATEST_QUESTION, failBillsDb(sqlite));
      assert.equal(status, 200);
      assert.ok(Array.isArray(result.answer.sentences) && result.answer.sentences.length > 0);
    } finally { sqlite.close(); }
  });
});

test("billSessionRequest only accepts Taichung bill-session questions", () => {
  const filters = { jurisdiction: "臺中市" };
  assert.equal(billSessionRequest("臺中市議會最近一個會期決議研究辦理的警政議案有哪些？", filters, null)?.outcome, "研究辦理");
  assert.equal(billSessionRequest("臺中市議會這個會期審查了哪些警察局議案？結果如何？", filters, null)?.latest, true);
  assert.deepEqual(billSessionRequest(SESSION7_QUESTION, filters, null)?.session, { term: 4, number: 7, type: "定期會" });
  assert.equal(billSessionRequest("高雄市議會最近一個會期決議研究辦理的警政議案有哪些？", { jurisdiction: "高雄市" }, null), null);
  assert.equal(billSessionRequest("臺中市議會質詢警政議案審查結果？", filters, null), null);
  assert.equal(billSessionRequest("臺中市議會今年警政議案審查結果？", filters, null), null);
  assert.equal(billSessionRequest(42, filters, null), null);
});

test("billSessionSentences returns null when subject terms match no title", async () => {
  const sqlite = await seededDb(billRows());
  try {
    const rows = sqlite.prepare("SELECT * FROM records WHERE kind = 'bill'").all();
    assert.equal(billSessionSentences(rows, { outcome: null, session: null, term: null, latest: false, councilor: null, terms: ["不存在的詞"] }), null);
  } finally { sqlite.close(); }
});
