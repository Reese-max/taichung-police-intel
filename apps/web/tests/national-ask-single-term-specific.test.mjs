import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
test("single-term retry keeps the most specific term, not a generic word that only matches meeting titles", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '桃園市', ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  ["第38次會議：市政總質詢","第37次會議：市政總質詢","第35次會議：市政總質詢","議員問警察局：詐騙案件增加","議員問警察局：詐騙集團車手"].forEach((t,i)=>insert.run(i+1,String(i+1),t,`https://example.org/${i+1}`));
  const db = { prepare(sql) { const s = sqlite.prepare(sql); const w = v => ({ run: async () => s.run(...v), first: async () => s.get(...v) ?? null, all: async () => ({ success: true, results: s.all(...v) }) }); return { ...w([]), bind: (...v) => w(v) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "x", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const of = globalThis.fetch, oe = console.error; let content; globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] }); console.error = () => {};
  try { for (const q of ["市政詐騙", "市政總質詢詐騙答復", "詐騙防制"]) {
    content = JSON.stringify({ q, jurisdiction: "桃園市" });
    const r = await (await worker.fetch(new Request("https://g.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "桃園市政府警察局在市政總質詢怎麼答復詐騙問題？" }) }), env)).json();
    assert.equal(r.filters.q, "詐騙", q);
    assert.deepEqual(r.records.map(x => x.id).sort(), [4, 5], q);
    assert.ok(r.notice.includes(q === "詐騙防制" ? "已改以主題「詐騙」查詢" : "單一詞「詐騙」"), q);
  } } finally { globalThis.fetch = of; console.error = oe; sqlite.close(); }
});
