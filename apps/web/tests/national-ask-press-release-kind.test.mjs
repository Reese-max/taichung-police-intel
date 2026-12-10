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
    [1, "police_press_release", "內政部警政署", "斷絕海外求職陷阱！刑事局跨國合作瓦解人口販運集團", "2026-12-09"],
    [2, "police_press_release", "內政部警政署", "刑事局破獲跨境詐騙機房", "2026-12-04"],
    [3, "bill", "臺中市", "請市府公開警政署新聞稿發布流程", "2026-12-01"],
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

test("rules route 新聞稿 questions to police_press_release records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警政署最近的新聞稿有哪些？");
    assert.deepEqual(result.filters, { kind: "police_press_release" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "警政署新聞稿有哪些關於詐騙的？");
    assert.deepEqual(result.filters, { kind: "police_press_release", q: "詐騙" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "臺中市議會有哪些新聞相關議案？");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "警政統計通報有哪些關於詐欺的統計？");
    assert.equal(result.filters.kind, "stats_bulletin");
  } finally { sqlite.close(); }
});

test("llm parser still applies press-release filters for 新聞稿 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "警政署新聞稿", from: "2026-11-01" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "警政署最近的新聞稿有哪些？");
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.deepEqual(result.filters, { kind: "police_press_release" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
