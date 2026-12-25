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
    [1, "cib_case_news", "內政部警政署刑事警察局", "臺中破獲跨境詐騙機房", "2026-12-20"],
    [2, "cib_case_news", "內政部警政署刑事警察局", "高雄查獲毒品工廠", "2026-12-18"],
    [3, "cib_case_news", "內政部警政署刑事警察局", "臺中查獲毒品分裝場", "2026-12-16"],
    [4, "bill", "臺中市", "請市府說明毒品防制成效", "2026-12-01"],
    [5, "cib_case_news", "內政部警政署刑事警察局", "新北破獲詐騙集團", "2026-12-10"],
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

test("rules search cib_case_news titles for the named city instead of filtering by jurisdiction", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "台中刑事局破案快訊有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "臺中");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 3]);

    result = await ask(env, "高雄市刑事局破獲的毒品案件有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "毒品 高雄");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "臺中市刑事局破獲的毒品案件有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "毒品 臺中");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [3]);

    result = await ask(env, "全國刑事局破案快訊有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal("q" in result.filters, false);
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2, 3, 5]);

    result = await ask(env, "刑事局破獲的毒品案件有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "毒品");
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);

    result = await ask(env, "臺中市議員質詢刑事局破案快訊的情形");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");
  } finally { sqlite.close(); }
});

test("llm parser searches cib_case_news titles for the named city", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "毒品", jurisdiction: "高雄市" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "高雄市刑事局破獲的毒品案件有哪些？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.kind, "cib_case_news");
    assert.equal(result.filters.q, "毒品 高雄");
    assert.equal("jurisdiction" in result.filters, false);
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
