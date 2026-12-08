import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { BILL_REVIEW_DATES_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

const buildDb = async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TXG','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TXG-QA','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, ?, ?, '臺中市', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "N-COUNCIL-TXG", "bill", "1", "詐騙防制自治條例草案", "第4屆 第8次 定期會 第99號", null, "https://example.org/1");
  insert.run(2, "N-COUNCIL-TXG", "bill", "2", "詐騙防制宣導計畫", "第4屆第8次定期會 第100號", null, "https://example.org/2");
  insert.run(50, "N-COUNCIL-TXG-QA", "council_qa", "50", "王明哲議員問警察局：路口監視器", "第4屆第8次定期會 各委員會審查議案", "2026-08-03", "https://example.org/50");
  insert.run(60, "N-COUNCIL-TXG-QA", "council_qa", "60", "王明哲議員問警察局：路口監視器", "第4屆第8次定期會 各委員會審查議案", "2026-08-06", "https://example.org/60");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  return { sqlite, db };
};

const makeEnv = db => ({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" });

test("national ask returns the review-session records cited by the Taichung bill review-dates sentence", async () => {
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"臺中市"}' } }] });
  console.error = () => {};
  const { sqlite, db } = await buildDb();
  try {
    const asked = await (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市議會有哪些詐騙防制議案？" }),
    }), makeEnv(db))).json();
    assert.equal(asked.parser.kind, "llm");

    const reviewDates = asked.answer.sentences.find(sentence => sentence.text.startsWith(BILL_REVIEW_DATES_PREFIX));
    assert.ok(reviewDates, "expected a bill review-dates sentence");
    assert.ok(reviewDates.record_ids.includes(50) && reviewDates.record_ids.includes(60));

    const ids = asked.records.map(row => row.id);
    for (const id of [1, 2, 50, 60]) assert.ok(ids.includes(id), `expected record ${id} in response records`);
    assert.ok(ids.indexOf(50) > ids.indexOf(1) && ids.indexOf(50) > ids.indexOf(2));
    assert.ok(ids.indexOf(60) > ids.indexOf(1) && ids.indexOf(60) > ids.indexOf(2));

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
