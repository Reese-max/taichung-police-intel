import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { rulesFiltersWithPeriod } from "../../../workers/query-gateway/src/national-ask.js";
import { councilTopicTerms, mainCouncilTopic } from "../../../workers/query-gateway/src/national-topic-terms.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('詐騙'),('酒駕'),('交通')");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome) VALUES (?,'s','council_qa','臺中市',?,?,?,?,'u','t','h','METADATA_ONLY',?,?)");
  insert.run(1, "1", "林大同議員問警察局：路口交通壅塞", "市政總質詢", back(60), "林大同", "本局加強疏導");
  insert.run(2, "2", "林大同議員問警察局：毒品查緝", "業務質詢", back(50), "林大同", "持續查緝");
  insert.run(3, "3", "陳小美議員問警察局：車禍處理", "業務質詢", back(40), "陳小美", "加強處理");
  insert.run(4, "4", "陳小美議員問警察局：酒駕勤務", "業務質詢", back(30), "陳小美", "加強取締");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, env: { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" } };
}

async function ask(env, question) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  assert.equal(response.status, 200);
  return response.json();
}

test("councilTopicTerms scans left to right with longest match", () => {
  assert.deepEqual(councilTopicTerms("交通事故"), ["交通事故"]);
  assert.deepEqual(councilTopicTerms("交通執法"), ["交通"]);
  assert.deepEqual(councilTopicTerms("酒駕與毒品及監視器"), ["酒駕", "毒品", "監視器"]);
  assert.deepEqual(councilTopicTerms("警察局"), []);
  assert.deepEqual(councilTopicTerms(""), []);
  assert.deepEqual(councilTopicTerms(undefined), []);
});

test("mainCouncilTopic picks the longest term, earliest on a tie", () => {
  assert.equal(mainCouncilTopic("毒品與交通事故"), "交通事故");
  assert.equal(mainCouncilTopic("毒品與酒駕"), "毒品");
  assert.equal(mainCouncilTopic("警察局"), null);
});

test("rules filters prefer the council topic over leading function words", () => {
  let filters = rulesFiltersWithPeriod("我在整理新北市酒駕勤務的備詢資料，議員近兩年問過哪些執法問題，警察局各怎麼回？請附原始紀錄。", "2026-12-29");
  assert.equal(filters.q, "酒駕");
  assert.equal(filters.jurisdiction, "新北市");
  assert.ok(filters.from);
  assert.ok(filters.to);

  filters = rulesFiltersWithPeriod("林大同議員近兩年在臺中市議會，針對交通執法問過警察局哪些事？請按日期整理，讓我能回頭查原紀錄。", "2026-12-29");
  assert.equal(filters.q, "交通");
  assert.equal(filters.jurisdiction, "臺中市");
  assert.ok(filters.from);
  assert.ok(filters.to);

  filters = rulesFiltersWithPeriod("我剛接手業務，想知道高雄市議會議員這幾年針對派出所整建向警察局問過什麼，請整理成表格。", "2026-12-29");
  assert.equal(filters.q, "派出所");

  filters = rulesFiltersWithPeriod("臺中市議會監視器提案", "2026-12-29");
  assert.equal(filters.q, "監視器");
});

test("named-councilor question searches the police topic it names", async () => {
  const { sqlite, env } = await setup();
  try {
    const result = await ask(env, "林大同議員近兩年在臺中市議會，針對交通執法問過警察局哪些事？請按日期整理，讓我能回頭查原紀錄。");
    assert.equal(result.filters.q, "交通");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.filters.proposer === "林大同" || result.records[0].proposer === "林大同");
  } finally { sqlite.close(); }
});

test("council question without a name searches the police topic it names", async () => {
  const { sqlite, env } = await setup();
  try {
    const result = await ask(env, "請幫我整理臺中市議會議員近兩年針對酒駕勤務問過警察局哪些事情，我要準備備詢資料。");
    assert.equal(result.filters.q, "酒駕");
    assert.deepEqual(result.records.map(row => row.id), [4]);
  } finally { sqlite.close(); }
});
