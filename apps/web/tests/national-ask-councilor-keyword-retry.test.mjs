import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask councilor-name retry keeps the question keyword", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'council_qa', '臺北市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  for (let id = 1; id <= 20; id++)
    insert.run(id, String(id), `王小明議員問警察局：萬華分局巡邏事項${id}`, `2026-06-${String(id).padStart(2, "0")}`, `https://example.org/${id}`, "王小明");
  insert.run(21, "21", "徐立信議員問警察局：萬華分局夜間警力", "2026-01-10", "https://example.org/21", "徐立信");
  insert.run(22, "22", "徐立信議員問警察局：詐騙宣導", "2026-01-05", "https://example.org/22", "徐立信");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = '{"q":"萬華分局","jurisdiction":"臺北市"}';
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    let result = await request("臺北市議會徐立信議員對萬華分局提過什麼質詢？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [21]);
    assert.equal(result.filters.proposer, "徐立信");
    assert.equal(result.filters.q, "萬華分局");
    assert.ok(result.notice.includes("保留關鍵字「萬華分局」"));
    const ids = new Set(result.records.map(row => row.id));
    for (const sentence of result.answer.sentences)
      for (const id of sentence.record_ids) assert.ok(ids.has(id));
    insert.run(23, "23", "王小明議員問警察局：交通違規檢舉", "2026-07-01", "https://example.org/23", "王小明");
    content = '{"q":"交通違規","jurisdiction":"臺北市"}';
    result = await request("臺北市議會徐立信議員對交通違規提過什麼質詢？");
    assert.deepEqual(result.records.map(row => row.id).sort((a, b) => a - b), [21, 22]);
    assert.equal(result.filters.q, undefined);
    assert.equal(result.filters.proposer, "徐立信");
    assert.ok(result.notice.includes("已改依議員姓名查詢"));
    assert.ok(!result.notice.includes("保留關鍵字"));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
