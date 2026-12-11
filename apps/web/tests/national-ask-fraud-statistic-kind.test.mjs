import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { describeFilters } from "../../../workers/query-gateway/src/national-answer.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "fraud_statistic", "內政部警政署", "打詐儀錶板執行成效（115年9月）：查緝詐欺集團10團、50人，查扣不法所得金額100，攔阻金額200", null],
    [2, "fraud_statistic", "內政部警政署", "打詐儀錶板執行成效（115年10月）：查緝詐欺集團12團、60人，查扣不法所得金額120，攔阻金額240", null],
    [3, "bill", "臺中市", "請市府加強打詐宣導", "2026-12-01"],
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

test("rules route 打詐儀錶板 questions to fraud_statistic records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "打詐儀錶板最近的執行成效？");
    assert.deepEqual(result.filters, { kind: "fraud_statistic" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "警政署打詐成效有多少？");
    assert.equal(result.filters.kind, "fraud_statistic");

    result = await ask(env, "臺中市議會有哪些打詐相關議案？");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "警政署新聞稿有哪些關於詐騙的？");
    assert.equal(result.filters.kind, "police_press_release");
  } finally { sqlite.close(); }
});

test("llm parser still applies fraud-statistic filters for 打詐儀錶板 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "打詐成效", from: "2026-11-01" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "打詐儀錶板最近的執行成效？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "fraud_statistic" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("describeFilters labels fraud_statistic as 打詐執行成效", () => {
  assert.ok(describeFilters({ kind: "fraud_statistic" }).includes("類型 打詐執行成效"));
});
