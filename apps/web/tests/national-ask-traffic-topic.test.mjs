import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilSynonyms } from "../../../workers/query-gateway/src/national-synonyms.js";
import { splitCasesByTopic } from "../../../workers/query-gateway/src/national-council-case-list.js";
import { askedTopicSplit } from "../../../workers/query-gateway/src/national-asked-topic.js";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,outcome) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "桃園市", String(row.id), row.title, row.date ?? "2025-01-01", row.outcome ?? null);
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
async function search(db, query) {
  const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), { NATIONAL_DB: wrapDb(db) });
  assert.equal(response.status, 200);
  return response.json();
}
async function ask(db, question, parserJson) {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(parserJson) } }] });
  console.error = () => {};
  const env = { NATIONAL_DB: wrapDb(db), NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) }), env);
  assert.equal(response.status, 200);
  return response.json();
}
const originalFetch = globalThis.fetch, originalError = console.error;
test.afterEach(() => { globalThis.fetch = originalFetch; console.error = originalError; });

test("traffic synonyms are ordered and one-way", () => {
  assert.deepEqual(councilSynonyms("交通"), ["違停", "違規停車", "酒駕", "酒測", "測速", "拖吊", "闖紅燈", "行人", "科技執法", "車禍", "飆車"]);
  assert.deepEqual(councilSynonyms("酒駕"), ["酒測", "酒後駕車"]);
  for (const term of ["違停", "行人", "車禍"]) assert.ok(!councilSynonyms(term).includes("交通"));
  for (const term of ["交通執法", "交通違規", "交通安全", "交通大隊"]) assert.deepEqual(councilSynonyms(term), []);
});

test("traffic search keeps totals, facets, paging, scope and AND consistent", async () => {
  const db = await seededDb([
    { id: 1, title: "王甲明議員問警察局：違停取締" },
    { id: 2, title: "王乙明議員問警察局：行人安全" },
    { id: 3, title: "王丙明議員問警察局：監視器增設", outcome: "會配合交通需求檢討" },
    { id: 4, title: "王丁明議員問警察局：詐騙防制", outcome: "持續宣導" },
    { id: 5, title: "王戊明議員問警察局：交通壅塞" },
    { id: 6, kind: "bill", title: "違停改善案" },
    { id: 7, kind: "bill", title: "交通改善案" },
  ]);
  try {
    const params = new URLSearchParams({ q: "交通", scope: "council", jurisdiction: "桃園市", facet: "jurisdiction" });
    const result = await search(db, params);
    const expected = new Set([1, 2, 3, 5, 7]);
    assert.deepEqual(new Set(result.records.map(r => r.id)), expected);
    assert.equal(result.total, 5);
    assert.equal(result.jurisdiction_counts.reduce((sum, item) => sum + item.count, 0), 5);
    params.set("limit", "2");
    const ids = [];
    do {
      const page = await search(db, params);
      ids.push(...page.records.map(r => r.id));
      if (!page.next_cursor) break;
      params.set("cursor", page.next_cursor);
    } while (true);
    assert.equal(ids.length, 5);
    assert.deepEqual(new Set(ids), expected);
    for (const q of ["酒駕", "違停", "行人"]) {
      const result = await search(db, new URLSearchParams({ q, scope: "council", jurisdiction: "桃園市" }));
      assert.ok(!result.records.some(r => r.id === 5));
      if (q === "酒駕") assert.equal(result.records.length, 0);
    }
    const general = await search(db, new URLSearchParams({ q: "交通" }));
    assert.ok(!general.records.some(r => [1, 2, 6].includes(r.id)));
    const both = await search(db, new URLSearchParams({ q: "交通 監視器", scope: "council", jurisdiction: "桃園市" }));
    assert.deepEqual(both.records.map(r => r.id), [3]);
    for (const q of ["交通執法", "交通違規", "交通安全", "交通大隊"]) {
      const result = await search(db, new URLSearchParams({ q, scope: "council", jurisdiction: "桃園市" }));
      assert.equal(result.records.length, 0);
    }
  } finally { db.close(); }
});

test("traffic answers exclude a reply-only match and disclose synonyms", async () => {
  const db = await seededDb([
    { id: 1, title: "王甲明議員問警察局：違停取締", date: "2026-05-01", outcome: "持續加強取締" },
    { id: 2, title: "王乙明議員問警察局：行人安全", date: "2026-04-01", outcome: "加強路口宣導" },
    { id: 3, title: "王丙明議員問警察局：監視器增設", date: "2026-06-01", outcome: "會配合交通需求檢討" },
  ]);
  try {
    const result = await ask(db, "桃園市警察局對交通的質詢怎麼答？", { q: "交通", jurisdiction: "桃園市" });
    const lead = result.answer.sentences[0];
    assert.ok(lead.text.startsWith("警察局對「交通」的答復，本次查詢找到 2 筆"), lead.text);
    assert.deepEqual(new Set(lead.record_ids), new Set([1, 2]));
    assert.ok(lead.text.includes("另有 1 筆答復的質詢摘錄沒有提到「交通」"), lead.text);
    assert.ok(result.notice.includes("關鍵字「交通」另以同義詞「違停」「行人」比對到本頁 2 筆紀錄。"), result.notice);
  } finally { db.close(); }
});

test("both topic filters include traffic synonyms and exclude unrelated questions", () => {
  const rows = [
    { id: 1, kind: "council_qa", title: "李乙明議員問警察局：違停檢舉" },
    { id: 2, kind: "council_qa", title: "李乙明議員問警察局：詐騙防制", outcome: "持續宣導" },
  ];
  for (const split of [splitCasesByTopic, askedTopicSplit]) {
    const result = split(rows, "交通質詢有哪些？");
    assert.deepEqual(result.kept.map(row => row.id), [1]);
    assert.deepEqual(result.excluded.map(row => row.id), [2]);
  }
});
