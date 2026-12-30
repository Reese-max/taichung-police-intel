import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { asksPoliceBureau } from "../../../workers/query-gateway/src/national-council-type.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

const ROWS = [
  [1, "N-COUNCIL-TPE-DQ", "council_written_interpellation", "臺北市", "dq-1", "夜間噪音取締", "2026-02-01", "第14屆", null, "徐立信", "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11"],
  [2, "N-COUNCIL-TPE-DQ", "council_written_interpellation", "臺北市", "dq-2", "診所稽查人力", "2026-03-01", "第14屆", null, "徐立信", "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12"],
  [3, "N-COUNCIL-TPE-DQ", "council_written_interpellation", "臺北市", "dq-3", "路口監視器維護", "2026-04-01", "第14屆", null, "徐立信", "https://gaz.tcc.gov.tw/pdf/viewer.html?id=abc"],
  [4, "N-COUNCIL-TPE-QA", "council_qa", "臺北市", "tpe-dq-qa:11", "徐立信議員問警察局：夜間噪音取締", "2026-05-01", "第14屆第5次定期會", "警察局答復：已加強夜間取締", "徐立信", "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11"],
  [5, "N-COUNCIL-TXG-QA", "council_qa", "臺中市", "txg-1", "王大同議員問警察局：霧峰分局廳舍老舊", "2026-06-01", "第4屆第8次定期會", "已編列整建經費", "王大同", "https://example.org"],
];

async function setup(onlyIds) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  const source = sqlite.prepare("INSERT INTO sources VALUES (?, 'p', 'a', NULL, 'r', 'METADATA_ONLY', 'l', 'r', 'h', 't')");
  for (const id of ["N-COUNCIL-TPE-DQ", "N-COUNCIL-TPE-QA", "N-COUNCIL-TXG-QA"]) source.run(id);
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?,?,?,?,?,?,?,?,?,?,?,'t','h','METADATA_ONLY')");
  for (const row of ROWS) if (onlyIds === undefined || onlyIds.includes(row[0])) insert.run(...row);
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
  const search = query => worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
  return { sqlite, env, ask, search };
}

test("bureau=police drops replied catalog rows answered by other bureaus", async () => {
  const { sqlite, search } = await setup();
  try {
    let response = await search("scope=council&bureau=police&jurisdiction=臺北市");
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).records.map(row => row.id).sort(), [1, 3, 4]);

    response = await search("scope=council&jurisdiction=臺北市");
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).records.map(row => row.id).sort(), [1, 2, 3, 4]);

    response = await search("scope=council&bureau=police&jurisdiction=臺中市");
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).records.map(row => row.id), [5]);

    for (const query of ["bureau=police&jurisdiction=臺北市", "scope=council&bureau=health",
      "scope=council&bureau=police&bureau=police"]) {
      const bad = await search(query);
      assert.equal(bad.status, 400, query);
    }
  } finally { sqlite.close(); }
});

test("questions naming the police get the bureau filter and the explanation", async () => {
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺北市議會徐立信議員對警察局提過什麼質詢？");
    assert.equal(result.bureau, "police", JSON.stringify(result));
    assert.ok(!result.records.some(row => row.id === 2), JSON.stringify(result.records.map(row => row.id)));
    assert.ok(result.answer.sentences.every(sentence => !sentence.record_ids.includes(2)),
      JSON.stringify(result.answer.sentences));
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("官方已答復、但本站查不到警察局答復的質詢未列入")
      && sentence.text.includes("其中 1 筆尚未見官方答復")), JSON.stringify(result.answer.sentences));

    const health = await ask("臺北市議會徐立信議員對衛生局提過什麼質詢？");
    assert.ok(!("bureau" in health), JSON.stringify(health));

    // 載入更多 keeps the filter: paging.bureau goes back into the next search URL.
    const data = validateAskResponse(result);
    assert.equal(data.paging.bureau, "police");
    const pageUrl = buildSearchUrl("https://gateway.example", { ...data.filters, ...data.paging });
    assert.equal(new URL(pageUrl).searchParams.get("bureau"), "police");
    assert.throws(() => buildSearchUrl("https://gateway.example", { bureau: "police" }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", bureau: "health" }), { code: "INVALID_ARGUMENTS" });
  } finally { console.error = originalError; sqlite.close(); }
});

test("empty police results in Taipei say other bureaus hold matching records", async () => {
  const { sqlite, ask } = await setup([2]);
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺北市議會徐立信議員對警察局提過什麼質詢？");
    assert.equal(result.bureau, "police", JSON.stringify(result));
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("不限承辦局處時另有 1 筆")), JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); }
});

test("asksPoliceBureau reads police questions and vetoes other bureaus", () => {
  assert.equal(asksPoliceBureau("中山分局被問過什麼"), true);
  assert.equal(asksPoliceBureau("警察局怎麼答"), true);
  assert.equal(asksPoliceBureau("警政衛生質詢有哪些"), false);
  assert.equal(asksPoliceBureau("長照質詢"), false);
  assert.equal(asksPoliceBureau(null), false);
});
