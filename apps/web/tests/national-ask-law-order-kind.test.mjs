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
    [1, "police_law_order", "內政部警政署", "修正「警察人員陞遷辦法」部分條文", "2026-12-11"],
    [2, "police_law_order", "內政部警政署", "訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」", "2026-12-09"],
    [3, "bill", "臺中市", "請市府檢討警察法規", "2026-12-01"],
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

test("rules route 法規命令 questions to police_law_order records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警政署最近發布了哪些法規命令？");
    assert.deepEqual(result.filters, { kind: "police_law_order" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "臺中市議會有哪些警察法規相關議案？");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "警政署新聞稿有哪些關於法規命令的？");
    assert.equal(result.filters.kind, "police_press_release");
  } finally { sqlite.close(); }
});

test("llm parser still applies law-order filters for 法規命令 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "法規命令", from: "2026-11-01" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "警政署最近發布了哪些法規命令？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "police_law_order" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
