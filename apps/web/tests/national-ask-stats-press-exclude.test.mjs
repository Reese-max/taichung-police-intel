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
    [1, "stats_bulletin", "內政部警政署", "警政統計通報（115年第40週）：115年1-9月詐欺案件發生數", null],
    [2, "police_press_release", "內政部警政署", "警政署新聞稿：強化防詐宣導", null],
    [3, "council_qa", "臺中市", "請市府說明警政統計通報與新聞稿內容", "2026-12-01"],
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

test("rules keep council and legislator 統計通報 / 新聞稿 questions off the official kinds", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議員質詢統計通報的情形");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.equal(result.records.some(row => row.kind === "stats_bulletin"), false);

    result = await ask(env, "立委對警政署新聞稿有什麼質疑？");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "臺中市議員質詢新聞稿的內容");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.records.some(row => row.kind === "police_press_release"), false);

    result = await ask(env, "警政署最近發布的統計通報？");
    assert.equal(result.filters.kind, "stats_bulletin");

    result = await ask(env, "警政署最近的新聞稿");
    assert.equal(result.filters.kind, "police_press_release");
  } finally { sqlite.close(); }
});

test("llm parser does not force stats_bulletin for council 統計通報 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "統計通報" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "臺中市議員質詢統計通報的情形");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.kind, undefined);
    assert.equal(result.filters.jurisdiction, "臺中市");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
