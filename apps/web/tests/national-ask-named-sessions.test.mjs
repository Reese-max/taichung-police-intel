import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { askedCouncilSession } from "../../../workers/query-gateway/src/national-council-session.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

const NOW = Date.parse("2026-12-30T04:00:00Z");

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_qa", "臺中市", "1", "王議員問詐騙防治", "2026-08-31", "第4屆第8次定期會 業務質詢", "警察局答復詐騙", "王議員");
  insert.run(2, "council_qa", "臺中市", "2", "李議員問詐騙案件", "2026-05-21", "第4屆第7次定期會 業務質詢", "警察局答復詐騙", "李議員");
  insert.run(3, "council_qa", "臺中市", "3", "陳議員問詐騙宣導", "2026-06-20", "第4屆第8次臨時會 業務質詢", "警察局答復詐騙", "陳議員");
  insert.run(4, "council_qa", "臺北市", "4", "林議員問詐騙防制", "2026-10-13", "書面質詢 第14屆第6次定期大會", "警察局答復詐騙", "林議員");
  insert.run(5, "council_qa", "臺北市", "5", "黃議員問詐騙統計", "2026-05-01", "書面質詢 第14屆第5次定期大會", "警察局答復詐騙", "黃議員");
  insert.run(6, "council_written_interpellation", "臺北市", "6", "周議員書面質詢詐騙", "2026-12-28", "書面質詢 第15屆第1次定期大會", null, "周議員");
  insert.run(7, "council_qa", "桃園市", "7", "吳議員問詐騙防治", "2026-09-30", "市政總質詢", "警察局答復詐騙", "吳議員");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async (question, overrides = {}) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), { ...env, ...overrides })).json();
  return { sqlite, env, ask };
}


import { namedCouncilSessions, replaceSessionLists } from "../../../workers/query-gateway/src/national-named-sessions.js";

test("named session lists are searched separately", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, ask } = await setup();
  sqlite.prepare("INSERT INTO records (id, source_id, kind, jurisdiction, external_id, title, event_date, case_number, outcome, proposer, official_url, fetched_at, content_sha256, rights_class) VALUES (8, 's', 'council_qa', '臺中市', '8', '議員問詐騙', '2025-10-20', '第4屆第6次定期會 業務質詢', '警察局答覆詐騙', '陳議員', 'https://example.org', 't', 'h', 'METADATA_ONLY')").run();
  const originalError = console.error; console.error = () => {};
  try {
    const check = async (question, ids, overrides = {}) => {
      const result = await ask(question, overrides);
      assert.deepEqual(result.records.map(r => r.id).sort((a, b) => a - b), ids, JSON.stringify(result));
      const present = new Set(result.records.map(r => r.id));
      for (const sentence of result.answer.sentences) for (const id of sentence.record_ids) assert.ok(present.has(id));
      return result;
    };
    const questions = ["臺中市議會第4屆第7次和第8次定期會問過詐騙嗎？", "臺中市議會第四屆第七次與第八次定期會問過詐騙嗎？", "臺中市議會第4屆第7、8次定期會問過詐騙嗎？"];
    for (const question of questions) {
      const result = await check(question, [1, 2]);
      assert.match(result.answer.sentences[0].text, /^以下依會期分開列出/);
      assert.match(result.answer.sentences[0].text, /第4屆第8次定期會 1 筆/);
      assert.match(result.answer.sentences[0].text, /第4屆第7次定期會 1 筆/);
      assert.equal(result.filters.jurisdiction, "臺中市");
    }
    await check("臺中市議會第4屆第6次到第8次定期會問過詐騙嗎？", [1, 2, 8]);
    for (const question of ["臺中市議會最近兩個會期問過詐騙嗎？", "臺中市議會上個會期和這個會期問過詐騙嗎？"]) {
      const result = await check(question, [1, 2]);
      assert.ok(result.answer.sentences.some(s => s.text.includes("第4屆第8次定期會") && s.text.includes("第4屆第7次定期會")));
    }
    let result = await check("臺中市議會第4屆第8次和第3次定期會問過詐騙嗎？", [1]);
    assert.ok(result.answer.sentences.some(s => s.text.startsWith("第4屆第3次定期會：") && s.text.includes("查不到")));
    result = await check("桃園市議會最近兩個會期問過詐騙嗎？", [7]);
    assert.ok(result.answer.sentences.some(s => s.text.includes("沒有標示會期")));
    assert.ok(!result.answer.sentences.some(s => s.text.startsWith("以下依會期分開列出")));
    await check(questions[0], [1, 2], { NATIONAL_ASK_ENABLED: "true", AI: { run: async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2026-01-01","to":"2026-06-30"}' } }] }) } });
  } finally { console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("invalid or ambiguous session lists are ignored", () => {
  for (const question of [null, "第4屆第8次定期會問過什麼", "上個會期問過什麼", "第8次定期會和第23次會議問過什麼", "第7次和第8次定期會的議案有哪些", "下次定期會可能被問什麼", "前兩次定期會問過什麼"]) assert.equal(namedCouncilSessions(question), null, String(question));
  assert.deepEqual(namedCouncilSessions("第４屆第７次臨時會及第８次定期會"), { phrase: "第４屆第７次臨時會及第８次定期會", names: ["第4屆第8次定期會", "第4屆第7次臨時會"] });
  assert.equal(namedCouncilSessions("第4屆第7次臨時會到第8次定期會"), null);
  assert.equal(namedCouncilSessions("第7次和第7次定期會"), null);
  assert.equal(namedCouncilSessions("第7次和第8次定期會，以及另外第10次定期會"), null);
  assert.equal(replaceSessionLists("比較 上個會期 和 這個會期 詐騙差異", "第4屆第8次定期會"), "第4屆第8次定期會詐騙");
});
