import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask restricts 六都 questions to the six special municipalities", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "交通違規檢舉獎金", "2026-02-01");
  insert.run(2, "宜蘭縣", "2", "交通違規檢舉制度", "2026-03-01");
  insert.run(3, "高雄市", "3", "交通違規檢舉改善", "2026-01-15");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    let response = await worker.fetch(new Request("https://gateway.example/national/search?q=交通違規檢舉&region=six"), env);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).records.map(row => row.id), [1, 3]);
    response = await worker.fetch(new Request("https://gateway.example/national/search?q=交通違規檢舉&region=north"), env);
    assert.equal(response.status, 400);
    response = await worker.fetch(new Request("https://gateway.example/national/search?q=交通違規檢舉&region=six&region=six"), env);
    assert.equal(response.status, 400);

    let result = await request("六都議會對交通違規檢舉有什麼提案？");
    assert.equal(result.filters.region, "six");
    assert.equal(result.filters.jurisdiction, undefined);
    assert.deepEqual(result.records.map(row => row.id), [1, 3]);

    env.NATIONAL_ASK_ENABLED = "true";
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"交通違規檢舉","jurisdiction":"臺中市"}' } }] });
    result = await request("六都議會對交通違規檢舉有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "交通違規檢舉", region: "six" });
    assert.deepEqual(result.records.map(row => row.id), [1, 3]);

    env.NATIONAL_ASK_ENABLED = "false";
    result = await request("各縣市議會對交通違規檢舉有什麼提案？");
    assert.ok(!("region" in result.filters));
    assert.deepEqual(result.records.map(row => row.id), [2, 1, 3]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
