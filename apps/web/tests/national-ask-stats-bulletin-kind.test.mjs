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
    [1, "stats_bulletin", "內政部警政署", "警政統計通報（115年第50週）：115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多", "2026-12-09"],
    [2, "stats_bulletin", "內政部警政署", "警政統計通報（115年第48週）：115年前3季查獲外籍嫌疑犯8,705人，涉公共危險及詐欺案合計逾5成", "2026-11-25"],
    [3, "bill", "臺中市", "請市府公布治安統計數字", "2026-12-01"],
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

test("rules route 統計通報 questions to stats_bulletin records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警政署最近的警政統計通報公布了哪些統計？");
    assert.deepEqual(result.filters, { kind: "stats_bulletin" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "警政統計通報有哪些關於詐欺的統計？");
    assert.deepEqual(result.filters, { kind: "stats_bulletin", q: "詐欺" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "臺中市議會有哪些統計相關議案？");
    assert.equal("kind" in result.filters, false);
  } finally { sqlite.close(); }
});

test("llm parser still applies bulletin filters for 統計通報 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "警政統計通報", from: "2026-11-01" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "警政署最近的警政統計通報公布了哪些統計？");
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.deepEqual(result.filters, { kind: "stats_bulletin" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
