import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { relativeTermContext, pinRelativeTerms } from "../../../workers/query-gateway/src/national-council-terms.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const NOW = Date.parse("2026-12-30T04:00:00Z");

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

async function ask(question, db, env = {}, history = []) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }),
  }), { NATIONAL_DB: db, ...env });
  return { status: response.status, result: await response.json() };
}

const TERM3_ROW = { id: 1, title: "王小明議員問警察局：詐騙防制", event_date: "2021-05-10", proposer: "王小明", outcome: "已成立打詐專責隊", authority: "警察局", case_number: "臺中市議會議事錄" };
const TERM4_ROW = { id: 2, title: "林小美議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "林小美", outcome: "持續加強宣導與查緝", authority: "警察局", case_number: "臺中市議會議事錄" };
const TERM5_ROW = { id: 3, title: "陳大同議員問警察局：詐騙防制", event_date: "2026-12-28", proposer: "陳大同", outcome: "持續滾動檢討", authority: "警察局", case_number: "臺中市議會議事錄" };

test("relativeTermContext finds the current term and skips unambiguous or explicit questions", () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  try {
    assert.deepEqual(relativeTermContext("臺中市議會這一屆哪些議員質詢過詐騙？", "臺中市", "2026-12-30"), { current: 5, from: "2026-12-25" });
    assert.deepEqual(relativeTermContext("臺中市警察局對詐騙的質詢，這兩屆的答復有什麼變化？", "臺中市", "2026-12-30"), { current: 5, from: "2026-12-25" });
    assert.equal(relativeTermContext("臺中市議會上一屆哪些議員質詢過詐騙？", "臺中市", "2026-12-30"), null);
    assert.equal(relativeTermContext("臺中市議會第5屆和本屆哪些議員質詢過詐騙？", "臺中市", "2026-12-30"), null);
    assert.equal(relativeTermContext("臺中市議會2025年本屆哪些議員質詢過詐騙？", "臺中市", "2026-12-30"), null);
    assert.equal(relativeTermContext("臺中市議會本屆議案有哪些？", "臺中市", "2026-12-30"), null);
    assert.equal(relativeTermContext("基隆市議會這一屆哪些議員質詢過詐騙？", "基隆市", "2026-12-30"), null);
  } finally { mock.timers.reset(); }
});

test("pinRelativeTerms rewrites relative phrases to explicit term numbers", () => {
  assert.equal(pinRelativeTerms("這一屆和上一屆分別怎麼答", 5), "第4屆和第3屆分別怎麼答");
  assert.equal(pinRelativeTerms("這兩屆的答復有什麼變化", 5), "第3屆、第4屆的答復有什麼變化");
  assert.equal(pinRelativeTerms("本屆以來", 5), "第4屆以來");
});

test("「這兩屆」 with an empty newest term answers terms 3 and 4 and says so", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW]);
  try {
    const { status, result } = await ask("臺中市警察局對詐騙的質詢，這兩屆的答復有什麼變化？", wrapDb(sqlite));
    assert.equal(status, 200);
    const term3 = result.answer.sentences.find(sentence => sentence.text?.startsWith("第3屆（2018-12-25 至 2022-12-24）"));
    assert.ok(term3, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
    assert.ok(term3.record_ids.includes(1), JSON.stringify(term3));
    const term4 = result.answer.sentences.find(sentence => sentence.text?.startsWith("第4屆（2022-12-25 至 2026-12-24）"));
    assert.ok(term4, JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
    assert.ok(term4.record_ids.includes(2), JSON.stringify(term4));
    assert.ok(result.answer.sentences.some(sentence => sentence.text?.includes("第5屆自 2026-12-25 開始")));
    assert.ok(!result.answer.sentences.some(sentence => sentence.text?.startsWith("第5屆（")));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("「這一屆」 pins to the previous term's period when term 5 has no records", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW]);
  try {
    const { result } = await ask("臺中市議會這一屆哪些議員質詢過詐騙？", wrapDb(sqlite));
    assert.equal(result.filters.from, "2022-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    const ids = result.records.map(row => row.id);
    assert.ok(ids.includes(2), JSON.stringify(ids));
    assert.ok(!ids.includes(1), JSON.stringify(ids));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("a model-invented 2026-12-25 start date cannot survive the pin", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW]);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2026-12-25"}' } }] });
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const { result } = await ask("臺中市議會這一屆哪些議員質詢過詐騙？", wrapDb(sqlite), env);
    assert.equal(result.filters.from, "2022-12-25");
    assert.equal(result.filters.to, "2026-12-24");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("「這一屆」 reaches term 5 once it has a stored record", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW, TERM5_ROW]);
  try {
    const { result } = await ask("臺中市議會這一屆哪些議員質詢過詐騙？", wrapDb(sqlite));
    assert.equal(result.filters.from, "2026-12-25");
    assert.ok(!result.answer.sentences.some(sentence => sentence.text?.includes("本站還沒有這一屆的質詢紀錄")));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("an explicitly numbered term is never pinned back", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW]);
  try {
    const { result } = await ask("臺中市議會第5屆哪些議員質詢過詐騙？", wrapDb(sqlite));
    assert.equal(result.filters.from, "2026-12-25");
    assert.ok(!result.records.some(row => row.id === 2));
    assert.ok(!result.answer.sentences.some(sentence => sentence.text?.includes("本站還沒有這一屆的質詢紀錄")));
  } finally { sqlite.close(); mock.timers.reset(); }
});


test("Taipei relative terms compare the two recorded terms with realistic reply data", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const rows = [
    { id: 11, jurisdiction: "臺北市", title: "王小明議員問警察局：加強警政業務", event_date: "2021-05-10", proposer: "王小明", outcome: "加強轄區巡邏，持續追蹤辦理", authority: "臺北市政府警察局", case_number: "書面質詢 第13屆第5次定期大會" },
    { id: 12, jurisdiction: "臺北市", title: "林小美議員問警察局：改善警政業務", event_date: "2025-03-05", proposer: "林小美", outcome: "增加警力並定期檢討執行情形", authority: "臺北市政府警察局", case_number: "書面質詢 第14屆第5次定期大會" },
  ];
  const sqlite = await seededDb(rows);
  sqlite.exec("INSERT INTO police_records(record_id) VALUES (11), (12)");
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"警政業務","jurisdiction":"臺北市","from":"2026-12-25"}' } }] });
    for (const question of [
      "我要整理備詢資料，臺北市議會過去兩屆對警政業務的質詢，警察局分別怎麼回應、提出哪些處理措施？請分屆列出，讓我能對照差別，也能找到原始紀錄。",
    ]) {
      const { result } = await ask(question, wrapDb(sqlite), { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" });
      assert.equal(result.filters.from, "2018-12-25", JSON.stringify(result));
      assert.equal(result.filters.to, "2026-12-24");
      assert.ok(result.answer.sentences.some(s => s.text.startsWith("第13屆（2018-12-25 至 2022-12-24）") && s.record_ids.includes(11)), JSON.stringify(result.answer));
      assert.ok(result.answer.sentences.some(s => s.text.startsWith("第14屆（2022-12-25 至 2026-12-24）") && s.record_ids.includes(12)), JSON.stringify(result.answer));
      assert.ok(result.answer.sentences.some(s => s.text.includes("第15屆自 2026-12-25 開始")));
    }
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});


test("a model standalone rewrite cannot replace pinned terms with current terms", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([TERM3_ROW, TERM4_ROW]);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "詐騙", jurisdiction: "臺中市", from: "2022-12-25", standalone_question: "臺中市警察局第4屆、第5屆對詐騙質詢的答復有什麼變化？" }) } }] });
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const { result } = await ask("臺中市警察局對詐騙的質詢，這兩屆的答復有什麼變化？", wrapDb(sqlite), env, [{ question: "臺中市警察局有哪些質詢？" }]);
    assert.equal(result.filters.from, "2018-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    assert.ok(result.standalone_question.includes("第3屆、第4屆"), result.standalone_question);
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("第3屆（") && s.record_ids.includes(1)), JSON.stringify(result.answer));
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("第4屆（") && s.record_ids.includes(2)), JSON.stringify(result.answer));
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});
