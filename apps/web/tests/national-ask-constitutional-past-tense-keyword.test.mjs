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
    [1, "constitutional_interpretation", "全國", "警察臨檢案", "2001-12-14"],
    [2, "constitutional_interpretation", "全國", "集會遊行法許可制案", "1998-01-23"],
    [3, "constitutional_judgment", "全國", "集會遊行法許可制案", "2026-10-08"],
    [4, "constitutional_judgment", "全國", "警察職權行使法案", "2026-11-20"],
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

test("rules strip 做過/作過/曾經 from 憲法法庭 and 大法官 question keywords", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "大法官做過哪些臨檢解釋？");
    assert.deepEqual(result.filters, { kind: "constitutional_interpretation", q: "臨檢" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);

    result = await ask(env, "憲法法庭作過哪些集會遊行判決？");
    assert.deepEqual(result.filters, { kind: "constitutional_judgment", q: "集會遊行" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [3]);

    result = await ask(env, "大法官曾經作出哪些集會遊行解釋？");
    assert.equal(result.filters.kind, "constitutional_interpretation");
    assert.equal(result.filters.q, "集會遊行");
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "大法官關於集會遊行的解釋");
    assert.equal(result.filters.q, "集會遊行");
  } finally { sqlite.close(); }
});
