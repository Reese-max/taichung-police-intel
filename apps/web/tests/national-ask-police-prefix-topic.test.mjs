import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { policeBureauTopic } from "../../../workers/query-gateway/src/national-topic-modifier.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('詐騙'),('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome) VALUES (?,'s',?,?,?,?,?,?,?,'t','h','METADATA_ONLY',?,?)");
  insert.run(1, "council_qa", "桃園市", "1", "王小明議員問警察局：路口壅塞", "市政總質詢", "2021-10-20", "https://example.org/1", "王小明", "請警察局交通大隊說明");
  insert.run(2, "council_qa", "桃園市", "2", "李大華議員問警察局：交通違規取締", "市政總質詢", "2026-09-30", "https://example.org/2", "李大華", "本局持續加強取締");
  insert.run(3, "council_qa", "桃園市", "3", "陳小美議員問警察局：科技執法設置地點", "市政總質詢", "2025-10-08", "https://example.org/3", "陳小美", "本局依事故熱點評估");
  insert.run(4, "council_qa", "桃園市", "4", "林志強議員問警察局：毒品查緝", "市政總質詢", "2026-09-29", "https://example.org/4", "林志強", "本局持續查緝");
  insert.run(5, "council_qa", "臺中市", "5", "黃大文議員問警察局：交通疏導", "市政總質詢", "2026-10-01", "https://example.org/5", "黃大文", "本局持續疏導");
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

test("policeBureauTopic strips a leading police bureau word down to the topic", () => {
  for (const [input, expected] of [
    ["警察局交通", "交通"],
    ["警察局 交通", "交通"],
    ["警察局監視器", "監視器"],
    ["市政府警察局毒品", "毒品"],
    ["警方詐騙防制", "詐騙"],
    ["警察局對酒駕", "酒駕"],
  ]) assert.equal(policeBureauTopic(input), expected);
  for (const input of ["警察局", "警察局長", "警察局預算", "警察局治安", "警察局交通大隊", "警察局毒品詐騙", "交通", "交通警察局", "", null])
    assert.equal(policeBureauTopic(input), null);
});

test("a glued 警察局 keyword searches the stored police replies by topic", async () => {
  const { sqlite, env } = await setup();
  try {
    let result = await ask(env, "桃園市警察局當時怎麼答？", [{ question: "桃園市議會議員在市政總質詢問過警察局哪些交通問題？" }]);
    assert.deepEqual(result.records.map(row => row.id), [2, 3, 1]);
    assert.equal(result.filters.q, "交通");
    assert.equal(result.filters.jurisdiction, "桃園市");
    assert.ok(result.notice.includes("關鍵字「警察局交通」已改以主題「交通」查詢。"));
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("本局持續加強取締")));

    result = await ask(env, "桃園市議會議員在市政總質詢問過警察局哪些交通問題？");
    assert.deepEqual(result.records.map(row => row.id), [2, 3, 1]);

    result = await ask(env, "桃園市議會議員在市政總質詢問過警察局哪些毒品問題？");
    assert.deepEqual(result.records.map(row => row.id), [4]);

    result = await ask(env, "桃園市議會 2020 年問過警察局哪些交通問題？");
    assert.deepEqual(result.records, []);
  } finally { sqlite.close(); }
});
