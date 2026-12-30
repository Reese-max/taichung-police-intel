import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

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
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const today = ["year", "month", "day"].map(name => parts.find(item => item.type === name).value).join("-");
    const term = impliedDateRange("臺中市議會本屆哪些議員在業務質詢問過酒駕？", today, "臺中市", { vague: false });
    assert.equal(result.filters.from, term.from);
    assert.equal(result.filters.to, term.to);
    assert.deepEqual(result.records, []);

    result = await ask(env, "臺中市議員質詢過哪些詐騙？");
    assert.equal(result.filters.q, "詐騙");
  } finally { sqlite.close(); }
});
