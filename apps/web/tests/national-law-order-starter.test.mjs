import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { CHAT_STARTER_QUESTIONS } from "../lib/national-chat.js";
import worker from "../../../workers/query-gateway/src/index.js";

const LAW_ORDER_ENTRY = { label: "警政署法規命令", question: "警政署最近發布了哪些法規命令？" };
const LAW_ORDER_LINE = '{ label: "警政署法規命令", question: "警政署最近發布了哪些法規命令？" },';

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "police_law_order", "內政部警政署", "修正「警察人員陞遷辦法」部分條文", "2026-12-11"],
    [2, "police_law_order", "內政部警政署", "訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」", "2026-12-09"],
    [3, "bill", "臺中市", "請市府檢討警察法規", "2026-12-01"],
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

test("chat starters list twelve questions and the law-order starter is eleventh", () => {
  assert.equal(CHAT_STARTER_QUESTIONS.length, 12);
  assert.deepEqual(CHAT_STARTER_QUESTIONS[10], LAW_ORDER_ENTRY);
});

test("national page example block includes the law-order starter after 開放資料集", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start) + 2);
  assert.ok(block.includes(LAW_ORDER_LINE), "missing law-order entry");
  assert.ok(block.indexOf(LAW_ORDER_LINE) > block.indexOf('label: "開放資料集"'), "law-order entry must come after 開放資料集");
});

test("homepage common questions include the law-order starter after 開放資料集", async () => {
  const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
  const start = frame.indexOf("const HOME_COMMON_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = frame.slice(start, frame.indexOf("];", start) + 2);
  assert.ok(block.includes(LAW_ORDER_LINE), "missing law-order entry");
  assert.ok(block.indexOf(LAW_ORDER_LINE) > block.indexOf('label: "開放資料集"'), "law-order entry must come after 開放資料集");
});

test("law-order starter routes to police_law_order records", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, CHAT_STARTER_QUESTIONS[10].question);
    assert.deepEqual(result.filters, { kind: "police_law_order" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2]);
  } finally { sqlite.close(); }
});
