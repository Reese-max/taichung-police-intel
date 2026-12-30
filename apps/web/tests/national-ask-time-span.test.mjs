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
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, jurisdiction, title, date] of [
    [1, "臺中市", "詐騙防制", "2026-01-03"],
    [2, "高雄市", "酒駕取締", "2026-01-02"],
    [3, "立法院", "詐騙犯罪條例", "2026-01-01"],
    [4, "臺北市", "監視器設置", "2026-01-04"],
    [5, "臺北市", "114年度預算", "2026-01-05"],
  ]) insert.run(id, jurisdiction, String(id), title, date, `https://example.org/${id}`);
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

test("rules drop relative time spans and 議員 from keywords", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const today = ["year", "month", "day"].map(name => parts.find(item => item.type === name).value).join("-");
    const halfYear = impliedDateRange("近半年高雄市酒駕質詢", today, "高雄市", { vague: false });
    for (const [question, filters] of [
      ["最近三個月臺中市詐騙的提案", { jurisdiction: "臺中市", q: "詐騙" }],
      ["近半年高雄市酒駕質詢", { jurisdiction: "高雄市", q: "酒駕", ...halfYear }],
      ["過去兩週立法院詐騙", { jurisdiction: "立法院", q: "詐騙" }],
      ["近1年臺北市監視器", { jurisdiction: "臺北市", q: "監視器" }],
      ["臺中市議員質詢詐騙", { jurisdiction: "臺中市", q: "詐騙" }],
      ["台中議員有關監視器的提案", { jurisdiction: "臺中市", q: "監視器" }],
      ["臺北市114年度預算", { jurisdiction: "臺北市", q: "預算" }],
    ]) {
      const result = await ask({ NATIONAL_DB: db }, question);
      assert.deepEqual(result.filters, filters);
    }
    const result = await ask({ NATIONAL_DB: db }, "最近三個月臺中市詐騙的提案");
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { console.error = originalError; sqlite.close(); }
});
