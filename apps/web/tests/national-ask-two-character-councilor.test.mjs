import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilorNameFromQuestion } from "../../../workers/query-gateway/src/national-ask.js";

test("two-character councilor names are honoured in questions and search", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY', ?)");
  let id = 0;
  for (const [name, count] of [["李中", 3], ["李中興", 2], ["李大華", 25]]) {
    for (let i = 0; i < count; i++) {
      id++;
      insert.run(id, String(id), `${name}議員問警察局：交通執法事項${id}`, `https://example.org/${id}`, name);
    }
  }
  id++;
  insert.run(id, String(id), `李中議員問警察局：酒駕取締${id}`, `https://example.org/${id}`, "李中");
  const drunkDriving = id;
  id++;
  insert.run(id, String(id), `李大華議員問警察局：酒駕取締${id}`, `https://example.org/${id}`, "李大華");
  id++;
  insert.run(id, String(id), "警政預算事項", `https://example.org/${id}`, "李中、吳佩芸");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" };
  const ask = async (question, history) => {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history: history.map(question => ({ question })) } : {}) }) }), env);
    assert.equal(response.status, 200);
    return response.json();
  };
  try {
    for (const question of [
      "臺中市議會李中議員問過警察局什麼？",
      "臺中市李中議員問過什麼",
      "請問 李中 議員質詢過哪些事",
      "李中市議員問過什麼",
      "臺中市議員李中在2026年問過警察局哪些事？",
      "請列出議員李中的質詢",
    ]) assert.equal(councilorNameFromQuestion(question), "李中", question);
    for (const question of [
      "臺中市議會任何議員問過酒駕嗎",
      "新北市林口議員問過什麼",
      "臺北市萬華議員問過什麼",
      "桃園市楊梅議員問過什麼",
      "臺中市議會陳姓議員問過什麼",
      "去年高雄市議員質詢過什麼",
      "臺中市議員曾在2025年問過什麼",
      "臺中市議會議員尤其關心什麼",
    ]) assert.equal(councilorNameFromQuestion(question), null, question);
    assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員問過什麼？"), "吳佩芸");
    assert.equal(councilorNameFromQuestion("請列出議員吳佩芸的質詢"), "吳佩芸");
    assert.equal(councilorNameFromQuestion("臺中市議會張廖大明議員問過警察局哪些事？"), "張廖大明");

    const named = await ask("臺中市議會李中議員針對交通執法問過警察局哪些事？");
    assert.equal(named.total, 3);
    assert.equal(named.filters.proposer, "李中");
    assert.ok(named.records.length === 3 && named.records.every(record => record.proposer === "李中"));

    const drunk = await ask("臺中市議會李中議員針對酒駕問過警察局哪些事？");
    assert.equal(drunk.total, 1);
    assert.equal(drunk.records.length, 1);
    assert.equal(drunk.records[0].id, drunkDriving);
    assert.equal(drunk.records[0].proposer, "李中");

    const followup = await ask("那李中議員呢？", ["臺中市議會李大華議員針對交通執法問過警察局哪些事？"]);
    assert.equal(followup.records.length, 3);
    assert.ok(followup.records.every(record => record.proposer === "李中" && record.title.includes("交通執法")));

    const missing = await ask("臺中市議會王安議員針對交通執法問過警察局哪些事？");
    assert.ok(missing.answer.sentences.some(sentence => sentence.text.includes("查不到列名「王安」議員")));

    const search = await worker.fetch(new Request("https://gateway.example/national/search?scope=council&jurisdiction=" + encodeURIComponent("臺中市") + "&proposer=" + encodeURIComponent("李中")), env);
    assert.equal(search.status, 200);
    const found = await search.json();
    assert.equal(found.records.length, 5);
    assert.ok(found.records.every(record => (record.proposer ?? "").split(/[、，,；;\s]+/).some(part => part === "李中")));
    assert.ok(found.records.some(record => record.proposer === "李中、吳佩芸"));

    const rejected = await worker.fetch(new Request("https://gateway.example/national/search?proposer=" + encodeURIComponent("李中")), env);
    assert.equal(rejected.status, 400);
  } finally { sqlite.close(); }
});
