import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilorNotFoundSentence } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("councilorNotFoundSentence states the named councilor is missing", () => {
  assert.deepEqual(councilorNotFoundSentence("王小明", [{ id: 1, proposer: "李大華" }]), {
    text: "查不到列名「王小明」議員的紀錄；以下列出的是其他符合條件的紀錄，不是王小明議員的質詢或提案。可確認議員姓名與所屬議會是否正確，或改用議題關鍵字（例如酒駕、詐騙）再問一次。",
    record_ids: [],
  });
});

test("councilorNotFoundSentence stays silent when the councilor or records do not apply", () => {
  assert.equal(councilorNotFoundSentence("王小明", [{ id: 1, proposer: "王小明、李大華" }]), null);
  assert.equal(councilorNotFoundSentence("王小明", []), null);
  assert.equal(councilorNotFoundSentence("王小明", "records"), null);
  assert.equal(councilorNotFoundSentence(null, [{ id: 1, proposer: "李大華" }]), null);
  assert.equal(councilorNotFoundSentence("", [{ id: 1, proposer: "李大華" }]), null);
  assert.equal(councilorNotFoundSentence("  ", [{ id: 1, proposer: "李大華" }]), null);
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

test("ask retains the not-found note after the cited lead when the named councilor has no record", async () => {
  const json = await ask("臺中市王小明議員監視器", [
    { title: "王小明監視器設置案", proposer: "李大華" },
    { title: "王小明監視器設置案", proposer: "李大華" },
  ]);
  assert.ok(json.records.length > 0);
  assert.ok(json.answer.sentences[0].record_ids.length > 0);
  const note = json.answer.sentences.find(sentence => sentence.text.startsWith("查不到列名「王小明」議員的紀錄"));
  assert.deepEqual(note?.record_ids, []);
});

test("ask adds no not-found note when the named councilor proposed the records", async () => {
  const json = await ask("臺中市王小明議員監視器", [
    { title: "王小明監視器設置案", proposer: "王小明" },
    { title: "王小明監視器設置案", proposer: "王小明" },
  ]);
  assert.ok(json.records.length > 0);
  assert.ok(!json.answer.sentences.some(sentence => sentence.text.includes("查不到列名「王小明」議員的紀錄")));
});
