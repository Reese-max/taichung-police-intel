import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

const buildDb = async recordFiveDate => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '高雄市', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "詐騙防制自治條例草案", "第4屆第8次定期大會議員提案 第1號", null, "https://example.org/1");
  insert.run(2, "2", "詐騙防制宣導計畫", "第4屆第2次定期大會議員提案 第5號", null, "https://example.org/2");
  insert.run(3, "3", "詐騙防制宣導經費", "第3屆第1次定期大會議員提案 第2號", null, "https://example.org/3");
  insert.run(4, "4", "詐騙防制工作報告", "第1屆第1次定期大會議員提案 第9號", null, "https://example.org/4");
  insert.run(5, "5", "詐騙防制專案報告", null, recordFiveDate, "https://example.org/5");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  return { sqlite, db };
};

const makeEnv = db => ({ NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" });

test("national ask orders undated single-council results by term when the question has no date window", async () => {
  const originalFetch = globalThis.fetch, originalError = console.error;
  let modelReply;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: modelReply } }] });
  console.error = () => {};
  const ask = async (question, env) => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const dbs = [];
  try {
    const a = await buildDb(null);
    dbs.push(a.sqlite);
    modelReply = '{"q":"詐騙防制","jurisdiction":"高雄市"}';
    const askedA = await ask("高雄市議會對詐騙防制有什麼提案？", makeEnv(a.db));
    assert.equal(askedA.parser.kind, "llm");
    assert.deepEqual(askedA.records.map(row => row.id), [1, 2, 3, 4, 5]);
    assert.ok(!("sort" in askedA.filters));
    assert.ok(!askedA.notice.includes("已捨棄日期範圍重試"));

    const b = await buildDb("2020-01-01");
    dbs.push(b.sqlite);
    const askedB = await ask("高雄市議會對詐騙防制有什麼提案？", makeEnv(b.db));
    assert.deepEqual(askedB.records.map(row => row.id), [5, 4, 3, 2, 1]);

    const c = await buildDb(null);
    dbs.push(c.sqlite);
    modelReply = '{"q":"詐騙防制"}';
    const askedC = await ask("各縣市議會對詐騙防制有什麼提案？", makeEnv(c.db));
    assert.deepEqual(askedC.records.map(row => row.id), [5, 4, 3, 2, 1]);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    for (const sqlite of dbs) sqlite.close();
  }
});
