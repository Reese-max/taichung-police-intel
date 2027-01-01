import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { sessionNeedles } from "../../../workers/query-gateway/src/national-council-session.js";

const NOW = Date.parse("2026-12-30T04:00:00Z");

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TPE-ORAL','p','a','臺北市','r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TPE-QA','p','a','臺北市','r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, ?, ?, '臺北市', ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  // Taipei oral Q&A rows keep the council's zero-padded session spelling (第08次).
  insert.run(1, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-14-8-dept", "王議員在警察局詐騙防治備詢", "2026-08-14", "第14屆第08次定期大會 警政衛生部門質詢", "在警察局詐騙防治答復", "王議員");
  insert.run(2, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-14-8-general", "李議員在警察局詐騙案件備詢", "2026-09-11", "第14屆第08次定期大會 市政總質詢", "在警察局詐騙案件答復", "李議員");
  insert.run(3, "N-COUNCIL-TPE-QA", "council_written_interpellation", "tpe-written-14-8", "林議員在警察局詐騙防制書面質詢", "2026-10-13", "書面質詢 第14屆第8次定期大會", "在警察局詐騙防制答復", "林議員");
  insert.run(4, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-13-8-dept", "陳議員在警察局詐騙宣導備詢", "2022-08-12", "第13屆第08次定期大會 警政衛生部門質詢", "在警察局詐騙宣導答復", "陳議員");
  insert.run(5, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-14-8-extra", "黃議員在警察局詐騙統計備詢", "2026-07-10", "第14屆第08次臨時大會 警政衛生部門質詢", "在警察局詐騙統計答復", "黃議員");
  insert.run(6, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-14-10-dept", "周議員在警察局詐騙防治備詢", "2026-11-20", "第14屆第10次定期大會 警政衛生部門質詢", "在警察局詐騙防治答復", "周議員");
  insert.run(7, "N-COUNCIL-TPE-ORAL", "council_qa", "oral-14-11-dept", "吳議員在警察局詐騙案件備詢", "2026-12-18", "第14屆第11次定期大會 警政衛生部門質詢", "在警察局詐騙案件答復", "吳議員");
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
  const search = async params => {
    const url = new URL("https://gateway.example/national/search");
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return (await worker.fetch(new Request(url), env)).json();
  };
  return { sqlite, env, ask, search };
}

test("session filter matches Taipei oral rows stored with a zero-padded session number", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const { sqlite, ask, search } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 1. session=14-8-regular returns the two 第08次 定期大會 oral rows and the written row.
    let result = await search({ scope: "council", jurisdiction: "臺北市", session: "14-8-regular" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2, 3], JSON.stringify(result));

    // 2. session=14-1-regular must not bleed into 第10次/第11次; session=14-10-regular matches.
    result = await search({ scope: "council", jurisdiction: "臺北市", session: "14-1-regular" });
    assert.deepEqual(result.records.map(row => row.id), [], JSON.stringify(result));
    result = await search({ scope: "council", jurisdiction: "臺北市", session: "14-10-regular" });
    assert.deepEqual(result.records.map(row => row.id), [6], JSON.stringify(result));

    // 3. Asking about the session by name returns both oral rows and resolves to 14-8-regular.
    result = await ask("臺北市議會第14屆第8次定期大會問過詐騙嗎？");
    assert.equal(result.session, "14-8-regular");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2, 3], JSON.stringify(result));

    // 4. 部門質詢 counts as a business meeting, not a general one.
    result = await search({ scope: "council", jurisdiction: "臺北市", meeting: "general" });
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    result = await search({ scope: "council", jurisdiction: "臺北市", meeting: "business" });
    const businessIds = result.records.map(row => row.id);
    assert.ok(businessIds.includes(1) && !businessIds.includes(2), JSON.stringify(result));

    // 5. Labelled 部門質詢 rows are no longer reported as 沒有標示會議種類.
    result = await ask("臺北市議會在業務質詢問過警察局哪些詐騙問題？");
    assert.ok(result.records.length > 0, JSON.stringify(result));
    assert.ok(!result.answer.sentences.some(sentence => sentence.text.includes("沒有標示會議種類")),
      JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); mock.timers.reset(); }
});

test("sessionNeedles adds the zero-padded spelling only for session numbers below 10", () => {
  assert.deepEqual(sessionNeedles({ term: 14, number: 8, type: "regular" }), ["第14屆第8次定期", "第14屆第08次定期"]);
  assert.deepEqual(sessionNeedles({ term: 14, number: 10, type: "regular" }), ["第14屆第10次定期"]);
});
