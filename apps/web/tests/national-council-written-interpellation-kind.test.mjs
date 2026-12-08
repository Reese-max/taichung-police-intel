import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { KIND_LABELS } from "../lib/national-search.js";

test("council_written_interpellation records join council-scoped search and get a Chinese kind label", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "bill", "臺中市", "1", "監視器設置", "2026-01-01");
  insert.run(2, "council_written_interpellation", "新北市", "2", "王議員明哲個人書面質詢監視器", "2026-02-01");
  insert.run(3, "dataset", "臺中市", "3", "監視器設置點位", "2026-03-01");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const get = async path => worker.fetch(new Request(`https://gateway.example${path}`), env);
  try {
    let response = await get("/national/search?q=監視器&scope=council");
    assert.equal(response.status, 200);
    let result = await response.json();
    assert.deepEqual(result.records.map(row => row.id), [2, 1]);
    assert.equal(result.total, 2);

    response = await get("/national/search?q=監視器&kind=council_written_interpellation");
    assert.equal(response.status, 200);
    result = await response.json();
    assert.deepEqual(result.records.map(row => row.id), [2]);

    assert.equal(KIND_LABELS.council_written_interpellation, "議員書面質詢");
    assert.equal(Object.isFrozen(KIND_LABELS), true);
  } finally { sqlite.close(); }
});
