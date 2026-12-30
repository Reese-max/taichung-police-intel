import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

test("every starter finds records in a national database", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  const rows = [
    ['council_qa', '臺中市', '警察局交通執法'], ['council_qa', '桃園市', '警察局詐騙'],
    ['council_qa', '臺北市', '警察局治安'], ['council_qa', '新北市', '警察局交通'],
    ['ly_bill', '立法院', '警察職權'], ['tender', '全國', '警察局監視器'],
    ['stats_bulletin', '全國', '警政統計'], ['fraud_statistic', '全國', '詐騙統計'],
    ['police_press_release', '全國', '治安新聞'], ['dataset', '全國', '交通資料'],
    ['council_qa', '臺中市', '警察局治安'], ['council_qa', '桃園市', '警察局交通'],
    ['council_qa', '臺北市', '警察局詐騙'], ['council_qa', '新北市', '警察局監視器'],
    ['ly_bill', '立法院', '警察職權修法'], ['tender', '全國', '警察局監視器維護'],
    ['stats_bulletin', '全國', '交通統計'], ['fraud_statistic', '全國', '詐騙案件統計'],
    ['police_press_release', '全國', '交通執法'], ['dataset', '全國', '治安資料'],
    ['police_law_order', '全國', '修正警察人員陞遷辦法'],
    ['constitutional_judgment', '全國', '警察職權行使法案'],
  ];
  rows.forEach(([kind, jurisdiction, title], i) => insert.run(i + 1, kind, jurisdiction, String(i + 1), title, `https://example.org/${i + 1}`));
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "false" };
  try {
    for (const { label, question } of CHAT_STARTER_QUESTIONS) {
      const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
      }), env);
      const result = await response.json();
      assert.ok(result.records?.length > 0, `${label}: ${JSON.stringify(result.filters)}`);
    }
  } finally { sqlite.close(); }
});

test("compound topic keywords are searched as their plain police topic", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '桃園市', ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "詐騙質詢", "https://example.org/1");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const question = "桃園市政府警察局在市政總質詢怎麼答復詐騙問題？";
  const ask = async () => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"桃園市"}' } }] });
  try {
    let result = await ask();
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.match(result.notice, /已改以主題「詐騙」查詢/);
    for (const item of chatFollowUpSuggestions(question, result)) assert.doesNotMatch(item.question, /怎麼答復|詐騙防制/);
    for (const item of chatEmptyRetrySuggestions(question, { ...result, records: [] })) assert.match(item.question, /詐騙/);
    insert.run(2, "2", "詐騙防制", "https://example.org/2");
    result = await ask();
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records.map(row => row.id), [2, 1]);
    assert.doesNotMatch(result.notice, /單一詞/);
    env.NATIONAL_ASK_ENABLED = "false";
    result = await ask();
    assert.equal(result.filters.q, "詐騙");
    assert.ok(result.filters.q.length <= 6);
    assert.doesNotMatch(result.filters.q, /怎麼|答復|問題/);
    const longQuestion = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "桃園市警察機關近期詐騙防制情形" }),
    }), env);
    const longResult = await longQuestion.json();
    assert.ok(!longResult.filters.q || longResult.filters.q.length <= 6);
    // 非問句的長短語也要收成六個字以內（年度＋單一主題詞的情況）
    const cappedQuestion = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "桃園市114年度預算執行情形" }),
    }), env);
    const cappedResult = await cappedQuestion.json();
    assert.equal(cappedResult.filters.q, "預算");
    assert.ok(cappedResult.filters.q.length <= 6);
    const noTopic = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "桃園市政府警察局怎麼答復問題？" }),
    }), env);
    const noTopicResult = await noTopic.json();
    assert.equal(noTopicResult.filters.jurisdiction, "桃園市");
    assert.equal(noTopicResult.filters.q, undefined);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});
