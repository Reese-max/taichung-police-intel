import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { handleNational } from "../../../workers/query-gateway/src/national.js";

test("whitespace-separated keywords in /national/search match as AND terms", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "加強詐騙防制宣導", "2026-05-01");
  insert.run(2, "臺中市", "2", "詐騙案件統計", "2026-04-01");
  insert.run(3, "臺中市", "3", "防制酒駕", "2026-03-01");
  insert.run(4, "高雄市", "4", "增加警力配置", "2026-02-01");
  insert.run(5, "臺北市", "5", "警力不足應增加", "2026-01-01");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const search = async params => {
    const response = await handleNational(new Request("https://gateway.example/national/search?" + new URLSearchParams(params)),
      { NATIONAL_DB: db }, (payload, status) => Response.json(payload, { status }));
    return { status: response.status, json: await response.json() };
  };
  try {
    let result = await search({ q: "詐騙 防制" });
    assert.deepEqual(result.json.records.map(row => row.id), [1]);
    assert.equal(result.json.total, 1);
    assert.equal(result.json.total_capped, false);
    result = await search({ q: "加強詐騙 防制宣導" });
    assert.deepEqual(result.json.records.map(row => row.id), [1]);
    assert.equal(result.json.total, 1);
    result = await search({ q: "詐騙防制 宣導" });
    assert.deepEqual(result.json.records.map(row => row.id), [1]);
    result = await search({ q: "  詐騙   防制  " });
    assert.deepEqual(result.json.records.map(row => row.id), [1]);
    result = await search({ q: "詐騙　防制" });
    assert.deepEqual(result.json.records.map(row => row.id), [1]);
    result = await search({ q: "警力 增加" });
    assert.deepEqual(result.json.records.map(row => row.id), [4, 5]);
    assert.equal(result.json.total, 2);
    result = await search({ q: "詐騙" });
    assert.deepEqual(result.json.records.map(row => row.id), [1, 2]);
    result = await search({ q: "詐騙 防制", jurisdiction: "高雄市" });
    assert.deepEqual(result.json.records.map(row => row.id), []);
    result = await search({ q: "a b c d e f" });
    assert.equal(result.status, 400);
    assert.equal(result.json.error, "INVALID_ARGUMENTS");
  } finally { sqlite.close(); }
});
