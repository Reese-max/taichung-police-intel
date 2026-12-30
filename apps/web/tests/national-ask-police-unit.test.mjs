import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { precinctsFromQuestion, stripPoliceUnits } from "../../../workers/query-gateway/src/national-precinct.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

const base = "https://gateway.example";
const trafficQuestion = "臺中市議員問過交通警察大隊哪些問題？警察局怎麼答復？";
const ids = result => result.records.map(row => row.id);

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,authority,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, ?, '第4屆第8次定期會', ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "王大同議員問警察局：酒駕取締成效如何", "2026-03-01", "警察局交通警察大隊長", "持續加強酒駕取締", "王大同");
  insert.run(2, "臺中市", "2", "陳小美議員問警察局：交通號誌與違停取締", "2026-06-01", "警察局局長", "已請各分局加強", "陳小美");
  insert.run(3, "臺中市", "3", "李大華議員問警察局：交通大隊人力是否足夠", "2026-05-01", "警察局局長", "逐年補實", "李大華");
  insert.run(4, "臺中市", "4", "林美玉議員問警察局：詐騙車手查緝", "2026-07-01", "警察局刑事警察大隊林大隊長", "持續查緝", "林美玉");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request(base + "/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  return { sqlite, env, ask };
}

test("questions naming a police unit search only that unit", async () => {
  const { sqlite, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 交通警察大隊：酒駕題由大隊長署名答復（authority 命中），人力題標題寫「交通大隊」。
    let result = await ask(trafficQuestion);
    assert.deepEqual(new Set(ids(result)), new Set([1, 3]), JSON.stringify(result));
    assert.deepEqual(result.precincts, ["交通警察大隊"]);
    assert.equal(result.total, 2);
    assert.equal(result.total_capped, false);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("警察單位「交通警察大隊」")),
      JSON.stringify(result.answer.sentences));

    // 簡稱「刑大」還原成「刑事警察大隊」，命中 authority 署名。
    result = await ask("臺中市議員問過刑大哪些詐騙問題？");
    assert.deepEqual(ids(result), [4], JSON.stringify(result));
    assert.deepEqual(result.precincts, ["刑事警察大隊"]);

    // 查無該單位紀錄：明說並回報不限單位的筆數。
    result = await ask("臺中市議員問過婦幼隊哪些問題？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("婦幼警察隊") && sentence.text.includes("不限單位時另有 4 筆")),
      JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); }
});

test("Workers AI unit words are removed from q", async () => {
  const { sqlite, env, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    env.NATIONAL_ASK_ENABLED = "true";
    const content = JSON.stringify({ q: "交通警察大隊 酒駕", jurisdiction: "臺中市" });
    env.AI = { run: async () => Response.json({ choices: [{ message: { content } }] }) };
    const result = await ask(trafficQuestion);
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(ids(result), [1], JSON.stringify(result));
    assert.equal(result.filters.q, "酒駕");
  } finally { console.error = originalError; sqlite.close(); }
});

test("later pages keep the police unit condition", async () => {
  const { sqlite, env, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask(trafficQuestion);
    const data = validateAskResponse(result);
    assert.deepEqual(data.paging.precincts, ["交通警察大隊"]);
    const pageUrl = buildSearchUrl(base, { ...data.filters, ...data.paging }, data.next_cursor);
    const response = await worker.fetch(new Request(pageUrl), env);
    assert.equal(response.status, 200);
    const page = await response.json();
    assert.deepEqual(new Set(page.records.map(row => row.id)), new Set([1, 3]), JSON.stringify(page.records));
  } finally { console.error = originalError; sqlite.close(); }
});

test("police unit spellings parse and strip without touching 分局", () => {
  assert.deepEqual(precinctsFromQuestion("確保大家安全"), []);
  assert.deepEqual(precinctsFromQuestion("大甲分局和交通大隊"), ["大甲分局", "交通警察大隊"]);
  assert.equal(stripPoliceUnits("交通警察大隊長酒駕"), "酒駕");
  assert.equal(stripPoliceUnits("大甲分局"), "大甲分局");
});
