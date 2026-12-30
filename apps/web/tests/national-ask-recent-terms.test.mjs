import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { relativeTermCount, askedCouncilTerms, pinRelativeTerms } from "../../../workers/query-gateway/src/national-council-terms.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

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

test("relative term counts, ranges and pinning", () => {
  for (const [text, count] of [["近三屆", 3], ["這3屆", 3], ["最近四屆", 4], ["過去兩屆", 2], ["最近 ３ 屆", 3], ["第三屆", null], ["第十三屆", null], ["這一屆", null], ["本屆", null], ["上一屆", null], ["近五屆", null], [null, null]]) assert.equal(relativeTermCount(text), count);
  assert.deepEqual(askedCouncilTerms("這三屆", "臺中市", "2026-12-07"), [
    { term: 2, from: "2014-12-25", to: "2018-12-24" },
    { term: 3, from: "2018-12-25", to: "2022-12-24" },
    { term: 4, from: "2022-12-25", to: "2026-12-07" },
  ]);
  assert.deepEqual(impliedDateRange("最近三屆酒駕", "2026-12-07", "臺中市"), { from: "2014-12-25", to: "2026-12-07" });
  assert.equal(impliedDateRange("近四屆酒駕", "2026-12-07", "桃園市").from, "2014-12-25");
  assert.equal(pinRelativeTerms("近三屆的答復", 5), "第2屆、第3屆、第4屆的答復");
  assert.equal(pinRelativeTerms("這兩屆", 5), "第3屆、第4屆");
  assert.equal(pinRelativeTerms("近四屆", 4), "第1屆、第2屆、第3屆");
});

const rows = [
  { id: 1, title: "王小明議員問警察局：詐騙防制", event_date: "2017-05-10", proposer: "王小明", outcome: "成立打詐專責隊" },
  { id: 2, title: "林小美議員問警察局：詐騙防制", event_date: "2021-05-10", proposer: "林小美", outcome: "加強宣導" },
  { id: 3, title: "陳大同議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "陳大同", outcome: "加強查緝" },
];
const question = "臺中市警察局對詐騙的質詢，最近三屆的答復有什麼變化？";

for (const model of [false, true]) test(`recent three terms, model ${model ? "on" : "off"}`, async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch;
  let modelCalls = 0;
  try {
    const env = model ? { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" } : {};
    if (model) globalThis.fetch = async () => { modelCalls++; return Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市"}' } }] }); };
    const { status, result } = await ask(question, wrapDb(sqlite), env);
    assert.equal(status, 200);
    if (model) assert.ok(modelCalls > 0, "model parser must be called");
    assert.equal(result.filters.from, "2014-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    for (const [term, id] of [[2, 1], [3, 2], [4, 3]]) {
      const sentences = result.answer.sentences.filter(s => s.text?.startsWith(`第${term}屆（`));
      assert.equal(sentences.length, 1, JSON.stringify(result.answer));
      assert.ok(sentences[0].record_ids.includes(id), JSON.stringify(sentences[0]));
    }
    assert.ok(!result.answer.sentences.some(s => s.text?.startsWith("第5屆（")));
    assert.ok(result.answer.sentences.some(s => s.text?.includes("最近三屆") && s.text.includes("第5屆自 2026-12-25 開始")));
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});

test("model dates cannot override the three pinned terms", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch;
  let modelCalls = 0;
  try {
    globalThis.fetch = async () => { modelCalls++; return Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2026-12-25"}' } }] }); };
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const { status, result } = await ask(question, wrapDb(sqlite), env);
    assert.equal(status, 200);
    assert.ok(modelCalls > 0, "model parser must be called");
    assert.equal(result.filters.from, "2014-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    assert.ok(result.answer.sentences.some(s => s.text?.startsWith("第2屆（") && s.record_ids.includes(1)));
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});

test("period-only follow-up keeps the topic", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(rows);
  try {
    const { result } = await ask("那最近三屆呢？", wrapDb(sqlite), {}, [{ question: "臺中市警察局對詐騙的質詢，本屆怎麼答？" }]);
    assert.equal(result.filters.from, "2014-12-25");
    assert.equal(result.filters.q, "詐騙");
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("four terms retain the three-term comparison limit", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(rows);
  try {
    const { result } = await ask("臺中市警察局對詐騙的質詢，最近四屆的答復有什麼變化？", wrapDb(sqlite));
    assert.ok(result.answer.sentences.some(s => s.text?.includes("一次最多比較 3 屆，第1屆請另外查詢。")), JSON.stringify(result.answer));
    for (const term of [2, 3, 4]) assert.ok(result.answer.sentences.some(s => s.text?.startsWith(`第${term}屆（`)), JSON.stringify(result.answer));
  } finally { sqlite.close(); mock.timers.reset(); }
});
