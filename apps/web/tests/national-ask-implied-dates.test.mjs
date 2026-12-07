import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

test("implied date ranges follow the specified precedence", () => {
  const day = "2026-12-07";
  assert.deepEqual(impliedDateRange("最近", day), { from: "2025-12-07", to: day });
  assert.deepEqual(impliedDateRange("近三個月", day), { from: "2026-09-08", to: day });
  assert.deepEqual(impliedDateRange("今年", day), { from: "2026-01-01", to: day });
  assert.deepEqual(impliedDateRange("去年", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("詐騙", day), {});
  assert.deepEqual(impliedDateRange(null, day), {});
  assert.deepEqual(impliedDateRange("過去半年", day), { from: "2026-06-07", to: day });
  assert.deepEqual(impliedDateRange("最近６個月", day), { from: "2026-06-10", to: day });
  assert.deepEqual(impliedDateRange("去年與今年最近", day), { from: "2026-01-01", to: day });
});

test("national ask applies implied dates only to undated model filters", async () => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '高雄市', ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "詐騙防制", today);
  insert.run(2, "2", "詐騙防制", "2001-01-01");
  insert.run(3, "3", "詐騙防制", null);
  insert.run(4, "4", "酒駕防制", "2001-01-01");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = '{"q":"詐騙","jurisdiction":"高雄市"}';
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    let result = await request("高雄市議會最近對詐騙有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "高雄市", from: back(365), to: today });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    result = await request("高雄市議會今年對詐騙有什麼提案？");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "高雄市", from: today.slice(0, 4) + "-01-01", to: today });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    content = '{"q":"酒駕","jurisdiction":"高雄市"}';
    result = await request("高雄市議會最近對酒駕有什麼提案？");
    assert.deepEqual(result.filters, { q: "酒駕", jurisdiction: "高雄市" });
    assert.deepEqual(result.records.map(row => row.id), [4]);
    assert.ok(result.notice.includes("已捨棄日期範圍重試"));
    content = '{"q":"詐騙","jurisdiction":"高雄市","from":"2000-01-01"}';
    result = await request("高雄市議會最近對詐騙有什麼提案？");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "高雄市", from: "2000-01-01" });
    assert.deepEqual(result.records.map(row => row.id), [1, 2]);
    content = '{"q":"詐騙","jurisdiction":"高雄市"}';
    result = await request("高雄市議會對詐騙有什麼提案？");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "高雄市" });
    assert.deepEqual(result.records.map(row => row.id), [1, 2, 3]);
    env.NATIONAL_ASK_ENABLED = "false";
    result = await request("高雄市議會最近對詐騙有什麼提案？");
    assert.equal(result.parser.kind, "rules");
    assert.equal(result.filters.from, undefined);
    assert.equal(result.filters.to, undefined);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
