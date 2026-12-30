import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { openPoliceTopicFilters, ruleTopicWords, rulesFiltersWithPeriod } from "../../../workers/query-gateway/src/national-ask.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('詐騙'),('酒駕')");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome) VALUES (?,'s',?,?,?,?,?,?,?,'t','h','METADATA_ONLY',?,?)");
  insert.run(1, "council_qa", "桃園市", "1", "王小明議員問警察局：路口交通壅塞", "市政總質詢", back(60), "https://example.org/1", "王小明", "本局將加派員警疏導");
  insert.run(2, "bill", "桃園市", "2", "交通運輸補助", null, null, "https://example.org/2", null, null);
  insert.run(3, "council_qa", "臺中市", "3", "李大華議員問警察局：酒駕", null, back(30), "https://example.org/3", "李大華", "同仁都在路口取締");
  insert.run(4, "council_qa", "臺中市", "4", "陳小美議員問警察局：詐騙", null, back(40), "https://example.org/4", "陳小美", "本局持續宣導");
  insert.run(5, "council_written_interpellation", "臺北市", "5", "詐騙防制進度", null, back(20), "https://example.org/5", null, null);
  insert.run(6, "council_written_interpellation", "臺北市", "6", "餐廳食安稽查", null, back(10), "https://example.org/6", null, null);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, env: { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" } };
}

async function ask(env, question, history) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history } : {}) }),
  }), env);
  assert.equal(response.status, 200);
  return response.json();
}

test("rules rescue police topics while preserving scope and genuine topics", async () => {
  const { sqlite, env } = await setup();
  try {
    let result = await ask(env, "桃園市警察局當時怎麼答？", [{ question: "桃園市議會議員在市政總質詢問過警察局哪些交通問題？" }]);
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.filters.q, "交通");
    assert.equal(result.filters.topic, "police");
    assert.equal(result.filters.jurisdiction, "桃園市");
    assert.match(result.notice, /單一詞「交通」/);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("本局將加派員警疏導")));

    result = await ask(env, "六都議會最近半年都在問哪些警政議題？");
    assert.equal(result.filters.q, undefined);
    assert.equal(result.filters.topic, "police");
    assert.equal(result.filters.region, "six");
    assert.ok(result.filters.from);
    const ids = result.records.map(row => row.id);
    for (const id of [1, 3, 4, 5]) assert.ok(ids.includes(id));
    assert.ok(!ids.includes(6));

    result = await ask(env, "桃園市議會 2020 年問過警察局哪些交通問題？");
    assert.deepEqual(result.records, []);
    assert.equal(result.filters.from, "2020-01-01");
    assert.equal(result.filters.to, "2020-12-31");
    assert.ok(!result.notice.includes("已改列不限日期的結果"));

    result = await ask(env, "桃園市議會議員問過警察局哪些無人機問題？");
    assert.deepEqual(result.records, []);
    assert.match(result.filters.q, /無人機/);
  } finally { sqlite.close(); }
});

test("open police questions and topic words are narrowly identified", () => {
  const filters = rulesFiltersWithPeriod("今年六都議會同時都有人問的警政議題有哪些？", "2026-12-29");
  assert.equal(filters.q, undefined);
  assert.equal(filters.topic, "police");
  assert.equal(filters.region, "six");
  assert.equal(filters.from, "2026-01-01");
  assert.deepEqual(ruleTopicWords("警察局交通"), ["交通"]);
  assert.deepEqual(ruleTopicWords("警察局"), []);
  assert.deepEqual(ruleTopicWords(undefined), []);
  for (const [input, question] of [
    [{ topic: "police", q: "監視器" }, "議員問過哪些警政議題？監視器"],
    [{ topic: "police", q: "都在" }, "議員關於警政的問題，問過哪些警政議題？"],
    [{ q: "都在" }, "議員問過哪些警政議題？"],
  ]) assert.equal(openPoliceTopicFilters(input, question), input);
});


test("existing keyword hits stay unchanged and missing real topics stay empty", async () => {
  const { sqlite, env } = await setup();
  try {
    sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES (7,'s','council_qa','臺北市','7','議員詢問警察局監視器','https://example.org/7','t','h','METADATA_ONLY')");
    let result = await ask(env, "臺北市議會議員問過警察局監視器問題？");
    assert.equal(result.filters.q, "警察局監視器");
    assert.deepEqual(result.records.map(row => row.id), [7]);
    result = await ask(env, "臺北市警察局質詢交通");
    assert.equal(result.filters.q, "警察局交通");
    assert.deepEqual(result.records, []);
  } finally { sqlite.close(); }
});
