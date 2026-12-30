import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { newTermStatus } from "../../../workers/query-gateway/src/national-council-terms.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const NOW = Date.parse("2026-12-30T04:00:00Z");
const DAY = "2026-12-30";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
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

async function ask(question, db, env = {}, history = []) {
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }),
  }), { NATIONAL_DB: db, ...env });
  return { status: response.status, result: await response.json() };
}

const TPE_QA_13 = { id: 21, jurisdiction: "臺北市", title: "王小明議員問警察局：詐騙防制", event_date: "2021-05-10", proposer: "王小明", outcome: "已成立打詐專責隊，持續追蹤辦理", authority: "臺北市政府警察局", case_number: "書面質詢 第13屆第5次定期大會" };
const TPE_QA_14 = { id: 22, jurisdiction: "臺北市", title: "林小美議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "林小美", outcome: "持續加強宣導與查緝", authority: "臺北市政府警察局", case_number: "書面質詢 第14屆第5次定期大會" };
const TPE_CATALOG_15 = { id: 23, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "陳大同議員書面質詢：詐騙防制", event_date: "2026-12-28", proposer: "陳大同", case_number: "書面質詢 第15屆第1次定期大會" };
const TPE_QA_15 = { id: 24, jurisdiction: "臺北市", title: "陳大同議員問警察局：詐騙防制", event_date: "2026-12-28", proposer: "陳大同", outcome: "持續滾動檢討", authority: "臺北市政府警察局", case_number: "書面質詢 第15屆第1次定期大會" };

function taipeiSeed() {
  return [TPE_QA_13, TPE_QA_14, TPE_CATALOG_15];
}

test("catalog-only rows in the new term still count 本屆/這兩屆 back to the last term with replies", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(taipeiSeed());
  sqlite.exec("INSERT INTO police_records(record_id) VALUES (21), (22)");
  try {
    const { status, result } = await ask("臺北市警察局對詐騙的質詢，這兩屆的答復有什麼變化？", wrapDb(sqlite));
    assert.equal(status, 200);
    assert.equal(result.filters.from, "2018-12-25", JSON.stringify(result.filters));
    assert.equal(result.filters.to, "2026-12-24", JSON.stringify(result.filters));
    const sentences = result.answer.sentences.map(sentence => sentence.text ?? "");
    const term13 = result.answer.sentences.find(sentence => sentence.text?.startsWith("第13屆（2018-12-25 至 2022-12-24）"));
    assert.ok(term13, JSON.stringify(sentences));
    assert.ok(term13.record_ids.includes(21), JSON.stringify(term13));
    const term14 = result.answer.sentences.find(sentence => sentence.text?.startsWith("第14屆（2022-12-25 至 2026-12-24）"));
    assert.ok(term14, JSON.stringify(sentences));
    assert.ok(term14.record_ids.includes(22), JSON.stringify(term14));
    assert.ok(!sentences.some(text => text.startsWith("第15屆（")), JSON.stringify(sentences));
    assert.ok(sentences.some(text => text.includes("第15屆自 2026-12-25 開始") && text.includes("只有 1 筆質詢目錄")), JSON.stringify(sentences));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("「最近兩屆」 with only a catalog row in the new term still pins back", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(taipeiSeed());
  sqlite.exec("INSERT INTO police_records(record_id) VALUES (21), (22)");
  try {
    const { result } = await ask("請幫我比較臺北市議會最近兩屆的警政質詢，警察局各屆主要怎麼答？", wrapDb(sqlite));
    const sentences = result.answer.sentences.map(sentence => sentence.text ?? "");
    assert.ok(sentences.some(text => text.includes("第15屆自 2026-12-25 開始")), JSON.stringify(sentences));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("a council_qa row in the new term stops the rewrite", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb([...taipeiSeed(), TPE_QA_15]);
  sqlite.exec("INSERT INTO police_records(record_id) VALUES (21), (22), (24)");
  try {
    const { result } = await ask("臺北市警察局對詐騙的質詢，這兩屆的答復有什麼變化？", wrapDb(sqlite));
    assert.equal(result.filters.from, "2022-12-25", JSON.stringify(result.filters));
    const sentences = result.answer.sentences.map(sentence => sentence.text ?? "");
    assert.ok(!sentences.some(text => text.includes("本站還沒有這一屆")), JSON.stringify(sentences));
  } finally { sqlite.close(); mock.timers.reset(); }
});

test("newTermStatus pins only when the new term lacks council_qa but the previous term has it", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const kaohsiung = await seededDb([
    { id: 31, kind: "council_transcript", jurisdiction: "高雄市", title: "議會紀錄一", event_date: "2023-05-10" },
    { id: 32, kind: "council_transcript", jurisdiction: "高雄市", title: "議會紀錄二", event_date: "2025-03-05" },
    { id: 33, kind: "council_transcript", jurisdiction: "高雄市", title: "議會紀錄三", event_date: "2026-12-28" },
  ]);
  const empty = await seededDb([
    { id: 41, jurisdiction: "臺南市", title: "陳小華議員問警察局：詐騙防制", event_date: "2025-03-05", proposer: "陳小華", outcome: "持續加強", authority: "臺南市政府警察局", case_number: "書面質詢 第4屆第5次定期大會" },
  ]);
  const taipei = await seededDb(taipeiSeed());
  const base = { from: "2026-12-25", previousFrom: "2022-12-25", day: DAY };
  try {
    assert.deepEqual(await newTermStatus(wrapDb(kaohsiung), { city: "高雄市", ...base, catalogCounts: false }), { pin: false, catalog: 1 });
    assert.deepEqual(await newTermStatus(wrapDb(empty), { city: "臺南市", ...base, catalogCounts: false }), { pin: true, catalog: 0 });
    assert.deepEqual(await newTermStatus(wrapDb(taipei), { city: "臺北市", ...base, catalogCounts: true }), { pin: false, catalog: 1 });
  } finally { kaohsiung.close(); empty.close(); taipei.close(); mock.timers.reset(); }
});
