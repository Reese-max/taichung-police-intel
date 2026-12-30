import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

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

const P = "臺中市議會第4屆哪些議員質詢過詐騙？";
const ROW1 = { id: 1, title: "王小明議員問警察局：詐騙防制", event_date: "2021-05-10", proposer: "王小明", outcome: "已成立打詐專責隊", authority: "警察局", case_number: "臺中市議會議事錄" };
const ROW2 = { id: 2, title: "林小美議員問警察局：詐騙防制", event_date: "2024-04-10", proposer: "林小美", outcome: "持續加強宣導與查緝", authority: "警察局", case_number: "臺中市議會議事錄" };
const ROW3 = { id: 3, title: "陳大同議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "陳大同", outcome: "持續滾動檢討", authority: "警察局", case_number: "臺中市議會議事錄" };

test("standaloneFromHistory keeps the topic and switches the named period", () => {
  assert.equal(standaloneFromHistory("那上一屆呢？", [P]), "第3屆臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那第3屆呢？", [P]), "第3屆臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那第三屆呢？", [P]), "第三屆臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("上一屆警察局怎麼答？", [P]), "第3屆臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那去年呢？", [P]), "去年臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那2024年到2025年呢？", [P]), "2024年到2025年臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那2025年1月1日至2025年6月30日呢？", [P]), "2025年1月1日至2025年6月30日臺中市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那臺北市去年呢？", [P]), "去年臺北市議會哪些議員質詢過詐騙？");
  assert.equal(standaloneFromHistory("那今年呢？", ["臺中市議會2024年1月1日至2024年12月31日有哪些詐騙質詢？"]), "今年臺中市議會有哪些詐騙質詢？");
});

test("a follow-up with its own topic still wins", () => {
  const resolved = standaloneFromHistory("那第3屆的交通質詢呢？", [P]);
  assert.ok(resolved.includes("交通"), resolved);
  assert.ok(resolved.includes("第3屆"), resolved);
  assert.ok(!resolved.includes("詐騙"), resolved);
});

test("「那上一屆呢？」 resolves to the previous named term's records", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    const { status, result } = await ask("那上一屆呢？", wrapDb(sqlite), {}, [{ question: P }]);
    assert.equal(status, 200);
    assert.equal(result.filters.from, "2018-12-25", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2022-12-24", JSON.stringify(result.filters));
    assert.equal(result.scope, "council");
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("「那2024年到2025年呢？」 keeps the topic and queries the year span", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    const { result } = await ask("那2024年到2025年呢？", wrapDb(sqlite), {}, [{ question: P }]);
    assert.equal(result.filters.from, "2024-01-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2025-12-31", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("「那去年呢？」 queries last year instead of the whole term", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    const { result } = await ask("那去年呢？", wrapDb(sqlite), {}, [{ question: P }]);
    assert.equal(result.filters.from, "2025-01-01", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2025-12-31", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id), [3]);
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("「上一屆警察局怎麼答？」 resolves the relative term once", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  try {
    const { result } = await ask("上一屆警察局怎麼答？", wrapDb(sqlite), {}, [{ question: P }]);
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(!result.standalone_question.includes("上一屆"), result.standalone_question);
    assert.ok(!result.answer.sentences.some(sentence => sentence.text?.startsWith("第4屆（")), JSON.stringify(result.answer.sentences.map(sentence => sentence.text)));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("model dates cannot override the term a follow-up named", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([ROW1, ROW2, ROW3]);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({
      q: "詐騙", jurisdiction: "臺中市", from: "2022-12-25", to: "2026-12-24",
      standalone_question: "臺中市議會哪些議員質詢過詐騙？" }) } }] });
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const { result } = await ask("那上一屆呢？", wrapDb(sqlite), env, [{ question: P }]);
    assert.equal(result.filters.from, "2018-12-25", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2022-12-24", JSON.stringify(result.filters));
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});
