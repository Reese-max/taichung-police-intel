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

test("questions naming a council session search only that session", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 1. 第4屆第7次定期會 keeps only B, in ASCII and Chinese numerals.
    let result = await ask("臺中市議會第4屆第7次定期會問過詐騙嗎？");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    assert.equal(result.session, "4-7-regular");
    assert.equal(result.filters.from, undefined);
    result = await ask("臺中市議會第四屆第七次定期會問過詐騙嗎？");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));

    // 2. 上個會期 resolves to the newest regular session that has 質詢 records.
    result = await ask("臺中市議會上個會期問過詐騙嗎？");
    assert.deepEqual(result.records.map(row => row.id), [1], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("上個會期") && sentence.text.includes("第4屆第8次定期會")),
      JSON.stringify(result.answer.sentences));

    // 3. Catalog-only sessions must not decide the newest session: 第15屆第1次 has no council_qa rows.
    result = await ask("臺北市議會最近一個會期問過詐騙嗎？");
    assert.deepEqual(result.records.map(row => row.id), [4], JSON.stringify(result));

    // 4. A session with no matching records says so and reports the other sessions' count.
    result = await ask("臺中市議會第4屆第3次定期會問過詐騙嗎？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("第4屆第3次定期會") && sentence.text.includes("其他會期另有 3 筆")),
      JSON.stringify(result.answer.sentences));

    // 5. A city without session labels lists records unfiltered and says so.
    result = await ask("桃園市議會上個會期問過詐騙嗎？");
    assert.deepEqual(result.records.map(row => row.id), [7], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("沒有標示會期")),
      JSON.stringify(result.answer.sentences));
    assert.equal(result.session, undefined);
  } finally { console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("a model-parsed question keeps the session and drops invented dates", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺中市議會上個會期問過詐騙嗎？", {
      NATIONAL_ASK_ENABLED: "true",
      AI: { run: async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺中市","from":"2026-01-01","to":"2026-06-30"}' } }] }) },
    });
    assert.deepEqual(result.records.map(row => row.id), [1], JSON.stringify(result));
    assert.equal(result.session, "4-8-regular");
  } finally { console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("later pages keep the session condition", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, env, ask } = await setup();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, '第4屆第8次定期會 業務質詢', '警察局答復詐騙', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let i = 0; i < 22; i++) insert.run(10 + i, String(10 + i), `趙議員問詐騙防治 ${i}`, `2026-08-${String(1 + i).padStart(2, "0")}`, "趙議員");
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺中市議會上個會期問過詐騙嗎？");
    assert.equal(result.session, "4-8-regular");
    assert.equal(result.records.length, 20);
    const data = validateAskResponse(result);
    assert.equal(data.paging.session, "4-8-regular");
    const pageUrl = buildSearchUrl("https://gateway.example", { ...data.filters, ...data.paging }, data.next_cursor);
    const page = await (await worker.fetch(new Request(pageUrl), env)).json();
    assert.ok(page.records.length > 0);
    assert.ok(page.records.every(row => (row.case_number ?? "").replace(/\s/g, "").includes("第4屆第8次定期")),
      JSON.stringify(page.records.map(row => row.case_number)));
  } finally { console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("session argument validation", async () => {
  const { sqlite, env } = await setup();
  try {
    for (const query of ["q=詐騙&session=4-8-regular", "scope=council&session=bogus", "scope=council&session=4-8-regular&session=4-7-regular"]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
      assert.equal(response.status, 400, query);
    }
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", session: "bogus" }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { session: "4-8-regular" }), { code: "INVALID_ARGUMENTS" });

    assert.equal(askedCouncilSession(null), null);
    assert.equal(askedCouncilSession("下個會期可能被問什麼"), null);
    assert.equal(askedCouncilSession("第4屆第8次定期會的議案有哪些"), null);
    assert.equal(askedCouncilSession("第7次和第8次定期會問過什麼"), null);
  } finally { sqlite.close(); }
});
