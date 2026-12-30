import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";
import { namedCouncilCities, replaceCityLists, mergeCityAnswers } from "../../../workers/query-gateway/src/national-named-cities.js";
import { validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,authority,outcome) VALUES (?, 's', 'council_qa', ?, ?, '議員質詢酒駕', ?, ?, 't', 'h', 'METADATA_ONLY', '警察局', '警察局答復加強酒駕取締')");
  for (const [id, city, date] of [[1, "臺中市", "2025-05-01"], [2, "臺南市", "2025-06-01"], [3, "臺南市", "2024-06-01"], [4, "高雄市", "2025-07-01"]])
    insert.run(id, city, String(id), date, `https://example.org/${id}`);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  assert.equal(response.status, 200);
  return response.json();
}

const question = "臺中市和臺南市警察局2025年對酒駕質詢怎麼答復？";
test("named lists and replacements", () => {
  for (const text of ["臺中市和臺南市議會", "台中跟台南警察局", "臺中市警察局與臺南市警察局"])
    assert.deepEqual(namedCouncilCities(text), ["臺中市", "臺南市"]);
  for (const text of ["臺中市議會", "臺中市和桃園分局", "六都", "嘉義市、臺南市和高雄市", null])
    assert.deepEqual(namedCouncilCities(text), []);
  assert.equal(replaceCityLists("臺中市議會和臺南市議會有哪些詐騙質詢", "臺中市"), "臺中市議會有哪些詐騙質詢");
  assert.equal(replaceCityLists("台中跟台南警察局怎麼答", "臺中市"), "臺中市警察局怎麼答");
  assert.equal(replaceCityLists("臺中市議會", "高雄市"), "臺中市議會");
});

test("city answers, omissions, follow-ups and response validation", async () => {
  const { sqlite, db } = await setup();
  try {
    const env = { NATIONAL_DB: db };
    const result = await ask(env, question);
    assert.deepEqual(result.records.map(r => r.id), [1, 2]);
    assert.deepEqual(result.jurisdictions, ["臺中市", "臺南市"]);
    assert.equal(result.filters.jurisdiction, undefined);
    assert.equal(result.standalone_question, question);
    for (const city of result.jurisdictions) assert.ok(result.answer.sentences.some(s => s.text.startsWith(`${city}：`)));
    assert.ok(result.answer.sentences.length <= 12);
    assert.ok(result.answer.sentences.flatMap(s => s.record_ids).every(id => result.records.some(r => r.id === id)));
    const empty = await ask(env, "臺中市和新北市警察局2025年對酒駕質詢怎麼答復？");
    assert.deepEqual(empty.records.map(r => r.id), [1]);
    assert.ok(empty.answer.sentences.some(s => s.text.startsWith("新北市：") && s.text.includes("查不到")));
    const four = await ask(env, "臺中市、臺南市、高雄市和臺北市警察局2025年對酒駕質詢怎麼答復？");
    assert.equal(four.jurisdictions.length, 3);
    assert.match(four.answer.sentences[0].text, /臺北市請另外查詢/);
    assert.equal(standaloneFromHistory("那高雄市呢？", ["臺中市和臺南市議會有哪些詐騙質詢？"]), "高雄市議會有哪些詐騙質詢？");
    assert.equal(standaloneFromHistory("那臺北市和高雄市呢？", ["臺中市議會有哪些詐騙質詢？"]), "臺北市和高雄市議會有哪些詐騙質詢？");
    const single = await ask(env, "臺中市警察局2025年對酒駕質詢怎麼答復？");
    assert.equal(single.jurisdictions, undefined);
    assert.equal(single.filters.jurisdiction, "臺中市");
    assert.deepEqual(validateAskResponse(result).jurisdictions, result.jurisdictions);
    assert.equal(validateAskResponse({ ...result, jurisdictions: ["臺中市", " "] }).jurisdictions, undefined);
  } finally { sqlite.close(); }
});

test("each city reserves a model call", async () => {
  const { sqlite, db } = await setup();
  const original = globalThis.fetch, messages = [];
  try {
    globalThis.fetch = async (_url, options) => {
      messages.push(JSON.parse(options.body).messages.filter(m => m.role === "user").map(m => m.content).join(" "));
      return Response.json({ choices: [{ message: { content: '{"q":"酒駕"}' } }] });
    };
    await ask({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "k", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" }, question);
    assert.equal(messages.length, 2);
    for (const message of messages) assert.notEqual(message.includes("臺中市"), message.includes("臺南市"));
    assert.equal(sqlite.prepare("SELECT SUM(calls) AS calls FROM national_ask_budget").get().calls, 2);
  } finally { globalThis.fetch = original; sqlite.close(); }
});

test("merge preserves failures and shared guidance within the sentence cap", () => {
  const data = city => ({ parser: { kind: "rules" }, notice: "注意", filters: { jurisdiction: city, q: "酒駕" }, records: [],
    answer: { kind: "template", as_of: "2025-01-01", sentences: [{ text: "查不到", record_ids: [] }, { text: "共同提示", record_ids: [] }] } });
  const merged = mergeCityAnswers([{ city: "臺中市", data: data("臺中市") }, { city: "臺南市", data: data("臺南市") }, { city: "高雄市", data: null }], { question, omitted: ["臺北市"] });
  assert.ok(merged.answer.sentences.some(s => s.text.includes("查詢失敗")));
  assert.ok(merged.answer.sentences.some(s => s.text === "臺中市：查不到"));
  assert.ok(merged.answer.sentences.some(s => s.text === "臺南市：查不到"));
  assert.equal(merged.total, undefined);
  assert.equal(merged.answer.sentences.filter(s => s.text === "共同提示").length, 1);
});
