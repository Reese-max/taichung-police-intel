import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { plainCouncilTopic } from "../../../workers/query-gateway/src/national-topic-modifier.js";
import { chatQueryAdjustments } from "../lib/national-chat-adjustments.js";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,proposer,outcome,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺南市", String(row.id), row.title, row.proposer ?? null, row.outcome ?? null, row.date ?? "2026-03-01");
  return sqlite;
}
function wrapDb(sqlite) {
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}
async function ask(db, question, keyword, jurisdiction) {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: keyword, jurisdiction }) } }] });
  console.error = () => {};
  const env = { NATIONAL_DB: wrapDb(db), NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) }), env);
  assert.equal(response.status, 200);
  return response.json();
}
const originalFetch = globalThis.fetch, originalError = console.error;
test.afterEach(() => { globalThis.fetch = originalFetch; console.error = originalError; });

test("plainCouncilTopic strips modifier words around a single police topic", () => {
  for (const [q, topic] of [["反詐騙", "詐騙"], ["防制詐騙", "詐騙"], ["詐騙 防制", "詐騙"], ["毒品查緝", "毒品"], ["取締酒駕", "酒駕"], ["竊盜案件", "竊盜"]])
    assert.equal(plainCouncilTopic(q), topic, q);
  for (const q of [null, "", "詐騙", "毒品詐騙", "交通執法", "警察局", "監視器增設", "路口監視器", "警力不足", "少年犯罪", "校園毒品"])
    assert.equal(plainCouncilTopic(q), null, q);
});

const fraudRows = () => [
  { id: 1, title: "王大明議員問警察局：詐騙案件增加", proposer: "王大明", outcome: "警察局說明防制作為" },
  { id: 2, title: "李小華議員問警察局：詐欺車手提款", proposer: "李小華", outcome: "警察局說明查緝作為" },
  { id: 3, title: "陳美玲議員問警察局：反詐騙宣導成效", proposer: "陳美玲", outcome: "警察局說明宣導成效" },
  { id: 4, title: "陳美玲議員問警察局：路口監視器維護", proposer: "陳美玲", outcome: "警察局說明維護期程" },
  { id: 5, title: "臺中市議員問警察局：詐騙案件增加", proposer: "臺中議員", outcome: "警察局說明防制作為", jurisdiction: "臺中市" },
];

test("compound keywords search the whole topic and disclose the rewrite", async () => {
  const db = await seededDb(fraudRows());
  try {
    const question = "臺南市議會議員針對反詐騙提出過哪些質詢？";
    const sentence = "關鍵字「反詐騙」已改以主題「詐騙」查詢。";
    for (const keyword of ["反詐騙", "詐騙防制", "詐騙 防制", "詐騙"]) {
      const result = await ask(db, question, keyword, "臺南市");
      assert.equal(result.filters.q, "詐騙", keyword);
      assert.equal(result.total, 3, keyword);
      assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2, 3]), keyword);
      if (keyword === "反詐騙") {
        assert.equal(result.notice.split(sentence).length - 1, 1, result.notice);
        assert.ok(chatQueryAdjustments(result.notice).includes(sentence), result.notice);
      }
      if (keyword === "詐騙") assert.ok(!result.notice.includes("已改以主題"), result.notice);
    }
  } finally { db.close(); }
});

test("bill questions keep the compound keyword unchanged", async () => {
  const db = await seededDb([{ id: 1, kind: "bill", title: "加強詐騙防制" }]);
  try {
    const result = await ask(db, "臺南市議會有哪些詐騙防制議案？", "詐騙防制", "臺南市");
    assert.equal(result.filters.q, "詐騙防制");
  } finally { db.close(); }
});

test("topics outside the list keep the model keyword unchanged", async () => {
  const db = await seededDb([{ id: 1, title: "王大明議員問警察局：交通執法情形", proposer: "王大明", outcome: "警察局說明取締作為" }]);
  try {
    const result = await ask(db, "臺南市議員針對交通執法提出過哪些質詢？", "交通執法", "臺南市");
    assert.equal(result.filters.q, "交通執法");
  } finally { db.close(); }
});
