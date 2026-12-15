import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { lawOrderName } from "../../../workers/query-gateway/src/national-ask.js";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "police_law_order", "內政部警政署", "修正「警察人員陞遷辦法」部分條文", "2026-12-11"],
    [2, "police_law_order", "內政部警政署", "訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」", "2026-12-09"],
    [3, "bill", "臺中市", "請市府檢討警察人員陞遷辦法", "2026-12-01"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("lawOrderName extracts the named regulation as a short keyword", () => {
  assert.equal(lawOrderName("警察人員陞遷辦法最近修正了什麼？"), "人員陞遷辦法");
  assert.equal(lawOrderName("「交通事故血液檢體採樣及酒精濃度測試檢定辦法」什麼時候訂定的？"), "測試檢定辦法");
  assert.equal(lawOrderName("警政署最近修正的警察人員獎懲標準有哪些？"), "人員獎懲標準");
  assert.equal(lawOrderName("最近修正了哪些辦法？"), null);
  assert.equal(lawOrderName("臺中市議會有議員質詢停車管理辦法修正嗎？"), null);
  assert.equal(lawOrderName("警政署最近發布了哪些法規命令？"), null);
});

test("rules route questions naming a regulation to police_law_order records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警察人員陞遷辦法最近修正了什麼？");
    assert.deepEqual(result.filters, { kind: "police_law_order", q: "人員陞遷辦法" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);

    result = await ask(env, "「交通事故血液檢體採樣及酒精濃度測試檢定辦法」什麼時候訂定的？");
    assert.deepEqual(result.filters, { kind: "police_law_order", q: "測試檢定辦法" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "臺中市議會有議員質詢停車管理辦法修正嗎？");
    assert.notEqual(result.filters.kind, "police_law_order");
  } finally { sqlite.close(); }
});

test("llm parser still applies law-order filters for named regulations", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "陞遷" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "警察人員陞遷辦法最近修正了什麼？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "police_law_order", q: "人員陞遷辦法" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
