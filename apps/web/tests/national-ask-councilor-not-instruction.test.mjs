import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilorNameFromQuestion } from "../../../workers/query-gateway/src/national-ask.js";

test("councilorNameFromQuestion ignores instructions and ordinary words around 議員", () => {
  assert.equal(councilorNameFromQuestion("請整理臺北市議會2025年向警察局提出的書面質詢，請列出議員、日期、問題重點"), null);
  assert.equal(councilorNameFromQuestion("幫我整理議員質詢過的詐騙議題"), null);
  assert.equal(councilorNameFromQuestion("臺中市議會國民黨議員問過警察局什麼？"), null);
  assert.equal(councilorNameFromQuestion("桃園市議會楊梅區議員質詢過什麼？"), null);
  assert.equal(councilorNameFromQuestion("臺中市議會哪些議員連續質詢警察局？"), null);
  assert.equal(councilorNameFromQuestion("臺中市議會議員高度關注哪些警政議題？"), null);
  assert.equal(councilorNameFromQuestion("臺中市議會議員曾經質詢過酒駕嗎？"), null);
});

test("councilorNameFromQuestion still finds a real name after a rejected phrase", () => {
  assert.equal(councilorNameFromQuestion("請列出議員吳佩芸的質詢"), "吳佩芸");
});

test("councilorNameFromQuestion keeps detecting real councilor names", () => {
  assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員問過什麼？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺北市議會秦慧珠議員質詢過什麼？"), "秦慧珠");
  assert.equal(councilorNameFromQuestion("臺北市議會闕枚莎議員質詢過什麼？"), "闕枚莎");
  assert.equal(councilorNameFromQuestion("臺中市議會張廖大明議員問過警察局哪些事？"), "張廖大明");
  assert.equal(councilorNameFromQuestion("請問諸葛亮議員問過什麼"), "諸葛亮");
  assert.equal(councilorNameFromQuestion("吳佩芸市議員問過警察局哪些事？"), "吳佩芸");
});

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  insert.run(1, "council_qa", "臺中市", "1", "李大華議員問警察局：詐騙", "2025-05-01", "https://example.org/1", "李大華");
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

test("national ask does not treat 請列出議員 as a councilor name", async () => {
  const { sqlite, db } = await setup();
  try {
    const result = await ask({ NATIONAL_DB: db }, "臺中市議會 2025 年有哪些詐騙質詢？請列出議員。");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(!(result.notice ?? "").includes("請列出"));
    assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("請列出")));
  } finally { sqlite.close(); }
});
