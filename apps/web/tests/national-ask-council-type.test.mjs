import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { councilRecordType } from "../../../workers/query-gateway/src/national-council-type.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('監視器')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_transcript", "高雄市", "1", "115/09/24 警消衛環部門業務質詢", "2026-09-24", "質詢答復譯文稿（警消衛環）", null);
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-KHH-CAT','p','a','高雄市','r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("UPDATE records SET source_id = 'N-COUNCIL-KHH-CAT' WHERE id = 1");
  insert.run(2, "bill", "高雄市", "2", "警察局宿舍整建", null, null, null);
  insert.run(3, "bill", "臺中市", "3", "請警察局增設監視器", null, "第4屆第8次定期會 議警字第020號", "送市府研究辦理");
  insert.run(4, "council_qa", "臺中市", "4", "王小明議員問警察局：警政監視器", "2026-12-01", null, null);
  insert.run(5, "council_written_interpellation", "臺北市", "5", "警察執法爭議", "2026-05-01", null, null);
  insert.run(6, "bill", "臺北市", "6", "警政預算", null, null, null);
  insert.run(7, "council_written_interpellation", "臺北市", "7", "中醫健保", "2026-06-01", null, null);
  insert.run(8, "bill", "新北市", "8", "警察人力", null, null, null);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async (question, history) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(history === undefined ? { question } : { question, history }),
  }), env)).json();
  return { sqlite, env, ask };
}

test("typed council searches, fallback, and paging", async () => {
  const { sqlite, env, ask } = await setup();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  let model;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(model) } }] });
  try {
    model = { q: "警察局", jurisdiction: "高雄市" };
    let result = await ask("高雄市警察局在最近一次業務質詢中回應了哪些議員？");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.council_type, "interpellation");
    assert.equal(result.filters.q, undefined);
    assert.equal(result.filters.topic, "police");

    model = { q: "警政", jurisdiction: "臺中市" };
    result = await ask("臺中市議會決議「送市府研究辦理」的警政議案，最近一個會期有哪些？");
    assert.equal(result.records[0].id, 3);
    assert.equal(result.council_type, "bill");

    model = { q: "警政", jurisdiction: "臺北市", from: "2026-01-01", to: "2026-12-31" };
    result = await ask("臺北市議會 2026 年有哪些警政書面質詢？");
    assert.deepEqual(result.records.map(row => row.id), [5]);

    model = { q: "警察人力", jurisdiction: "新北市" };
    result = await ask("新北市議會有哪些議員質詢過警察人力？");
    assert.deepEqual(result.records, []);
    assert.equal(result.council_type, "interpellation");
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("議案另有 1 筆")));

    for (const query of ["q=監視器&council_type=bill", "q=監視器&scope=council&council_type=bogus", "scope=council&council_type=bill&council_type=bill"]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
      assert.equal(response.status, 400);
    }
    assert.equal(councilRecordType("臺中市議會監視器提案"), null);
    assert.equal(councilRecordType(null), null);
    assert.equal(new URL(buildSearchUrl("https://gateway.example", { scope: "council", council_type: "bill" })).searchParams.get("council_type"), "bill");
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", council_type: "x" }), { code: "INVALID_ARGUMENTS" });
    model = { q: "警察局", jurisdiction: "高雄市" };
    result = await ask("高雄市警察局在最近一次業務質詢中回應了哪些議員？");
    assert.equal(validateAskResponse(result).paging.council_type, "interpellation");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("later pages of a widened search stay untyped", async () => {
  const { sqlite, env, ask } = await setup();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '桃園市', ?, '警察勤務', ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let id = 100; id < 130; id++) insert.run(id, String(id), "2026-01-01");
  insert.run(200, "200", null);
  const pages = [];
  const { prepare } = env.NATIONAL_DB;
  env.NATIONAL_DB.prepare = sql => {
    const watch = statement => ({ ...statement, all: async () => {
      const found = await statement.all();
      if (/^SELECT r\.id,/.test(sql.trim())) pages.push(found.results.map(row => row.id));
      return found;
    }, ...(statement.bind ? { bind: (...values) => watch(statement.bind(...values)) } : {}) });
    return watch(prepare(sql));
  };
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ topic: "police", jurisdiction: "桃園市" }) } }] });
  try {
    const result = await ask("桃園市議會的警政議案，議員最常問什麼？");
    assert.equal(result.council_type, undefined);
    assert.equal(result.records.length, 20);
    const shown = new Set(result.records.map(row => row.id));
    const later = pages.flat().filter(id => !shown.has(id));
    assert.ok(later.includes(200), JSON.stringify(pages)); // the undated record sorts last, on a later page
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
