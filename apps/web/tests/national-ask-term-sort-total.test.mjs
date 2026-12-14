import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('治安')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 25; i++) {
    insert.run(i, "臺中市", String(i), `治安巡邏案${i}`, `第${i <= 20 ? 1 : 4}屆第1次定期會`, `https://example.org/${i}`);
  }
  const prepared = [];
  const db = { prepare(sql) {
    prepared.push(sql);
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db, prepared };
}

test("a single-council ask re-sorted by term reuses the first search's total", async () => {
  const { sqlite, db, prepared } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "臺中市警政相關的提案" }),
    }), { NATIONAL_DB: db });
    const json = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(json.filters, { jurisdiction: "臺中市", topic: "police" });
    assert.equal(json.records.length, 20);
    assert.ok(json.records[0].case_number.startsWith("第4屆"));
    assert.equal(json.total, 25);
    assert.equal(json.total_capped, false);
    assert.ok(json.answer.sentences.some(sentence => sentence.text.startsWith("共找到 25 筆")));
    assert.equal(prepared.filter(sql => sql.includes("AS total")).length, 1);
  } finally { console.error = originalError; sqlite.close(); }
});
