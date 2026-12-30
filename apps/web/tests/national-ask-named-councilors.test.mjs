import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";
import { namedCouncilors, replaceCouncilorLists } from "../../../workers/query-gateway/src/national-named-councilors.js";

test("named lists and follow-ups", () => {
  for (const q of ["臺中市議會王小明議員和李大華議員問過什麼", "王小明、李大華議員問過什麼", "王小明與李大華兩位議員問過什麼", "議員王小明、李大華問過什麼"]) assert.deepEqual(namedCouncilors(q), ["王小明", "李大華"]);
  for (const q of ["王小明議員問過什麼", "王小明議員和高風險路口", "除了王小明議員和李大華議員還有哪些議員問過", "王小明議員和李大華議員共同質詢", "王小明議員和李大華議員的提案", null]) assert.deepEqual(namedCouncilors(q), []);
  assert.equal(replaceCouncilorLists("王小明與李大華兩位議員問過什麼", "陳美玲議員"), "陳美玲議員問過什麼");
  assert.equal(replaceCouncilorLists("王小明議員問過什麼", "陳美玲議員"), "王小明議員問過什麼");
  assert.equal(standaloneFromHistory("那陳美玲議員呢？", ["臺中市議會王小明議員和李大華議員問過警察局哪些詐騙問題？"]), "臺中市議會陳美玲議員問過警察局哪些詐騙問題？");
  assert.equal(standaloneFromHistory("那王小明議員和李大華議員呢？", ["臺中市議會陳美玲議員問過警察局哪些詐騙問題？"]), "臺中市議會王小明議員和李大華議員問過警察局哪些詐騙問題？");
});

test("queries each councilor separately", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  const add = (id, name, date) => insert.run(id, String(id), `${name}議員問警察局：交通執法事項${id}`, date, `https://example.org/${id}`, name);
  for (let i = 1; i <= 25; i++) add(i, "李大華", `2025-${String((i - 1) % 12 + 1).padStart(2, "0")}-01`);
  add(26, "王小明", "2024-01-01"); add(27, "王小明", "2025-01-01"); add(28, "王小明", "2026-01-01");
  for (let i = 29; i <= 33; i++) add(i, "陳美玲", "2026-03-01");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const ask = async question => { const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" }); assert.equal(response.status, 200); return response.json(); };
  try {
    const result = await ask("臺中市議會王小明議員和李大華議員針對交通執法問過警察局哪些事？");
    assert.deepEqual(result.records.filter(r => r.proposer === "王小明").map(r => r.id).sort((a,b) => a-b), [26,27,28]);
    assert.ok(result.records.some(r => r.proposer === "李大華")); assert.ok(result.records.every(r => r.proposer !== "陳美玲"));
    assert.equal(result.total, 28); assert.equal(result.filters.jurisdiction, "臺中市"); assert.equal(result.filters.proposer, undefined); assert.equal(result.jurisdictions, undefined);
    assert.match(result.answer.sentences[0].text, /王小明議員 3 筆.*李大華議員 25 筆.*李大華議員的紀錄超過一頁/);
    for (const name of ["王小明", "李大華"]) assert.ok(result.answer.sentences.some(s => s.text.startsWith(`${name}議員：`)));
    assert.ok(result.answer.sentences.length <= 12); const ids = new Set(result.records.map(r => r.id)); for (const sentence of result.answer.sentences) for (const id of sentence.record_ids) assert.ok(ids.has(id));
    const missing = await ask("臺中市議會王小明議員和黃守達議員針對交通執法問過警察局哪些事？");
    assert.ok(missing.records.every(r => r.proposer === "王小明")); assert.ok(missing.answer.sentences.some(s => s.text.startsWith("黃守達議員：") && s.text.includes("查不到")));
    const four = await ask("臺中市議會王小明議員、李大華議員、陳美玲議員和黃守達議員針對交通執法問過警察局哪些事？"); assert.match(four.answer.sentences[0].text, /黃守達請另外查詢/);
    const year = await ask("臺中市議會王小明議員和李大華議員2025年針對交通執法問過警察局哪些事？"); assert.ok(year.records.length); assert.ok(year.records.every(r => r.event_date.startsWith("2025")));
    const single = await ask("臺中市議會王小明議員針對交通執法問過警察局哪些事？"); assert.equal(single.filters.proposer, "王小明"); assert.ok(!single.answer.sentences.some(s => s.text.includes("以下依議員分開列出")));
  } finally { sqlite.close(); }
});
