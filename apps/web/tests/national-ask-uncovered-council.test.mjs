import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredCouncilSentence } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredCouncilSentence names the non-six-city council", () => {
  assert.deepEqual(uncoveredCouncilSentence("新竹縣議會酒駕"), {
    text: "本站議會資料目前只收錄六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）議會；「新竹縣議會」的議員質詢、提案與答復尚未收錄，以下若有紀錄，是採購或其他來源，不是該議會的質詢或提案。",
    record_ids: [],
  });
});

test("uncoveredCouncilSentence keeps the matched wording with 台 normalized to 臺", () => {
  assert.ok(uncoveredCouncilSentence("台東縣議員問過什麼").text.includes("「臺東縣議員」"));
  assert.ok(uncoveredCouncilSentence("基隆議會監視器").text.includes("「基隆議會」"));
});

test("uncoveredCouncilSentence stays silent for six-city, cross-council, or non-council questions", () => {
  assert.equal(uncoveredCouncilSentence("臺中市議會監視器"), null);
  assert.equal(uncoveredCouncilSentence("高雄市議員酒駕"), null);
  assert.equal(uncoveredCouncilSentence("各縣市議會詐騙"), null);
  assert.equal(uncoveredCouncilSentence("新竹縣採購案"), null);
  assert.equal(uncoveredCouncilSentence(null), null);
  assert.equal(uncoveredCouncilSentence(42), null);
});

async function ask(question, rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'bill', '臺中市', ?, ?, '2026-02-01', 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY', ?)");
  rows.forEach((row, index) => insert.run(index + 1, String(index + 1), row.title, row.proposer));
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return await response.json();
  } finally { console.error = originalError; sqlite.close(); }
}

test("ask opens with the six-city coverage note for a non-six-city council question", async () => {
  const json = await ask("新竹縣議會酒駕", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.ok(json.answer.sentences[0].text.startsWith("本站議會資料目前只收錄六都"));
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});

test("ask adds no six-city coverage note for a six-city council question", async () => {
  const json = await ask("臺中市議會監視器", [
    { title: "監視器設置案", proposer: "李大華" },
  ]);
  assert.ok(!json.answer.sentences.some(sentence => sentence.text.includes("本站議會資料目前只收錄六都")));
});
