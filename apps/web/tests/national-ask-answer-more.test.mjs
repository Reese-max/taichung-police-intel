import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "臺中市" }];

test("buildAskAnswer says there are more results when the first page has no total", () => {
  assert.deepEqual(buildAskAnswer(records, { has_more: true }).sentences[0], {
    text: "本頁列出 2 筆符合條件的紀錄，另有更多結果可載入，總數未計算。", record_ids: [1, 2],
  });
});

test("buildAskAnswer prefers a known total over has_more", () => {
  const answer = buildAskAnswer(records, { total: 42, total_capped: false, has_more: true });
  assert.equal(answer.sentences[0].text, "共找到 42 筆符合條件的紀錄，本頁列出 2 筆。");
});

test("buildAskAnswer keeps the plain first sentence without has_more", () => {
  assert.equal(buildAskAnswer(records, { has_more: false }).sentences[0].text, "本頁列出 2 筆符合條件的紀錄。");
  assert.equal(buildAskAnswer(records).sentences[0].text, "本頁列出 2 筆符合條件的紀錄。");
});

test("national ask answer reports the capped total for a short keyword filtered by jurisdiction", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 25; i++) {
    insert.run(i, String(i), `警察第${i}案`, `2026-01-${String(i).padStart(2, "0")}`, `https://example.org/${i}`);
  }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市警察" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.total, 25);
    assert.equal(json.total_capped, false);
    assert.equal(typeof json.next_cursor, "string");
    assert.equal(json.records.length, 20);
    assert.ok(json.answer.sentences.some(sentence => sentence.text === "共找到 25 筆符合條件的紀錄，本頁列出 20 筆。"));
  } finally { console.error = originalError; sqlite.close(); }
});
