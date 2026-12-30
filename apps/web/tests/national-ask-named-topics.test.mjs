import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { namedCouncilTopics, replaceTopicLists } from "../../../workers/query-gateway/src/national-named-topics.js";
import { mergeCityAnswers } from "../../../workers/query-gateway/src/national-named-cities.js";

test("topic lists and replacements", () => {
  assert.deepEqual(namedCouncilTopics("臺中市警察局對酒駕和毒駕的質詢怎麼答復？"), ["酒駕", "毒駕"]);
  assert.deepEqual(namedCouncilTopics("臺中市議會問過哪些酒駕取締與毒品查緝的質詢？"), ["酒駕取締", "毒品查緝"]);
  for (const q of ["臺中市議會酒駕質詢", "臺中市議會警力和員額的質詢", "臺中市議會詐騙、毒品和選舉的質詢", "臺中市議會同時提到酒駕和毒駕的質詢", "臺中市議會校園附近的詐騙和毒品質詢", "環保局和交通局的質詢", "臺中市議會酒駕和毒駕的提案", "臺中市議會最常問的酒駕和毒駕質詢", null]) assert.deepEqual(namedCouncilTopics(q), []);
  const q = "臺中市警察局對酒駕和毒駕的質詢怎麼答復？";
  assert.equal(replaceTopicLists(q, "毒駕"), "臺中市警察局對毒駕的質詢怎麼答復？");
  assert.equal(replaceTopicLists(q, "$&"), "臺中市警察局對$&的質詢怎麼答復？");
  assert.equal(replaceTopicLists("臺中市議會酒駕質詢", "毒駕"), "臺中市議會酒駕質詢");
});

test("queries each topic separately, including follow-ups", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,authority,outcome) VALUES (?, 's', 'council_qa', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', '王小明', '警察局', ?)");
  for (const [id, city, date, topic] of [[1,"臺中市","2025-05-01","酒駕取締"], [2,"臺中市","2025-06-01","毒駕查緝"], [3,"臺中市","2025-07-01","酒駕與毒駕併查"], [4,"臺中市","2025-08-01","噪音稽查"], [5,"臺南市","2025-05-01","酒駕取締"], [6,"臺中市","2024-05-01","毒駕查緝"]])
    insert.run(id, city, String(id), `王小明議員問警察局：${topic}`, date, `https://example.org/${id}`, `警察局說明${topic}`);
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const ask = async (question, history) => { const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history: history.map(question => ({ question })) } : {}) }) }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" }); assert.equal(response.status, 200); return response.json(); };
  try {
    const question = "臺中市警察局2025年對酒駕和毒駕的質詢怎麼答復？";
    const result = await ask(question);
    assert.deepEqual(result.records.map(r => r.id).sort((a,b) => a-b), [1,2,3]);
    assert.equal(result.filters.jurisdiction, "臺中市"); assert.equal(result.filters.from, "2025-01-01"); assert.equal(result.filters.q, undefined); assert.equal(result.total, undefined); assert.equal(result.total_capped, undefined); assert.equal(result.jurisdictions, undefined);
    assert.match(result.answer.sentences[0].text, /依主題分開列出.*酒駕 2 筆.*毒駕 2 筆/);
    for (const topic of ["酒駕", "毒駕"]) assert.ok(result.answer.sentences.some(s => s.text.startsWith(`${topic}：`)));
    assert.ok(result.answer.sentences.length <= 12); const ids = new Set(result.records.map(r => r.id)); for (const sentence of result.answer.sentences) for (const id of sentence.record_ids) assert.ok(ids.has(id));
    assert.equal(result.standalone_question, question);
    const missing = await ask("臺中市警察局2025年對酒駕和詐騙的質詢怎麼答復？");
    assert.deepEqual(missing.records.map(r => r.id).sort((a,b) => a-b), [1,3]); assert.ok(missing.answer.sentences.some(s => s.text.startsWith("詐騙：") && s.text.includes("查不到")));
    const four = await ask("臺中市警察局2025年對酒駕、毒駕、噪音和詐騙的質詢怎麼答復？"); assert.match(four.answer.sentences[0].text, /詐騙請另外查詢/);
    const single = await ask("臺中市警察局2025年對酒駕的質詢怎麼答復？"); assert.ok(single.filters.q); assert.ok(!single.answer.sentences.some(s => s.text.includes("依主題分開列出")));
    const followup = await ask("警察局怎麼答？", ["臺中市警察局2025年對酒駕和毒駕的質詢"]); assert.deepEqual(followup.records.map(r => r.id).sort((a,b) => a-b), [1,2,3]);
  } finally { sqlite.close(); }
});

test("topic merge reports pagination and retains common filters", () => {
  const data = q => ({ parser: {}, notice: "", filters: { q, jurisdiction: "臺中市", from: "2025-01-01", to: "2025-12-31" }, records: [], total: 22, total_capped: false, next_cursor: "next", answer: { sentences: [] } });
  const result = mergeCityAnswers([{ city: "酒駕", data: data("酒駕") }, { city: "毒駕", data: data("毒駕") }], { question: "", omitted: [], by: "topic" });
  assert.deepEqual(result.filters, { jurisdiction: "臺中市", from: "2025-01-01", to: "2025-12-31" });
  assert.match(result.answer.sentences[0].text, /酒駕、毒駕的紀錄超過一頁/);
  assert.equal(result.total, undefined);
});
