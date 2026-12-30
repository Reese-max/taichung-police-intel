import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange, standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";
import { relativeSpanRange, stripRelativeSpans } from "../../../workers/query-gateway/src/national-asked-period.js";
import { splitFollowupPeriod } from "../../../workers/query-gateway/src/national-followup-period.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const NOW = Date.parse("2026-12-30T04:00:00Z");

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

const rows = [
  { id: 1, title: "詐騙防制", event_date: "2021-05-10" },
  { id: 2, title: "詐騙防制", event_date: "2024-04-10" },
  { id: 3, title: "詐騙防制", event_date: "2025-03-05" },
];
const previous = "臺中市議會第4屆哪些議員質詢過詐騙？";
const day = "2026-12-30";

test("counted and vague relative periods", () => {
  const examples = [
    ["這兩年", "2024-12-30"], ["最近這兩年", "2024-12-30"],
    ["這三年", "2023-12-31"], ["三年來", "2023-12-31"], ["這三年來", "2023-12-31"],
    ["近一年半", "2025-06-30"], ["過去兩年半", "2024-06-30"],
    ["這半年", "2026-06-30"], ["這三個月", "2026-10-01"],
    ["近兩年", "2024-12-30"],
  ];
  for (const [period, from] of examples) {
    assert.deepEqual(impliedDateRange(`${period}的詐騙質詢`, day, "臺中市", { vague: false }), { from, to: day }, period);
  }
  assert.deepEqual(impliedDateRange("2024年和2025年這兩年的詐騙質詢", day, "臺中市", { vague: false }), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("警察局承諾三年內補足警力的質詢", day, "臺中市", { vague: false }), {});
  assert.deepEqual(impliedDateRange("最近幾年的詐騙質詢", day, "臺中市"), {});
  assert.deepEqual(impliedDateRange("最近的詐騙質詢", day, "臺中市"), { from: "2025-12-30", to: day });
});

test("relative span boundaries and stripping", () => {
  for (const text of ["這一週", "這週", "這一星期", "這一禮拜", "這個月", "這一年度", "這兩屆", "2025這兩年", "114年來", "第三年來", "民國三年來", "三年內", "近兩年", "過去三個月", "近半年", "這11年", "這25個月", "這13週"]) {
    assert.equal(relativeSpanRange(text, day), null, text);
  }
  for (const [text, from] of [["半年來", "2026-06-30"], ["一年半來", "2025-06-30"], ["兩年以來", "2024-12-30"], ["這兩週", "2026-12-16"]]) {
    assert.deepEqual(relativeSpanRange(text, day), { from, to: day });
  }
  for (const text of ["最近幾年", "近幾年", "這幾年", "最近這幾年", "近年來", "近一年半", "最近這兩年內", "三年以來"]) {
    assert.equal(stripRelativeSpans(`${text}詐騙`), "詐騙", text);
  }
  assert.equal(stripRelativeSpans("這一週的詐騙"), "這一週的詐騙");
  assert.equal(stripRelativeSpans("202５年"), "202５年");
  assert.equal(stripRelativeSpans("202５年這兩年詐騙"), "202５年詐騙");
  for (const text of ["這兩年", "近一年半", "三年來", "這三年來", "這一屆", "這兩屆", "這週", "這個月"]) {
    assert.deepEqual(splitFollowupPeriod(`那${text}呢？`), { period: text, rest: "那呢？" }, text);
  }
});

test("rules, model and follow-up respect the asked period", async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch;
  try {
    const db = wrapDb(sqlite);
    let { result } = await ask("臺中市議會這兩年有哪些詐騙質詢？", db);
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.from, "2024-12-30");
    assert.deepEqual(result.records.map(row => row.id), [3]);
    ({ result } = await ask("臺中市議會近一年半有哪些詐騙質詢？", db));
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(result.records, []);
    assert.ok(result.answer.sentences.every(sentence => !sentence.record_ids?.some(id => [1, 2, 3].includes(id))));
    assert.equal(standaloneFromHistory("那這三年來呢？", [previous]), "這三年來臺中市議會哪些議員質詢過詐騙？");
    assert.equal(standaloneFromHistory("那這三年呢？", [previous]), "這三年臺中市議會哪些議員質詢過詐騙？");
    ({ result } = await ask("那這三年呢？", db, {}, [{ question: previous }]));
    assert.deepEqual(result.records.map(row => row.id).sort(), [2, 3]);
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "詐騙", jurisdiction: "臺中市" }) } }] });
    const env = { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    ({ result } = await ask("臺中市議會這兩年有哪些詐騙質詢？", db, env));
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [3]);
    sqlite.prepare("DELETE FROM records WHERE id = ?").run(3);
    ({ result } = await ask("臺中市議會這兩年有哪些詐騙質詢？", db, env));
    assert.deepEqual(result.records, []);
    assert.equal(result.filters.from, "2024-12-30");
    assert.ok(!JSON.stringify(result.notice).includes("已捨棄日期範圍"));
  } finally { globalThis.fetch = originalFetch; sqlite.close(); mock.timers.reset(); }
});

