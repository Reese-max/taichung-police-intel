import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { precinctsFromQuestion } from "../../../workers/query-gateway/src/national-precinct.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕'), ('廳舍')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "王大同議員問警察局：霧峰分局廳舍老舊何時整建", "2026-03-01", "第4屆第8次定期會", "霧峰分局整建已編列規劃經費", "王大同");
  insert.run(2, "臺中市", "2", "陳小美議員問警察局：大甲分局廳舍漏水", "2026-06-01", "第4屆第8次定期會", "大甲分局將修繕", "陳小美");
  insert.run(3, "臺中市", "3", "李大華議員問警察局：廳舍耐震補強", "2026-05-01", "第4屆第8次定期會", "本局逐年辦理", "李大華");
  insert.run(4, "臺北市", "4", "徐立信議員問警察局：夜間噪音取締", "2026-02-01", "第14屆第5次定期會", "萬華警分局已加強巡邏", "徐立信");
  insert.run(5, "臺北市", "5", "徐立信議員問警察局：詐騙宣導", "2026-07-01", "第14屆第5次定期會", "持續宣導", "徐立信");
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

test("questions naming a precinct search only that precinct", async () => {
  const { sqlite, env, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 1. 霧峰分局 keeps only the record naming it.
    let result = await ask("臺中市議員問過霧峰分局哪些廳舍問題？警察局怎麼答復？");
    assert.deepEqual(result.records.map(row => row.id), [1], JSON.stringify(result));
    assert.deepEqual(result.precincts, ["霧峰分局"]);
    assert.equal(result.total, 1);
    assert.equal(result.total_capped, false);
    assert.ok(result.answer.sentences.every(sentence => !sentence.record_ids.includes(2) && !sentence.record_ids.includes(3)));
    assert.ok(!("precinct" in result.filters), JSON.stringify(result.filters));

    // 2. 萬華分局 also matches the 萬華警分局 spelling in the outcome.
    result = await ask("臺北市議會徐立信議員對萬華分局提過什麼質詢？");
    assert.deepEqual(result.records.map(row => row.id), [4], JSON.stringify(result));
    assert.deepEqual(result.precincts, ["萬華分局"]);

    // 3. A keyword the named precinct's records lack is dropped, with a notice.
    result = await ask("臺中市議員問過大甲分局哪些酒駕問題？");
    assert.deepEqual(result.records.map(row => row.id), [2], JSON.stringify(result));
    // 丟關鍵字重試後，total 必須是重試結果的筆數，不能是原查詢的 0。
    assert.equal(result.total, 1);
    assert.equal(result.total_capped, false);
    assert.ok(result.notice.includes("已改列提到該分局的紀錄"), result.notice);

    // 4. A precinct with no records: say so and report the count without it.
    result = await ask("臺中市議員問過清水分局哪些廳舍問題？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.equal(result.total, 0);
    assert.equal(result.total_capped, false);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("查不到提到「清水分局」的紀錄") && sentence.text.includes("不限分局時另有 3 筆")),
      JSON.stringify(result.answer.sentences));

    // 5. A named councilor with no record about the precinct: no one else's records are listed.
    result = await ask("臺北市議會徐立信議員對北投分局提過什麼質詢？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    // 清空他人紀錄時 total 一併歸零，不能留下他人紀錄的筆數。
    assert.equal(result.total, 0);
    assert.equal(result.total_capped, false);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("徐立信議員提到「北投分局」") && sentence.text.includes("不限分局時另有 2 筆")),
      JSON.stringify(result.answer.sentences));

    // 6. No precinct named: all three records, no precincts in the response.
    result = await ask("臺中市議員問過哪些廳舍問題？");
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2, 3]), JSON.stringify(result));
    assert.equal(result.total, 3);
    assert.equal(result.precincts, undefined);
  } finally { console.error = originalError; sqlite.close(); }
});

test("later pages keep the precinct condition", async () => {
  const { sqlite, env, ask } = await setup();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, '警察局答復', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let i = 0; i < 22; i++) insert.run(10 + i, String(10 + i), `周議員問警察局：大甲分局廳舍修繕 ${i}`, `2025-${String(1 + (i % 12)).padStart(2, "0")}-15`, "第4屆第8次定期會", "周議員");
  for (let i = 0; i < 5; i++) insert.run(40 + i, String(40 + i), `吳議員問警察局：霧峰分局廳舍修繕 ${i}`, `2026-0${i + 1}-10`, "第4屆第8次定期會", "吳議員");
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺中市議員問過大甲分局哪些廳舍問題？");
    assert.deepEqual(result.precincts, ["大甲分局"]);
    assert.equal(result.records.length, 20, JSON.stringify(result.records.map(row => row.id)));
    assert.equal(result.total, 23);
    assert.equal(result.total_capped, false);
    const data = validateAskResponse(result);
    assert.deepEqual(data.paging.precincts, ["大甲分局"]);
    const pageUrl = buildSearchUrl("https://gateway.example", { ...data.filters, ...data.paging }, data.next_cursor);
    const page = await (await worker.fetch(new Request(pageUrl), env)).json();
    assert.ok(page.records.length > 0);
    assert.ok(page.records.every(row => `${row.title}${row.outcome ?? ""}`.includes("大甲分局")),
      JSON.stringify(page.records.map(row => row.title)));
  } finally { console.error = originalError; sqlite.close(); }
});

test("precinct argument validation and parsing", async () => {
  const { sqlite, env } = await setup();
  try {
    for (const query of ["q=廳舍&precinct=大甲分局", "scope=council&precinct=火星分局",
      "scope=council&precinct=大甲分局&precinct=清水分局&precinct=霧峰分局&precinct=太平分局"]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
      assert.equal(response.status, 400, query);
    }
    assert.throws(() => buildSearchUrl("https://gateway.example", { precincts: ["大甲分局"] }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", precincts: [] }), { code: "INVALID_ARGUMENTS" });
    assert.equal(new URL(buildSearchUrl("https://gateway.example", { scope: "council", precincts: ["大甲分局", "清水分局"] })).searchParams.getAll("precinct").join(","), "大甲分局,清水分局");

    assert.deepEqual(precinctsFromQuestion("中正一分局"), ["中正第一分局"]);
    assert.deepEqual(precinctsFromQuestion("第1分局"), ["第一分局"]);
    assert.deepEqual(precinctsFromQuestion("大甲分局和清水分局"), ["大甲分局", "清水分局"]);
    assert.deepEqual(precinctsFromQuestion("大甲警分局"), ["大甲分局"]);
    assert.deepEqual(precinctsFromQuestion("哪些分局被議員質詢"), []);
    assert.deepEqual(precinctsFromQuestion("三民分局"), []);
    assert.deepEqual(precinctsFromQuestion(null), []);
  } finally { sqlite.close(); }
});
