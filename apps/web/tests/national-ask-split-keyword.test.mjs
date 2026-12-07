import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { splitKeyword } from "../../../workers/query-gateway/src/national-ask.js";

test("splitKeyword splits a compound keyword into word-like terms", () => {
  assert.equal(splitKeyword("詐騙"), null);
  assert.equal(splitKeyword("監視器"), null);
  assert.equal(splitKeyword("監視器 路燈"), null);
  assert.equal(splitKeyword(undefined), null);
  assert.equal(splitKeyword(42), null);
  const split = splitKeyword("監視器路燈");
  assert.equal(typeof split, "string");
  const parts = split.split(" ");
  assert.ok(parts.length >= 2);
  for (const part of parts) assert.ok([...part].length >= 2);
  assert.ok(parts.includes("路燈"));
});

const fixture = async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "增設監視器與改善路燈", "2026-03-01", "https://example.org/1");
  insert.run(2, "2", "改善路燈照明", "2026-02-01", "https://example.org/2");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  return { sqlite, env: { NATIONAL_DB: db } };
};

const ask = (env, question) => worker.fetch(new Request("https://gateway.example/national/ask", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
}), env);

test("national ask retries a zero-hit compound keyword as AND terms", async () => {
  const { sqlite, env } = await fixture();
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await ask(env, "臺中市議會對監視器路燈有什麼提案？");
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.parser.kind, "rules");
    assert.deepEqual(json.records.map(record => record.id), [1]);
    assert.ok(json.filters.q.includes(" "));
    assert.ok(json.notice.includes("原關鍵字「監視器路燈」查無結果"));
    const ids = new Set(json.records.map(record => record.id));
    for (const sentence of json.answer.sentences) {
      for (const id of sentence.record_ids) assert.ok(ids.has(id));
    }
  } finally { console.error = originalError; sqlite.close(); }
});

test("national ask does not split when the keyword already hits", async () => {
  const { sqlite, env } = await fixture();
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await ask(env, "臺中市議會對路燈照明有什麼提案？");
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.filters.q, "路燈照明");
    assert.deepEqual(json.records.map(record => record.id), [2]);
    assert.ok(!json.notice.includes("原關鍵字"));
  } finally { console.error = originalError; sqlite.close(); }
});
