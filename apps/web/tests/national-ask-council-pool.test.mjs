import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { usesCouncilPool, applyCouncilPool } from "../../../workers/query-gateway/src/national-council-pool.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const RANK_QUESTION = "臺中市議會哪些議員最常質詢詐騙？";
const FORECAST_QUESTION = "臺中市議會下個會期最可能被追問的警政議題是什麼？";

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

function wrapDb(sqlite, { failOnRecordsAll } = {}) {
  let allCalls = 0;
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const counted = /FROM records\b/.test(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => {
        if (counted) {
          allCalls += 1;
          if (allCalls === failOnRecordsAll) throw new Error("store down");
        }
        return { success: true, results: statement.all(...values) };
      } });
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
  const rows = [];
  for (let i = 0; i < 40; i++) {
    rows.push({ id: i + 1, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2025-01-01", i), proposer: "陳志強" });
  }
  for (let i = 0; i < 20; i++) {
    rows.push({ id: 41 + i, title: "林小美議員問警察局：詐騙與酒駕取締", event_date: dayAfter("2026-05-01", i), proposer: "林小美" });
  }
  return rows;
}

test("national ask council pool ranks councilors over up to 1,020 records", async (t) => {
  await t.test("ranking covers 60 records and reports the query scope", async () => {
    const sqlite = await seededDb(councilQaRows());
    try {
      const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.indexOf("陳志強") < first.text.indexOf("林小美"));
      assert.ok(first.text.indexOf("陳志強（40 筆") < first.text.indexOf("林小美（20 筆"));
      assert.ok(first.text.includes("本次查詢 60 筆"));
      assert.ok(!first.text.includes("本頁"));
      const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上統計本次查詢 60 筆紀錄"));
      assert.ok(scope !== undefined);
      assert.ok(!scope.text.includes("更早的紀錄未計入"));
    } finally { sqlite.close(); }
  });

  await t.test("every cited id resolves and the first page is unchanged", async () => {
    const sqlite = await seededDb(councilQaRows());
    try {
      const { result } = await ask(RANK_QUESTION, wrapDb(sqlite));
      const ids = result.records.map(row => row.id);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(result.records.length <= 48);
      const expected = [...result.records].sort((a, b) => (b.event_date ?? "").localeCompare(a.event_date ?? "") || b.id - a.id).slice(0, 20).map(row => row.id);
      assert.deepEqual(ids.slice(0, 20), expected);
      const present = new Set(ids);
      for (const sentence of result.answer.sentences) {
        for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
      }
    } finally { sqlite.close(); }
  });

  await t.test("with 1,100 matching rows the pool stops at 1,020 and says so", async () => {
    const rows = [];
    for (let i = 0; i < 1100; i++) {
      rows.push({ id: i + 1, title: "陳志強議員問警察局：詐騙車手", event_date: dayAfter("2020-01-01", i), proposer: "陳志強" });
    }
    const sqlite = await seededDb(rows);
    try {
      const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      const scope = result.answer.sentences.find(sentence => sentence.text.startsWith("以上統計本次查詢 1020 筆紀錄"));
      assert.ok(scope !== undefined);
      assert.ok(scope.text.includes("更早的紀錄未計入"));
    } finally { sqlite.close(); }
  });

  await t.test("with only 15 matching rows nothing mentions the query pool", async () => {
    const rows = councilQaRows().slice(0, 15);
    const sqlite = await seededDb(rows);
    try {
      const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite));
      assert.equal(status, 200);
      for (const sentence of result.answer.sentences) assert.ok(!sentence.text.includes("本次查詢"));
    } finally { sqlite.close(); }
  });

  await t.test("a failed extra page keeps the first-page ranking and still answers", async () => {
    const sqlite = await seededDb(councilQaRows());
    try {
      const { status, result } = await ask(RANK_QUESTION, wrapDb(sqlite, { failOnRecordsAll: 2 }));
      assert.equal(status, 200);
      const first = result.answer.sentences[0];
      assert.ok(first.text.startsWith("依本頁 20 筆質詢紀錄"));
      assert.ok(first.text.includes("林小美"));
    } finally { sqlite.close(); }
  });
});

test("usesCouncilPool only accepts the three single-council ranking intents", () => {
  assert.equal(usesCouncilPool(RANK_QUESTION), true);
  assert.equal(usesCouncilPool(FORECAST_QUESTION), true);
  assert.equal(usesCouncilPool("哪些議員問過詐騙？警察局怎麼答？"), false);
  assert.equal(usesCouncilPool(null), false);
});

test("applyCouncilPool ranks the pooled topics and keeps a citation for each", () => {
  const pool = [];
  for (let i = 0; i < 20; i++) {
    pool.push({ id: 41 + i, kind: "council_qa", title: "陳大同議員問警察局：酒駕取締", proposer: "陳大同", event_date: dayAfter("2026-05-01", i) });
  }
  for (let i = 0; i < 40; i++) {
    pool.push({ id: 1 + i, kind: "council_qa", title: "陳大同議員問警察局：詐騙車手", proposer: "陳大同", event_date: dayAfter("2025-01-01", i) });
  }
  const { sentences } = applyCouncilPool([], [], pool, FORECAST_QUESTION, { more: false });
  const lead = sentences[0];
  assert.ok(lead.text.indexOf("詐騙") < lead.text.indexOf("酒駕"));
  const cited = new Set(lead.record_ids);
  const fraudIds = pool.filter(record => record.title.includes("詐騙")).map(record => record.id);
  const duiIds = pool.filter(record => record.title.includes("酒駕")).map(record => record.id);
  assert.ok(fraudIds.some(id => cited.has(id)));
  assert.ok(duiIds.some(id => cited.has(id)));
});
