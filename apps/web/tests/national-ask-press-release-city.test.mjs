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
    [1, "police_press_release", "內政部警政署", "臺中市警察局破獲詐騙集團", "2026-12-20"],
    [2, "police_press_release", "內政部警政署", "高雄破獲詐騙機房", "2026-12-18"],
    [3, "police_press_release", "內政部警政署", "臺中交通安全宣導", "2026-12-16"],
    [4, "bill", "臺中市", "請市府說明新聞稿發布流程", "2026-12-01"],
    [5, "police_press_release", "內政部警政署", "新北查獲酒駕", "2026-12-10"],
    [6, "police_press_release", "內政部警政署", "臺北市警察局加強跨年維安", "2026-12-08"],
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

test("rules search police_press_release titles for the named city instead of filtering by jurisdiction", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市警察局發布了哪些新聞稿？");
    assert.equal(result.filters.kind, "police_press_release");
    assert.equal(result.filters.q, "臺中");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 3]);

    result = await ask(env, "高雄市警察局有哪些詐騙新聞稿？");
    assert.equal(result.filters.kind, "police_press_release");
    assert.equal(result.filters.q, "詐騙 高雄");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "臺北市政府警察局發布了哪些新聞稿？");
    assert.equal(result.filters.kind, "police_press_release");
    assert.equal(result.filters.q, "臺北");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [6]);

    result = await ask(env, "警政署新聞稿有哪些關於詐騙的？");
    assert.deepEqual(result.filters, { kind: "police_press_release", q: "詐騙" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "臺中市議員質詢新聞稿的內容");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");
  } finally { sqlite.close(); }
});

test("llm parser searches police_press_release titles for the named city", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "詐騙", jurisdiction: "高雄市" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "高雄市警察局有哪些詐騙新聞稿？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.kind, "police_press_release");
    assert.equal(result.filters.q, "詐騙 高雄");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
