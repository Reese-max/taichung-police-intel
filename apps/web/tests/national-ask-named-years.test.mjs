import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";
import { namedCouncilYears, replaceYearLists } from "../../../workers/query-gateway/src/national-named-years.js";

test("named years and periods", () => {
  const day = "2026-12-07";
  const first = "臺中市警察局去年和今年對詐騙的質詢答復有什麼不同？";
  const second = "臺中市今年詐騙質詢跟去年相比有什麼不同？";
  for (const q of [first, second, "臺中市議會114年和115年的詐騙質詢有什麼差異？"]) assert.deepEqual(namedCouncilYears(q, day), ["2025年", "2026年"]);
  assert.deepEqual(namedCouncilYears("臺中市議會2023年和2025年有哪些詐騙質詢？", day), ["2023年", "2025年"]);
  for (const q of ["臺中市議會去年和今年有哪些詐騙質詢？", "臺中市議會去年有哪些詐騙質詢？", "臺中市議會2023年到2025年詐騙質詢有什麼不同？", "臺中市議會去年3月和今年3月詐騙質詢有什麼不同？", "臺中市議會去年和今年詐騙提案有什麼不同？", "臺中市第3屆去年和今年詐騙質詢有什麼不同？", "六都議會去年和今年詐騙質詢有什麼不同？", null]) assert.deepEqual(namedCouncilYears(q, day), []);
  assert.equal(replaceYearLists(first, "2025年", day), "臺中市警察局2025年對詐騙的質詢答復？");
  assert.equal(replaceYearLists(second, "2026年", day), "臺中市2026年詐騙質詢？");
  assert.equal(replaceYearLists("去年有哪些質詢？", "2025年", day), "去年有哪些質詢？");
  for (const q of ["去年和今年", "2025年和今年"]) assert.deepEqual(impliedDateRange(q, day), { from: "2025-01-01", to: day });
  assert.deepEqual(impliedDateRange("民國113年和民國114年", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("今年3月", day), { from: "2026-03-01", to: "2026-03-31" });
});

test("queries named years separately", async () => {
  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(new Date()));
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 0; i < 3; i++) insert.run(i + 1, String(i + 1), `臺中市議員質詢警察局詐騙案件${i}`, `${year-i}-${i ? "05" : "01"}-01`, `https://example.org/${i}`);
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const ask = async (question, history) => { const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history } : {}) }) }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" }); assert.equal(response.status, 200); return response.json(); };
  try {
    const first = "臺中市警察局去年和今年對詐騙的質詢答復有什麼不同？";
    const result = await ask(first);
    assert.deepEqual(result.records.map(r => r.event_date.slice(0, 4)).sort(), [String(year-1), String(year)]);
    assert.match(result.answer.sentences[0].text, new RegExp(`以下依年度分開列出.*${year-1}年 1 筆.*${year}年 1 筆`));
    for (const y of [year-1, year]) assert.ok(result.answer.sentences.some(s => s.text.startsWith(`${y}年：`)));
    const ids = new Set(result.records.map(r => r.id)); for (const sentence of result.answer.sentences) for (const id of sentence.record_ids) assert.ok(ids.has(id));
    assert.equal(result.filters.from, undefined); assert.equal(result.filters.to, undefined); assert.equal(result.jurisdictions, undefined);
    const gap = await ask("臺中市議會前年和今年有哪些詐騙質詢？"); assert.ok(gap.records.every(r => !r.event_date.startsWith(String(year-1))));
    const follow = await ask("那前年和今年呢？", [{ question: "臺中市議會哪些議員質詢過詐騙？" }]); assert.deepEqual(follow.records.map(r => r.event_date.slice(0,4)).sort(), [String(year-2), String(year)]);
    const continuous = await ask("臺中市議會去年和今年有哪些詐騙質詢？"); assert.equal(continuous.filters.from, `${year-1}-01-01`); assert.ok(!continuous.answer.sentences[0].text.includes("以下依年度分開列出"));
    const single = await ask("臺中市議會去年有哪些詐騙質詢？"); assert.ok(!single.answer.sentences.some(s => s.text.includes("以下依年度分開列出")));
    sqlite.prepare("DELETE FROM records WHERE id = ?").run(2);
    const missing = await ask(first); assert.ok(missing.answer.sentences.some(s => s.text.startsWith(`${year-1}年：`) && s.text.includes("查不到") && !s.record_ids.length)); assert.ok(missing.records.every(r => r.event_date.startsWith(String(year))));
  } finally { sqlite.close(); }
});
