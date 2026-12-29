import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilSynonyms } from "../../../workers/query-gateway/src/national-synonyms.js";
import { chatQueryAdjustments } from "../lib/national-chat-adjustments.js";

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,outcome) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.date ?? "2025-01-01", row.outcome ?? null);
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
async function ask(db) {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"酒駕","jurisdiction":"臺中市"}' } }] });
  console.error = () => {};
  const env = { NATIONAL_DB: wrapDb(db), NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市警察局對酒駕的質詢怎麼答？" }) }), env);
  assert.equal(response.status, 200);
  return response.json();
}
const originalFetch = globalThis.fetch, originalError = console.error;
test.afterEach(() => { globalThis.fetch = originalFetch; console.error = originalError; });

test("synonym lookup returns copies and ignores inherited keys", () => {
  assert.deepEqual(councilSynonyms("酒駕"), ["酒測", "酒後駕車"]);
  for (const term of ["公園", "constructor", null]) assert.deepEqual(councilSynonyms(term), []);
  const copy = councilSynonyms("酒駕"); copy.pop();
  assert.equal(councilSynonyms("酒駕").length, 2);
});

test("council search expands synonyms with filters, facets, pagination and AND", async () => {
  const db = await seededDb([
    { id: 1, title: "酒測勤務" }, { id: 2, title: "勤務答覆", outcome: "酒後駕車" },
    { id: 3, title: "酒駕取締" }, { id: 4, title: "酒測提案", kind: "bill" },
    { id: 5, title: "酒測勤務", jurisdiction: "高雄市" },
    { id: 6, title: "錄影監視與交通安全" }, { id: 7, title: "錄影監視", jurisdiction: "高雄市" },
    { id: 8, title: "監視器交通安全", jurisdiction: "臺北市" },
  ]);
  try {
    const alcohol = await search(db, new URLSearchParams({ q: "酒駕", scope: "council", jurisdiction: "臺中市" }));
    assert.deepEqual(new Set(alcohol.records.map(r => r.id)), new Set([1, 2, 3]));
    assert.equal(alcohol.total, alcohol.records.length);
    const params = new URLSearchParams({ q: "監視器", scope: "council", facet: "jurisdiction" });
    const camera = await search(db, params);
    assert.deepEqual(new Set(camera.records.map(r => r.id)), new Set([6, 7, 8]));
    assert.equal(camera.jurisdiction_counts.reduce((sum, item) => sum + item.count, 0), camera.total);
    params.set("limit", "1");
    const ids = [];
    do {
      const page = await search(db, params);
      ids.push(...page.records.map(r => r.id));
      if (!page.next_cursor) break;
      params.set("cursor", page.next_cursor);
    } while (true);
    assert.equal(ids.length, 3); assert.deepEqual(new Set(ids), new Set([6, 7, 8]));
    const both = await search(db, new URLSearchParams({ q: "監視器 交通安全", scope: "council" }));
    assert.deepEqual(new Set(both.records.map(r => r.id)), new Set([6, 8]));
    const general = await search(db, new URLSearchParams({ q: "酒駕" }));
    assert.ok(!general.records.some(r => r.id === 1));
  } finally { db.close(); }
});

test("ask cites synonym replies and discloses page matches", async () => {
  const db = await seededDb([
    { id: 1, title: "酒駕取締", outcome: "持續加強取締", date: "2025-01-01" },
    { id: 2, title: "酒測勤務", outcome: "強化酒測勤務", date: "2025-05-01" },
  ]);
  try {
    const result = await ask(db);
    const lead = result.answer.sentences[0];
    assert.ok(lead.text.startsWith("警察局對「酒駕」的答復，本次查詢找到 2 筆"), lead.text);
    assert.deepEqual(new Set(lead.record_ids), new Set([1, 2]));
    const sentence = "關鍵字「酒駕」另以同義詞「酒測」比對到本頁 1 筆紀錄。";
    assert.ok(result.notice.includes(sentence), result.notice);
    assert.ok(chatQueryAdjustments(result.notice).includes(sentence));
  } finally { db.close(); }
});

test("ask does not disclose synonyms for literal matches", async () => {
  const db = await seededDb([
    { id: 1, title: "酒駕取締", outcome: "持續加強取締" },
    { id: 2, title: "酒駕勤務", outcome: "強化酒測", date: "2025-05-01" },
  ]);
  try { assert.ok(!(await ask(db)).notice.includes("另以同義詞")); }
  finally { db.close(); }
});
