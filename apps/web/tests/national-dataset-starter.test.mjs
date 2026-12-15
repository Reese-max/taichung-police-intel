import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { CHAT_STARTER_QUESTIONS } from "../lib/national-chat.js";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "dataset", "全國", "內政部警政署歷年重大交通事故地點資料", "2026-11-01"],
    [2, "dataset", "臺中市", "臺中市酒駕取締資料", "2026-10-01"],
    [3, "bill", "臺中市", "請市府加強交通事故防制", "2026-12-01"],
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

test("chat starters list eleven questions and the dataset starter is tenth", () => {
  assert.equal(CHAT_STARTER_QUESTIONS.length, 11);
  assert.deepEqual(CHAT_STARTER_QUESTIONS[9], { label: "開放資料集", question: "警政署有哪些開放資料集？" });
});

test("national page example block includes the dataset starter after press release", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start) + 2);
  const line = '{ label: "開放資料集", question: "警政署有哪些開放資料集？" },';
  assert.ok(block.includes(line), "missing dataset entry");
  assert.ok(block.indexOf(line) > block.indexOf('label: "警政署新聞稿"'), "dataset entry must come after 警政署新聞稿");
});

test("dataset starter routes to dataset records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, CHAT_STARTER_QUESTIONS[9].question);
    assert.deepEqual(result.filters, { kind: "dataset" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { sqlite.close(); }
});
