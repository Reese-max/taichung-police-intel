import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilorTraits, stripCouncilorTraits, councilorTraitNote } from "../../../workers/query-gateway/src/national-councilor-trait.js";
import { UNCOVERED_COUNCILOR_PROFILE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, '2026-03-01', '第4屆第8次定期會', '', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "王大同議員問警察局：酒駕取締成效", "王大同");
  insert.run(2, "臺中市", "2", "陳小美議員問警察局：酒駕累犯如何處理", "陳小美");
  insert.run(3, "臺中市", "3", "李大華議員問警察局：詐騙宣導", "李大華");
  insert.run(4, "臺南市", "4", "吳小華議員問警察局：酒駕取締", "吳小華");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  return { sqlite, ask, env };
}

test("trait questions disclose that results include all councilors", async () => {
  const { sqlite, ask } = await setup();
  try {
    let result = await ask("臺中市議會國民黨議員問過警察局哪些酒駕問題？");
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2]), JSON.stringify(result));
    assert.ok(result.answer.sentences[0].text.includes("無法只列「國民黨議員」"));
    assert.ok(result.answer.sentences[0].text.includes("包含所有議員"));
    assert.deepEqual(result.answer.sentences[0].record_ids, []);
    assert.ok(!result.filters.q?.includes("國民黨"));
    assert.ok(result.standalone_question.includes("國民黨議員"));

    result = await ask("臺中市議會民進黨議員問過警察局哪些事？");
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2, 3]), JSON.stringify(result));
    assert.ok(result.answer.sentences[0].text.includes("無法只列"));
    result = await ask("臺中市無黨籍議員問過警察局哪些酒駕問題？");
    assert.ok(result.answer.sentences[0].text.includes("無法只列"));
    assert.ok(result.answer.sentences.every(sentence => sentence.text !== UNCOVERED_COUNCILOR_PROFILE_NOTE));
    result = await ask("臺中市和臺南市的國民黨議員問過警察局哪些酒駕問題？");
    assert.equal(result.answer.sentences.filter(sentence => sentence.text.includes("無法只列")).length, 1, JSON.stringify(result));
    assert.ok(result.answer.sentences[0].text.includes("無法只列"));
    result = await ask("臺中市議員問過警察局哪些酒駕問題？");
    assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("無法只列")));
    result = await ask("臺中市國民黨籍議員王大同問過警察局哪些酒駕問題？");
    assert.ok(result.answer.sentences.every(sentence => !sentence.text.includes("無法只列")));
    result = await ask("臺中市女議員問過警察局哪些恐龍問題？");
    assert.ok(result.answer.sentences[0].text.includes("無法依「女議員」篩選"));
  } finally { sqlite.close(); }
});

test("trait matching and keyword stripping", () => {
  for (const [question, expected] of [["第六選區議員", ["第六選區議員"]], ["第１０選區選出議員", ["第１０選區選出議員"]], ["女議員", ["女議員"]], ["國民黨和民進黨議員", ["國民黨和民進黨議員"]], ["國民黨部前集會遊行", []], ["哪個議員是國民黨", []], [null, []]]) assert.deepEqual(councilorTraits(question), expected);
  assert.equal(stripCouncilorTraits("國民黨 酒駕"), "酒駕");
  assert.equal(stripCouncilorTraits(" 國民黨 酒駕"), "酒駕");
  assert.equal(stripCouncilorTraits("國民黨籍　民進黨　酒駕"), "酒駕");
  assert.equal(stripCouncilorTraits("國民黨　"), "");
  assert.equal(stripCouncilorTraits(" 國民黨部前集會遊行 "), " 國民黨部前集會遊行 ");
  assert.deepEqual(councilorTraits("第10選區議員、第十選區議員、女 議員、女議員、新科議員"), ["第10選區議員", "第十選區議員", "女議員"]);
  assert.equal(stripCouncilorTraits(null), null);
  assert.equal(councilorTraitNote([], false), null);
});

test("model keywords drop the party and preserve the original question", async () => {
  const { sqlite, ask, env } = await setup();
  env.NATIONAL_ASK_ENABLED = "true";
  env.AI = { run: async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "國民黨 酒駕", jurisdiction: "臺中市", standalone_question: "臺中市議員問酒駕？" }) } }] }) };
  try {
    const result = await ask("臺中市議會國民黨議員問過警察局哪些酒駕問題？");
    assert.equal(result.parser.kind, "llm", JSON.stringify(result));
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2]));
    assert.equal(result.filters.q, "酒駕");
    assert.ok(result.standalone_question.includes("國民黨議員"));
    assert.ok(result.answer.sentences[0].text.includes("無法只列"));
  } finally { sqlite.close(); }
});
