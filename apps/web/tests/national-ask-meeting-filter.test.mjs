import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilMeeting } from "../../../workers/query-gateway/src/national-council-type.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_qa", "桃園市", "1", "李大華議員問詐騙防治", "2025-11-05", "市政總質詢", "警察局答復詐騙防治作為", "李大華");
  insert.run(2, "council_qa", "桃園市", "2", "陳小美議員問詐騙案件", "2026-09-23", "警察局工作報告及說明", "警察局答復詐騙案件統計", "陳小美");
  insert.run(3, "council_qa", "臺中市", "3", "王大同議員問酒駕執法", "2026-06-01", "第4屆第8次定期會 業務質詢", "警察局答復酒駕執法", "王大同");
  insert.run(4, "bill", "臺中市", "4", "建議加強酒駕稽查", null, "第4屆第8次定期會 各委員會審查議案", null, "林議員");
  insert.run(5, "council_qa", "臺南市", "5", "張有義議員問酒駕案件", "2026-03-01", "臺南市議會議事錄", "警察局答復酒駕案件", "張有義");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  return { sqlite, env, ask };
}

test("questions naming a meeting search only that meeting", async () => {
  const { sqlite, env, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 1. 市政總質詢 keeps only the labelled record.
    let result = await ask("桃園市政府警察局在市政總質詢怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id), [1], JSON.stringify(result));
    assert.equal(result.meeting, "general");
    assert.ok(result.answer.sentences.every(sentence => !sentence.record_ids.includes(2)));

    // 2. 業務質詢 keeps the 工作報告 record (Taoyuan's police department meeting).
    result = await ask("桃園市政府警察局在業務質詢怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    assert.equal(result.meeting, "business");

    // 3. No meeting named: both records, no meeting in the response.
    result = await ask("桃園市政府警察局在議會質詢怎麼答復詐騙問題？");
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2]), JSON.stringify(result));
    assert.equal(result.meeting, undefined);

    // 4. No records of the named meeting: say so and report the other meetings' count.
    result = await ask("臺中市政府警察局在市政總質詢怎麼答復酒駕問題？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("查不到符合條件的「市政總質詢」紀錄") && sentence.text.includes("其他會議另有 1 筆")),
      JSON.stringify(result.answer.sentences));

    // 5. Unlabelled case_number stays but is flagged.
    result = await ask("臺南市政府警察局在市政總質詢怎麼答復酒駕問題？");
    assert.deepEqual(result.records.map(row => row.id), [5], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("臺南市的紀錄沒有標示會議種類")),
      JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); }
});

test("later pages keep the meeting condition", async () => {
  const { sqlite, env, ask } = await setup();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '桃園市', ?, ?, ?, ?, '警察局答復詐騙', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let i = 0; i < 22; i++) insert.run(10 + i, String(10 + i), `周議員問詐騙防治 ${i}`, `2025-${String(1 + (i % 12)).padStart(2, "0")}-15`, "市政總質詢", "周議員");
  for (let i = 0; i < 5; i++) insert.run(40 + i, String(40 + i), `吳議員問詐騙案件 ${i}`, `2026-0${i + 1}-10`, "警察局工作報告及說明", "吳議員");
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("桃園市政府警察局在市政總質詢怎麼答復詐騙問題？");
    assert.equal(result.meeting, "general");
    assert.equal(result.records.length, 20);
    const data = validateAskResponse(result);
    assert.equal(data.paging.meeting, "general");
    const pageUrl = buildSearchUrl("https://gateway.example", { ...data.filters, ...data.paging }, data.next_cursor);
    const page = await (await worker.fetch(new Request(pageUrl), env)).json();
    assert.ok(page.records.length > 0);
    assert.ok(page.records.every(row => row.case_number === "市政總質詢"), JSON.stringify(page.records.map(row => row.case_number)));
  } finally { console.error = originalError; sqlite.close(); }
});

test("meeting argument validation", async () => {
  const { sqlite, env } = await setup();
  try {
    for (const query of ["q=詐騙&meeting=general", "scope=council&meeting=bogus", "scope=council&meeting=general&meeting=business"]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
      assert.equal(response.status, 400, query);
    }
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", meeting: "x" }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", meeting: "" }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { meeting: "general" }), { code: "INVALID_ARGUMENTS" });
    assert.equal(new URL(buildSearchUrl("https://gateway.example", { scope: "council", meeting: "general" })).searchParams.get("meeting"), "general");

    assert.equal(councilMeeting(null), null);
    assert.equal(councilMeeting("市政總質詢和業務質詢各問過什麼？"), null);
    assert.equal(councilMeeting("下次臺中市議會業務質詢，議員可能會問警察局什麼？"), null);
    assert.equal(councilMeeting("市政總質詢的議案有哪些？"), null);
    assert.equal(councilMeeting("桃園市政府警察局在市政總質詢怎麼答復詐騙問題？"), "general");
    assert.equal(councilMeeting("桃園市政府警察局在業務質詢怎麼答復詐騙問題？"), "business");
  } finally { sqlite.close(); }
});
