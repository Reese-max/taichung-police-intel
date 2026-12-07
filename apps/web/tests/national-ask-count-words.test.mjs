import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask strips count and mention filler words from the search keyword", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "bill", "臺中市", "1", "加強詐騙防制宣導", "2026-03-01");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask("臺中市議會今年總共有幾件跟詐騙有關的提案？");
    assert.equal(result.parser.kind, "rules");
    assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "詐騙" });
    assert.deepEqual(result.records.map(row => row.id), [1]);

    result = await ask("高雄市議會有多少件關於酒駕的提案？");
    assert.deepEqual(result.filters, { jurisdiction: "高雄市", q: "酒駕" });

    result = await ask("臺北市議會今年有幾件提到監視器的提案？");
    assert.deepEqual(result.filters, { jurisdiction: "臺北市", q: "監視器" });

    result = await ask("基隆市議會一共有幾件交通相關的提案？");
    assert.deepEqual(result.filters, { jurisdiction: "基隆市", q: "交通" });

    result = await ask("各議會今年有沒有提到警察宿舍的提案？");
    assert.deepEqual(result.filters, { q: "警察宿舍" });
  } finally { console.error = originalError; sqlite.close(); }
});
