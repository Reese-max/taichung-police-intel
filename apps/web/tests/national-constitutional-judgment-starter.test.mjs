import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { CHAT_STARTER_QUESTIONS } from "../lib/national-chat.js";
import worker from "../../../workers/query-gateway/src/index.js";

const ENTRY = { label: "憲法法庭判決", question: "憲法法庭最近有哪些判決？" };
const LINE = '{ label: "憲法法庭判決", question: "憲法法庭最近有哪些判決？" },';

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "constitutional_judgment", "全國", "警察職權行使法案", "2026-11-20"],
    [2, "constitutional_judgment", "全國", "集會遊行法許可制案", "2026-10-08"],
    [3, "bill", "臺中市", "請市府說明憲法法庭判決後的執法調整", "2026-12-01"],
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

test("chat starters list twelve questions and the constitutional-judgment starter is last", () => {
  assert.equal(CHAT_STARTER_QUESTIONS.length, 12);
  assert.deepEqual(CHAT_STARTER_QUESTIONS[11], ENTRY);
  assert.equal(CHAT_STARTER_QUESTIONS[10].label, "警政署法規命令");
});

test("national page example block includes the constitutional-judgment starter last", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start) + 2);
  assert.ok(block.includes(LINE), "missing constitutional-judgment entry");
  assert.equal((block.match(/question: "/g) || []).length, 12);
  assert.equal(block.indexOf('label: "憲法法庭判決"'), block.lastIndexOf('label: "'), "憲法法庭判決 must be the last entry");
});

test("homepage common questions include the constitutional-judgment starter last", async () => {
  const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
  const start = frame.indexOf("const HOME_COMMON_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = frame.slice(start, frame.indexOf("];", start) + 2);
  assert.ok(block.includes(LINE), "missing constitutional-judgment entry");
  assert.equal((block.match(/question: "/g) || []).length, 12);
  assert.equal(block.indexOf('label: "憲法法庭判決"'), block.lastIndexOf('label: "'), "憲法法庭判決 must be the last entry");
});

test("constitutional-judgment starter routes to constitutional_judgment records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, CHAT_STARTER_QUESTIONS[11].question);
    assert.deepEqual(result.filters, { kind: "constitutional_judgment" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
    assert.equal(result.answer.sentences.some(sentence => sentence.text.includes("本站目前沒有收錄法院判決")), false);
  } finally { sqlite.close(); }
});
