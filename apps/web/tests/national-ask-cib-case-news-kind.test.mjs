import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "cib_case_news", "全國", "破獲跨境詐騙機房", "2026-12-20"],
    [2, "cib_case_news", "全國", "查獲毒品工廠", "2026-12-18"],
    [3, "police_press_release", "全國", "警政署打詐新聞稿", "2026-12-19"],
    [4, "bill", "臺中市", "請市府說明刑事局破案快訊", "2026-12-01"],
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

test("rules route 刑事局破案快訊 questions to cib_case_news records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "刑事局破案快訊有哪些？");
    assert.deepEqual(result.filters, { kind: "cib_case_news" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "刑事局關於詐騙的破案快訊");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);

    result = await ask(env, "臺中市議員質詢刑事局破案快訊的情形");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "刑事局新聞稿");
    assert.equal(result.filters.kind, "police_press_release");
  } finally { sqlite.close(); }
});

test("llm parser still applies cib-case-news filters for 刑事局破案快訊 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "刑事局" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "刑事局破案快訊有哪些？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "cib_case_news" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
