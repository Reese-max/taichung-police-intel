import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { crossCityPoolSentences } from "../../../workers/query-gateway/src/national-cross-city-pool.js";

test("national ask pools up to 100 records per city for six-city topic questions", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-KHH-CAT','p','a','高雄市','r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms (term) VALUES ('詐騙'), ('詐欺'), ('酒駕')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?)");
  let id = 0;
  const add = (kind, jurisdiction, title, day, { source = "s", caseNumber = null, proposer = null } = {}) => {
    id += 1;
    insert.run(id, source, kind, jurisdiction, String(id), title, caseNumber, day, proposer);
  };
  for (let i = 1; i <= 25; i++) {
    add("council_written_interpellation", "臺北市", `詐騙防制質詢${i}`, `2026-11-${String(i).padStart(2, "0")}`, { proposer: "王小明議員" });
  }
  add("council_qa", "新北市", "陳大文議員問警察局：詐欺集團查緝成效", "2026-10-01", { proposer: "陳大文議員" });
  add("council_qa", "新北市", "陳大文議員問警察局：詐欺宣導成效", "2026-10-02", { proposer: "陳大文議員" });
  add("council_qa", "新北市", "林小華議員問警察局：酒駕取締情形", "2026-10-03", { proposer: "林小華議員" });
  for (let i = 0; i < 40; i++) {
    const day = new Date(Date.parse("2026-03-01T00:00:00Z") + i * 86400000).toISOString().slice(0, 10);
    add("council_qa", "臺中市", `酒駕取締質詢${i + 1}`, day, { proposer: "臺中議員" });
  }
  for (let i = 1; i <= 20; i++) {
    add("council_qa", "臺中市", `詐騙打防質詢${i}`, `2026-01-${String(i).padStart(2, "0")}`, { proposer: "臺中議員" });
  }
  add("bill", "臺中市", "詐騙防制條例草案", "2026-02-01");
  add("council_transcript", "高雄市", "第4屆第5次定期會部門業務質詢議事錄", "2026-05-20", { source: "N-COUNCIL-KHH-CAT", caseNumber: "第4屆第5次定期會警消衛環部門質詢" });
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"警政"}' } }] });
    const result = await (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "六都議會同時都有人問的警政議題有哪些？" }),
    }), env)).json();
    assert.equal(result.parser.kind, "llm");
    const sentences = result.answer.sentences;
    assert.ok(sentences[0].text.includes("詐騙（臺北市、新北市、臺中市，共 47 筆）"));
    assert.ok(sentences[0].text.includes("酒駕（新北市、臺中市，共 41 筆）"));
    assert.ok(sentences.some(sentence => sentence.text.includes("新北市 詐騙 2 筆、酒駕 1 筆") && sentence.text.includes("臺中市 酒駕 40 筆、詐騙 20 筆")));
    assert.ok(sentences.some(sentence => sentence.text.startsWith("詐騙各市最近一筆：") && sentence.text.includes("臺北市 2026-11-25")));
    assert.ok(sentences.some(sentence => sentence.text.includes("高雄市的官方目錄只有會議與議員名單")));
    assert.ok(sentences.some(sentence => sentence.text.includes("桃園市、臺南市在這次查詢範圍內查不到")));
    assert.ok(!sentences.some(sentence => sentence.text.startsWith("依本頁六都紀錄，各市標題較常出現的警政詞：")));
    const ids = result.records.map(row => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.length <= 48);
    for (const sentence of sentences) {
      for (const cited of sentence.record_ids ?? []) assert.ok(ids.includes(cited));
    }
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("crossCityPoolSentences guards and options", () => {
  const pool = [
    { id: 1, kind: "council_qa", jurisdiction: "臺北市", title: "詐騙防制成效", event_date: "2026-11-01", proposer: "王小明議員" },
    { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "酒駕取締情形", event_date: "2026-10-01", proposer: "陳大文議員" },
  ];
  const question = "六都議會同時都有人問的警政議題有哪些？";
  assert.equal(crossCityPoolSentences(pool, "臺北市議會的詐騙質詢有哪些？"), null);
  assert.equal(crossCityPoolSentences(pool, "六都議會警察如何回答警政議題？"), null);
  assert.equal(crossCityPoolSentences("not-an-array", question), null);
  assert.equal(crossCityPoolSentences(pool.slice(0, 1), question), null);
  const top2 = crossCityPoolSentences(pool, "六都議會同時都有人問的警政議題，各市前兩名是什麼？");
  assert.ok(top2.some(sentence => sentence.text.startsWith("各市最常被問的前 2 名：")));
  const longTitle = "陳大文議員問警察局：詐騙防制及反詐宣導與打詐專案執行成效與後續追蹤辦理情形綜合說明與策進作為彙整報告";
  const longPool = [...pool, { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: longTitle, event_date: "2026-11-02", proposer: "陳大文議員" }];
  const longResult = crossCityPoolSentences(longPool, question);
  const example = longResult.find(sentence => sentence.text.startsWith("詐騙各市最近一筆："));
  assert.ok(example.text.includes("…"));
  assert.ok(example.source_text.length > example.text.length);
  const more = crossCityPoolSentences(pool, question, { more: true });
  assert.ok(more.some(sentence => sentence.text.includes("每市最多取最新 100 筆")));
});
