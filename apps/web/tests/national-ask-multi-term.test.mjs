import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { askedCouncilTerms } from "../../../workers/query-gateway/src/national-council-terms.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const QUESTION = "臺中市議會第三屆和第四屆，哪些議員最常質詢詐騙？請分屆排名";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null);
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

async function ask(question, db) {
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

function councilQaRows() {
  const rows = [
    { id: 1, title: "陳志強議員問警察局：詐騙車手", event_date: "2022-09-01", proposer: "陳志強" },
    { id: 2, title: "陳志強議員問警察局：詐騙車手", event_date: "2022-09-02", proposer: "陳志強" },
    { id: 3, title: "王大明議員問警察局：詐騙車手", event_date: "2022-09-03", proposer: "王大明" },
  ];
  for (let i = 0; i < 30; i++) {
    rows.push({ id: 11 + i, title: "林小美議員問警察局：詐騙車手", event_date: dayAfter("2026-04-01", i), proposer: "林小美" });
  }
  return rows;
}

test("askedCouncilTerms parses every named form and rejects year or unsupported city", () => {
  const terms34 = [
    { term: 3, from: "2018-12-25", to: "2022-12-24" },
    { term: 4, from: "2022-12-25", to: "2026-12-24" },
  ];
  assert.deepEqual(askedCouncilTerms("臺中市議會第三屆和第四屆", "臺中市", "2026-12-30"), terms34);
  assert.deepEqual(askedCouncilTerms("臺中市議會第三、四屆", "臺中市", "2026-12-30"), terms34);
  assert.deepEqual(askedCouncilTerms("臺中市議會第2屆到第4屆", "臺中市", "2026-12-30"), [
    { term: 2, from: "2014-12-25", to: "2018-12-24" }, ...terms34]);
  assert.deepEqual(askedCouncilTerms("臺中市議會第3屆和本屆", "臺中市", "2026-12-07"), [
    { term: 3, from: "2018-12-25", to: "2022-12-24" },
    { term: 4, from: "2022-12-25", to: "2026-12-07" }]);
  assert.deepEqual(askedCouncilTerms("這兩屆", "臺中市", "2026-12-30"), [
    { term: 4, from: "2022-12-25", to: "2026-12-24" },
    { term: 5, from: "2026-12-25", to: "2026-12-30" }]);
  assert.deepEqual(askedCouncilTerms("第4屆第8次定期會", "臺中市", "2026-12-30"), []);
  assert.deepEqual(askedCouncilTerms("2025年第3屆和第4屆", "臺中市", "2026-12-30"), []);
  assert.deepEqual(askedCouncilTerms("基隆市第三屆和第四屆", "基隆市", "2026-12-30"), []);
});

test("national ask answers each named council term with its own councilor ranking", async (t) => {
  await t.test("two terms get separate counts, rankings and cited records", async () => {
    const sqlite = await seededDb(councilQaRows());
    try {
      const { status, result } = await ask(QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      assert.equal(result.filters.from, "2018-12-25");
      assert.equal(result.filters.to, "2026-12-24");
      const first = result.answer.sentences[0];
      assert.ok(first.text.startsWith("第3屆（2018-12-25 至 2022-12-24）本站查到 3 筆"), first.text);
      assert.ok(first.text.indexOf("陳志強") > -1 && first.text.indexOf("陳志強") < first.text.indexOf("王大明"));
      assert.ok(!first.text.includes("林小美"));
      const second = result.answer.sentences[1];
      assert.ok(second.text.startsWith("第4屆（2022-12-25 至 2026-12-24）本站查到 30 筆"), second.text);
      assert.ok(second.text.includes("林小美"));
      assert.ok(!second.text.includes("陳志強"));
      const present = new Set(result.records.map(row => row.id));
      for (const sentence of result.answer.sentences) {
        for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
      }
    } finally { sqlite.close(); }
  });

  await t.test("a term without records says so while the other still ranks", async () => {
    const sqlite = await seededDb(councilQaRows().filter(row => row.event_date >= "2026-01-01"));
    try {
      const { status, result } = await ask(QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.includes("第3屆"), first.text);
      assert.ok(first.text.includes("查不到符合條件的質詢紀錄"), first.text);
      const second = result.answer.sentences[1];
      assert.ok(second.text.startsWith("第4屆（2022-12-25 至 2026-12-24）"), second.text);
      assert.ok(second.text.includes("林小美"));
    } finally { sqlite.close(); }
  });

  await t.test("a question naming only one term keeps today's answer", async () => {
    const sqlite = await seededDb(councilQaRows());
    try {
      const { status, result } = await ask("臺中市議會第四屆哪些議員最常質詢詐騙？", wrapDb(sqlite));
      assert.equal(status, 200);
      for (const sentence of result.answer.sentences) {
        assert.ok(!sentence.text.startsWith("第4屆（"), sentence.text);
      }
    } finally { sqlite.close(); }
  });
});
