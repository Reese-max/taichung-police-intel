import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask fetches one page per city before ranking six-city police terms", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 22; i++) {
    insert.run(i, "council_written_interpellation", "臺北市", String(i), `詐騙防制質詢${i}`, `2026-11-${String(i).padStart(2, "0")}`);
  }
  insert.run(23, "bill", "臺中市", "23", "詐騙集團查緝", "2026-05-01");
  insert.run(24, "bill", "高雄市", "24", "詐騙車手查緝", "2026-04-01");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙"}' } }] });
    const result = await request("六都議會同時都有人問的詐騙議題有哪些？");
    assert.equal(result.parser.kind, "llm");
    const ids = result.records.map(row => row.id);
    assert.deepEqual(ids.slice(0, 20), Array.from({ length: 20 }, (_, i) => 22 - i));
    assert.ok(ids.includes(23) && ids.includes(24));
    const sentences = result.answer.sentences.filter(sentence => sentence.text.startsWith("依本頁六都紀錄，各市標題較常出現的警政詞："));
    assert.equal(sentences.length, 1);
    assert.ok(sentences[0].text.includes("臺中市 詐騙 1 筆"));
    assert.ok(sentences[0].text.includes("高雄市 詐騙 1 筆"));
    assert.ok(sentences[0].text.includes("詐騙（臺北市、臺中市、高雄市）"));
    for (const id of sentences[0].record_ids) assert.ok(ids.includes(id));
    assert.equal(new Set(ids).size, ids.length);

    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙","jurisdiction":"臺北市"}' } }] });
    const single = await request("臺北市議會的詐騙質詢有哪些？");
    const singleIds = single.records.map(row => row.id);
    assert.ok(!singleIds.includes(23) && !singleIds.includes(24));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
