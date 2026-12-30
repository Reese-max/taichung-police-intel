import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "council_qa", "臺中市", "李大華議員問警察局：詐騙", "2026-06-01"],
    [2, "council_qa", "臺中市", "王明哲議員問警察局：酒駕", "2026-06-10"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("rules drop council-term and 業務質詢 words from the keyword", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T04:00:00Z") });
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議會第 4 屆以來，哪些議員最常在業務質詢問到詐騙？");
    assert.equal(result.parser.kind, "rules");
    assert.equal(result.filters.q, "詐騙");
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);

    result = await ask(env, "臺中市議會本屆哪些議員在業務質詢問過酒駕？");
    assert.equal(result.filters.q, "酒駕");
    // 第5屆尚無紀錄，「本屆」改以第4屆查詢：期間 2022-12-25 至 2026-12-24，命中酒駕那筆。
    assert.equal(result.filters.from, "2022-12-25");
    assert.equal(result.filters.to, "2026-12-24");
    assert.deepEqual(result.records.map(row => row.id), [2]);

    result = await ask(env, "臺中市議員質詢過哪些詐騙？");
    assert.equal(result.filters.q, "詐騙");
  } finally { sqlite.close(); mock.timers.reset(); }
});
