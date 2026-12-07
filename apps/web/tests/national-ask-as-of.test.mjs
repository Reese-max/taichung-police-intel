import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

const records = [
  { id: 1, source_id: "a", fetched_at: "2026-03-01T00:00:00+00:00" },
  { id: 2, source_id: "b", fetched_at: "2026-02-01T00:00:00+00:00" },
];

test("answer uses the latest source sync day and its record IDs", () => {
  const answer = buildAskAnswer(records, { source_synced: { a: "2026-12-06" } });
  assert.equal(answer.as_of, "2026-12-06");
  assert.deepEqual(answer.sentences.at(-1), { text: "這些紀錄最近一次同步於 2026-12-06（資料截至日期）。", record_ids: [1] });
});

test("invalid sync maps preserve the original answer", () => {
  const baseline = buildAskAnswer(records);
  assert.equal(baseline.as_of, "2026-03-01");
  for (const source_synced of [undefined, "x", [], { a: "bad" }, { a: 5 }, Object.create({ a: "2026-12-06" })]) {
    assert.deepEqual(buildAskAnswer(records, { source_synced }), baseline);
  }
});

test("sync days remain aligned with records sharing an ID", () => {
  const duplicate = [{ id: 1, source_id: "a", fetched_at: "2026-03-01" }, { id: 1, source_id: "b", fetched_at: "2026-02-01" }];
  assert.deepEqual(buildAskAnswer(duplicate).sentences.at(-1).record_ids, [1]);
  assert.deepEqual(buildAskAnswer(duplicate, { source_synced: { a: "2026-12-06" } }).sentences.at(-1).record_ids, [1]);
});

async function askWithRuns(runs, sourceId = "s", lookupOverride) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.prepare("INSERT INTO sources VALUES (?, 'p', 'a', NULL, 'r', 'METADATA_ONLY', 'l', 'r', 'h', 't')").run(sourceId);
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, ?, 'bill', '臺中市', ?, '監視器設置', '2026-02-01', 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY')");
  insert.run(1, sourceId, "1");
  insert.run(2, sourceId, "2");
  const insertRun = sqlite.prepare("INSERT INTO runs (run_id, source_id, started_at, finished_at, status, fetched, changed, rows_written) VALUES (?, ?, ?, ?, ?, 0, 0, 0)");
  for (const [id, status, finished] of runs) insertRun.run(id, sourceId, finished, finished, status);
  const db = { prepare(sql) {
    if (lookupOverride && sql.includes("MAX(finished_at)")) return lookupOverride(sql);
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市議會監視器的提案" }),
    }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return await response.json();
  } finally { console.error = originalError; sqlite.close(); }
}

test("ask uses the latest OK run in Taipei time and ignores errors", async () => {
  const result = await askWithRuns([["ok", "OK", "2026-12-05T20:00:00+00:00"], ["error", "ERROR", "2026-12-06T20:00:00+00:00"]]);
  assert.equal(result.answer.as_of, "2026-12-06");
});

test("ask falls back to fetched_at without runs", async () => {
  assert.equal((await askWithRuns([])).answer.as_of, "2026-01-01");
});

test("ask queries empty string source IDs", async () => {
  assert.equal((await askWithRuns([["ok", "OK", "2026-12-05T20:00:00+00:00"]], "")).answer.as_of, "2026-12-06");
});

test("ask falls back if sync lookup fails or returns an invalid result", async () => {
  for (const result of [null, { success: false, results: [] }, { success: true, results: null }]) {
    const override = () => ({ bind: () => ({ all: async () => result }) });
    assert.equal((await askWithRuns([], "s", override)).answer.as_of, "2026-01-01");
  }
  assert.equal((await askWithRuns([], "s", () => { throw new Error("lookup failed"); })).answer.as_of, "2026-01-01");
});
