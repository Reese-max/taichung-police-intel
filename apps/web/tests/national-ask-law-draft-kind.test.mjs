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
    [1, "police_law_draft", "內政部警政署", "預告修正「警察職權行使法施行細則」草案", "2026-12-12"],
    [2, "police_law_draft", "內政部警政署", "預告訂定「警察人員獎懲標準」部分條文修正草案", "2026-12-08"],
    [3, "police_law_order", "內政部警政署", "修正「警察人員陞遷辦法」部分條文", "2026-12-11"],
    [4, "bill", "臺中市", "請市府檢討警察法規草案", "2026-12-01"],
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

test("rules route 法規草案預告 questions to police_law_draft records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警政署最近預告了哪些法規草案？");
    assert.deepEqual(result.filters, { kind: "police_law_draft" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);

    result = await ask(env, "警察法規草案有哪些？");
    assert.equal(result.filters.kind, "police_law_draft");

    result = await ask(env, "警政署最近發布了哪些法規命令？");
    assert.equal(result.filters.kind, "police_law_order");

    result = await ask(env, "臺中市議會有哪些警察法規草案相關議案？");
    assert.equal("kind" in result.filters, false);
  } finally { sqlite.close(); }
});

test("llm parser still applies law-draft filters for 法規草案 questions", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "法規草案", from: "2026-11-01" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "警政署最近預告了哪些法規草案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "police_law_draft" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
