import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { BILL_REVIEW_DATES_PREFIX, BILL_REVIEW_DATES_NOTE, BILL_SESSION_DATES_NOTE, councilBillReviewDatesSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const buildDb = async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TXG','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TXG-QA','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, ?, ?, '臺中市', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "N-COUNCIL-TXG", "bill", "1", "詐騙防制自治條例草案", "第4屆 第8次 定期會 第99號", null, "https://example.org/1");
  insert.run(2, "N-COUNCIL-TXG", "bill", "2", "詐騙防制宣導計畫", "第4屆第8次定期會 第100號", null, "https://example.org/2");
  insert.run(70, "N-COUNCIL-TXG-QA", "council_qa", "70", "王明哲議員問警察局：路口監視器", "第4屆第8次定期會 市政總質詢", "2026-07-20", "https://example.org/70");
  insert.run(80, "N-COUNCIL-TXG-QA", "council_qa", "80", "王明哲議員問警察局：路口監視器", "第4屆第8次定期會 業務質詢", "2026-07-28", "https://example.org/80");
  insert.run(90, "N-COUNCIL-TXG-QA", "council_qa", "90", "王明哲議員問警察局：路口監視器", "第4屆第7次定期會 市政總質詢", "2026-03-01", "https://example.org/90");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  return { sqlite, db };
};

const makeEnv = db => ({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" });

test("national ask falls back to same-session council_qa dates for undated Taichung bills", async () => {
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"臺中市"}' } }] });
  console.error = () => {};
  const { sqlite, db } = await buildDb();
  try {
    const asked = await (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市議會有哪些詐騙防制議案？" }),
    }), makeEnv(db))).json();
    assert.equal(asked.parser.kind, "llm");

    const reviewSentences = asked.answer.sentences.filter(sentence => sentence.text.startsWith(BILL_REVIEW_DATES_PREFIX));
    assert.equal(reviewSentences.length, 1);
    const reviewDates = reviewSentences[0];
    assert.ok(reviewDates.text.includes("2026-07-20 至 2026-07-28"));
    assert.ok(reviewDates.text.includes(BILL_SESSION_DATES_NOTE));
    assert.ok(reviewDates.text.includes("未見"));
    assert.ok(!reviewDates.text.includes("2026-03-01"));
    for (const id of [1, 2, 70, 80]) assert.ok(reviewDates.record_ids.includes(id), `expected record ${id} cited`);
    assert.ok(!reviewDates.record_ids.includes(90));

    const ids = asked.records.map(row => row.id);
    assert.ok(ids.includes(70) && ids.includes(80));

    const cited = new Set(ids);
    for (const sentence of asked.answer.sentences) {
      for (const id of sentence.record_ids) assert.ok(cited.has(id), `sentence cites missing record ${id}`);
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    sqlite.close();
  }
});

test("councilBillReviewDatesSentence switches note text only when fallback is true", () => {
  const target = { session: "第4屆第8次定期會", record_ids: [1] };
  const rows = [{ day: "2026-07-20", id: 70 }];
  const primary = councilBillReviewDatesSentence(target, rows);
  assert.ok(primary.text.includes(BILL_REVIEW_DATES_NOTE));
  assert.ok(!primary.text.includes(BILL_SESSION_DATES_NOTE));
  assert.deepEqual(primary.record_ids, [1, 70]);
  const fallback = councilBillReviewDatesSentence(target, rows, { fallback: true });
  assert.ok(fallback.text.includes(BILL_SESSION_DATES_NOTE));
  assert.ok(!fallback.text.includes(BILL_REVIEW_DATES_NOTE));
  assert.deepEqual(fallback.record_ids, [1, 70]);
});
