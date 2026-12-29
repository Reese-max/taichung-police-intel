import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, caseNumber, date] of [
    [1, "constitutional_judgment", "全國", "警察職權行使法案", "113年憲判字第1號", "2024-03-01"],
    [2, "constitutional_judgment", "全國", "集會遊行法案", "112年憲判字第10號", "2023-08-04"],
    [3, "constitutional_judgment", "全國", "其他判決案", "113年憲判字第10號", "2024-09-20"],
    [4, "bill", "臺中市", "請市府說明113年憲判字第1號後的作法", null, "2026-12-01"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, caseNumber, date, `https://example.org/${id}`);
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

test("rules search 憲判字 questions by the constitutional judgment case number", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of ["113年憲判字第1號在說什麼？", "憲法法庭113年憲判字第1號", "１１３年憲判字第１號", "113 年 憲判字 第 01 號的內容", "113憲判字1號"]) {
      const result = await ask(env, question);
      assert.deepEqual(result.filters, { kind: "constitutional_judgment", q: "113年憲判字第1號" }, question);
      assert.deepEqual(result.records.map(row => row.id).sort(), [1], question);
    }

    let result = await ask(env, "112年憲判字第10號");
    assert.equal(result.filters.q, "112年憲判字第10號");
    assert.deepEqual(result.records.map(row => row.id).sort(), [2]);

    result = await ask(env, "憲法法庭最近有哪些判決？");
    assert.deepEqual(result.filters, { kind: "constitutional_judgment" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2, 3]);

    result = await ask(env, "憲法法庭關於集會遊行的判決");
    assert.equal(result.filters.q, "集會遊行");
  } finally { sqlite.close(); }
});
