import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { addDistrictCity, districtsFromQuestion } from "../../../workers/query-gateway/src/national-district.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

const base = "https://gateway.example";
const question = "臺中市議員問過西屯區哪些違停問題？警察局怎麼答復？";
const ids = result => result.records.map(row => row.id);

async function setup(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('違停')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, ?, '第4屆第8次定期會', '警察局答復已加強取締', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  function add(id, city, name, topic) {
    insert.run(id, city, String(id), name + "議員問警察局：" + topic, "2026-03-" + String(id).padStart(2, "0"), name);
  }
  add(1, "臺中市", "何文海", "請問警察局南屯區違停案件數量為何");
  add(2, "臺中市", "陳小美", "西屯逢甲商圈違停嚴重");
  add(3, "臺中市", "李大華", "違停檢舉過多");
  add(4, "臺中市", "林美玉", "西屯路違停");
  add(5, "臺南市", "王大同", "安南區違停取締");
  add(6, "臺南市", "吳小華", "南區違停取締");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async (question, history) => (await worker.fetch(new Request(base + "/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
    body: JSON.stringify({ question, history }),
  }), env)).json();
  return { env, ask, add };
}

test("district mentions, implicit city and follow-ups constrain council records", async t => {
  const { ask } = await setup(t);
  const result = await ask(question);
  assert.deepEqual(ids(result), [2]);
  assert.deepEqual(result.districts, ["西屯區"]);
  assert.equal(result.total, 1);
  assert.ok(!("district" in result.filters));
  assert.match(result.answer.sentences[1].text, /只列出質詢或答復摘錄提到「西屯區」/);
  assert.deepEqual(result.answer.sentences[1].record_ids, []);
  const inferred = await ask("西屯區的違停問題，議員怎麼問警察局？");
  assert.deepEqual(ids(inferred), [2]);
  assert.equal(inferred.filters.jurisdiction, "臺中市");
  assert.match(inferred.standalone_question, /臺中市西屯區/);
  assert.deepEqual(ids(await ask("臺南市議員問過臺南市南區哪些違停問題？")), [6]);
  assert.deepEqual(ids(await ask("臺南市議員問過臺南市安南區哪些違停問題？")), [5]);
  const empty = await ask(question.replace("西屯區", "北屯區"));
  assert.deepEqual(empty.records, []);
  assert.equal(empty.total, 0);
  assert.match(empty.answer.sentences[1].text, /查不到提到「北屯區」的紀錄.*不限行政區時另有 4 筆/);
  const city = await ask("臺中市議員問過哪些違停問題？");
  assert.deepEqual(ids(city).sort(), [1, 2, 3, 4]);
  assert.equal(city.districts, undefined);
  assert.deepEqual(ids(await ask("那南屯區呢？", [{ question }])), [1]);
  const catalog = await ask("高雄市議員問過左營區哪些違停問題？");
  assert.equal(catalog.districts, undefined);
  assert.match(catalog.answer.sentences[1].text, /無法依行政區篩選/);
});

test("a district match for another councilor leaves no records or counts", async t => {
  const { ask } = await setup(t);
  const result = await ask("臺中市議會何文海議員對西屯區提過哪些違停質詢？");
  assert.deepEqual(result.records, []);
  assert.equal(result.total, 0);
  assert.equal(result.total_capped, false);
  assert.equal(result.next_cursor, null);
  assert.deepEqual(result.jurisdiction_counts, []);
  assert.match(result.answer.sentences[1].text, /查不到何文海議員提到「西屯區」的紀錄.*不限行政區時另有 1 筆/);
});

test("paging retains district filters", async t => {
  const { ask, add, env } = await setup(t);
  for (let id = 7; id <= 28; id++) add(id, "臺中市", "陳小美", "西屯區違停" + id);
  const result = await ask(question);
  assert.equal(result.records.length, 20);
  const data = validateAskResponse(result);
  assert.deepEqual(data.paging.districts, ["西屯區"]);
  const url = buildSearchUrl(base, { ...data.filters, ...data.paging }, data.next_cursor);
  const page = await (await worker.fetch(new Request(url), env)).json();
  assert.equal(page.records.length, 3);
  assert.ok(page.records.every(row => row.title.includes("西屯")));
});

test("Workers AI district words are removed from q", async t => {
  const { ask, env } = await setup(t);
  env.NATIONAL_ASK_ENABLED = "true";
  const content = JSON.stringify({ q: "西屯區 違停", jurisdiction: "臺中市" });
  env.AI = { run: async () => Response.json({ choices: [{ message: { content } }] }) };
  const result = await ask(question);
  assert.equal(result.parser.kind, "llm");
  assert.deepEqual(ids(result), [2]);
  assert.equal(result.filters.q, "違停");
});

test("search rejects invalid district parameters", async t => {
  const { env } = await setup(t);
  for (const params of [
    "jurisdiction=臺中市&district=西屯區",
    "scope=council&district=西屯區",
    "scope=council&jurisdiction=臺中市&district=板橋區",
    "scope=council&jurisdiction=臺中市&district=西屯區&district=南屯區&district=北屯區&district=西區",
  ]) {
    assert.equal((await worker.fetch(new Request(base + "/national/search?" + params), env)).status, 400);
  }
});

test("district names respect city and ambiguity", () => {
  assert.deepEqual(districtsFromQuestion("臺南市中西區", "臺南市"), ["中西區"]);
  assert.deepEqual(districtsFromQuestion("臺中市區治安", "臺中市"), []);
  assert.equal(addDistrictCity("大安區的違停"), "大安區的違停");
  assert.equal(addDistrictCity("桃園區的違停"), "桃園市桃園區的違停");
});
