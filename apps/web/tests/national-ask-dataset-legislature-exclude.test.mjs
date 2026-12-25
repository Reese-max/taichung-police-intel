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
    [1, "dataset", "全國", "內政部警政署歷年重大交通事故地點資料", "2026-11-01"],
    [2, "dataset", "全國", "警政署開放資料集清單", "2026-10-01"],
    [3, "ly_bill", "立法院", "政府資料開放法草案", "2026-12-01"],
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

test("rules parser keeps 立法院 and 立委 開放資料 questions off dataset", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "立法院有哪些開放資料？");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "立法院");
    assert.equal(result.records.some(row => row.kind === "dataset"), false);

    result = await ask(env, "立委要求警政署公開哪些開放資料？");
    assert.equal("kind" in result.filters, false);

    result = await ask(env, "警政署有哪些開放資料？");
    assert.deepEqual(result.filters, { kind: "dataset" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { sqlite.close(); }
});

test("llm parser keeps 立法院 開放資料 questions off dataset", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "開放資料", jurisdiction: "立法院" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "立法院有哪些開放資料？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.kind, undefined);
    assert.equal(result.filters.jurisdiction, "立法院");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
