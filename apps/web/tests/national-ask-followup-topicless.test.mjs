import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory keeps the previous topic for topic-less follow-ups", () => {
  assert.equal(standaloneFromHistory("本局怎麼答？", ["臺中市詐騙質詢"]), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("警方如何回應？", ["臺中市詐騙質詢"]), "臺中市詐騙質詢");
  // 答方詞觸發警政過濾（警察相關、警政議題…）仍是指稱答方，不是新主題
  assert.equal(standaloneFromHistory("警察相關如何回應？", ["臺中市詐騙質詢"]), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("警政議題怎麼說？", ["臺中市詐騙質詢"]), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("高雄市本局怎麼答？", ["臺中市詐騙質詢"]), "高雄市詐騙質詢");
  assert.equal(standaloneFromHistory("那交通呢？", ["臺中市詐騙質詢"]), "臺中市交通質詢");
  assert.equal(standaloneFromHistory("那治安呢？", ["臺中市詐騙質詢"]), "臺中市治安質詢");
  assert.equal(standaloneFromHistory("交通", ["臺中市詐騙質詢"]), "交通");
});

test("national ask answers topic-less follow-ups from the previous turn's records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,proposer,outcome,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, '第4屆第5次定期會 業務質詢', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "王明哲議員問警察局：詐騙案件增加", "2026-06-01", "王明哲", "本局將加強宣導與查緝", "https://example.org/1");
  insert.run(2, "2", "李大華議員問警察局：詐騙宣導成效", "2026-05-20", "李大華", "本局已成立專案小組", "https://example.org/2");
  insert.run(3, "3", "陳小美議員問警察局：交通違規取締", "2026-06-10", "陳小美", "本局將於年底前完成", "https://example.org/3");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "false" };
  const post = body => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), env);
  const originalError = console.error;
  console.error = () => {};
  try {
    const first = await post({ question: "臺中市詐騙質詢" });
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.deepEqual(firstBody.records.map(record => record.id).sort(), [1, 2]);

    const followup = await post({ question: "本局怎麼答？", history: [{ question: "臺中市詐騙質詢" }] });
    assert.equal(followup.status, 200);
    const body = await followup.json();
    assert.equal(body.standalone_question, "臺中市詐騙質詢；本局怎麼答？");
    assert.equal(body.filters.jurisdiction, "臺中市");
    assert.equal(body.filters.q, "詐騙");
    assert.deepEqual(body.records.map(record => record.id).sort(), [1, 2]);
    const replies = body.answer.sentences.find(sentence => sentence.text.startsWith("質詢問答"));
    assert.ok(replies, "expected a council Q&A sentence listing the police replies");
    assert.deepEqual([...replies.record_ids].sort(), [1, 2]);
    assert.ok(replies.text.includes("本局將加強宣導與查緝") && replies.text.includes("本局已成立專案小組"));

    const answerer = await post({ question: "警察相關如何回應？", history: [{ question: "臺中市詐騙質詢" }] });
    assert.equal(answerer.status, 200);
    const answererBody = await answerer.json();
    assert.equal(answererBody.filters.q, "詐騙");
    assert.deepEqual(answererBody.records.map(record => record.id).sort(), [1, 2]);

    const newTopic = await post({ question: "那交通呢？", history: [{ question: "臺中市詐騙質詢" }] });
    assert.equal(newTopic.status, 200);
    const topicBody = await newTopic.json();
    assert.equal(topicBody.standalone_question, "臺中市交通質詢");
    assert.equal(topicBody.filters.q, "交通");
    assert.deepEqual(topicBody.records.map(record => record.id), [3]);
  } finally { console.error = originalError; sqlite.close(); }
});
