import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { askedCouncilTerms, olderTerm, pinRelativeTerms } from "../../../workers/query-gateway/src/national-council-terms.js";
import { rewriteOlderRelativeDates } from "../../../workers/query-gateway/src/national-asked-period.js";
import { askedCouncilSession, resolveCouncilSession } from "../../../workers/query-gateway/src/national-council-session.js";

const NOW = Date.parse("2026-12-30T04:00:00Z");

async function setup(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('詐騙')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, '議員質詢詐騙', ?, ?, '警察局防制詐騙', '王小明', 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (const [id, date, label = '議事錄'] of rows) insert.run(id, String(id), date, label);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const ask = async (question, history = [], env = {}) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }),
  }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100", ...env })).json();
  return { sqlite, db, ask, insert };
}

test("older relative years, months, terms, model dates and history", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, ask } = await setup([[1,"2021-05-10"], [2,"2023-05-10"], [3,"2024-05-10"], [4,"2025-03-05"], [5,"2026-10-12"]]);
  const fetch = globalThis.fetch;
  try {
    const termQuestion = "臺中市議會上上屆哪些議員質詢過詐騙？";
    let result = await ask(termQuestion);
    assert.equal(result.filters.from, "2018-12-25");
    assert.equal(result.filters.to, "2022-12-24");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.answer.sentences.some(s => s.text.includes("上上屆") && s.text.includes("第3屆")));
    result = await ask(termQuestion.replace("上上屆", "上一屆"));
    assert.equal(result.filters.from, "2022-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    for (const [period, id] of [["大前年", 2], ["前年", 3], ["上上個月", 5]]) {
      result = await ask(`臺中市議會${period}有哪些詐騙質詢？`);
      assert.deepEqual(result.records.map(row => row.id), [id], JSON.stringify(result));
    }
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2022-12-25","to":"2026-12-24","standalone_question":"臺中市議會上一屆有哪些詐騙質詢？"}' } }] });
    result = await ask(termQuestion, [], { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret" });
    assert.equal(result.filters.from, "2018-12-25");
    assert.equal(result.filters.to, "2022-12-24");
    result = await ask("那上上屆呢？", [{ question: "臺中市議會第4屆哪些議員質詢過詐騙？" }]);
    assert.equal(result.filters.from, "2014-12-25");
    assert.equal(result.filters.to, "2018-12-24");
  } finally { globalThis.fetch = fetch; sqlite.close(); mock.timers.reset(); }
});

test("older relative parser helpers", () => {
  assert.equal(pinRelativeTerms("本屆和上上屆", 5), "第4屆和第2屆");
  assert.deepEqual(askedCouncilTerms("上屆和上上屆怎麼答", "臺中市", "2026-12-30").map(t => t.term), [3, 4]);
  assert.equal(rewriteOlderRelativeDates("上上個月", "2027-01-15"), "2026年11月");
  assert.equal(rewriteOlderRelativeDates(null, "2026-12-30"), null);
  assert.equal(rewriteOlderRelativeDates("大前年度 大前年3月 上上月份 上上月 上上個月份", "2026-12-30"), "2023年度 2023年3月 上上月份 2026年10月 2026年10月");
  assert.equal(olderTerm("前前屆", "臺中市", "2026-12-30").term, 3);
  assert.equal(askedCouncilSession("上上次定期會").older, true);
});

test("older session does not skip a missing session", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, db, ask, insert } = await setup([[1,"2026-10-12","第4屆第8次定期會 業務質詢"], [2,"2026-05-10","第4屆第7次定期會 業務質詢"]]);
  try {
    const question = "臺中市議會上上個會期問過詐騙嗎？";
    let result = await ask(question);
    assert.equal(result.session, "4-7-regular");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(s => s.text.includes("第4屆第7次定期會") && s.text.includes("第4屆第8次定期會")));
    sqlite.exec("DELETE FROM records WHERE id = 2");
    insert.run(3, "3", "2026-03-01", "第4屆第6次定期會 業務質詢");
    result = await ask(question);
    assert.deepEqual(result.records, []);
    assert.ok(result.answer.sentences.some(s => s.text.includes("查不到") && s.text.includes("第4屆第7次定期會")));
    sqlite.exec("DELETE FROM records");
    insert.run(4, "4", "2026-10-12", "第5屆第1次定期會 業務質詢");
    insert.run(5, "5", "2025-10-12", "第4屆第8次定期會 業務質詢");
    const resolved = await resolveCouncilSession(db, { asked: askedCouncilSession("上上個會期"), city: "臺中市", day: "2026-12-30" });
    assert.equal(resolved.session.number, 8);
    assert.equal(resolved.session.term, 4);
  } finally { sqlite.close(); mock.timers.reset(); }
});
