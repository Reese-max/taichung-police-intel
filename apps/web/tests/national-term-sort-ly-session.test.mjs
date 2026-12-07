import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national term sort orders Legislative Yuan bills by session period", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "ly_bill", "立法院", "1", "詐騙防制條例草案", "第11屆第3會期 B1", "https://example.org/1");
  insert.run(2, "ly_bill", "立法院", "2", "詐騙防制條例修正案", "第11屆第2會期 B2", "https://example.org/2");
  insert.run(3, "ly_bill", "立法院", "3", "詐騙防制宣導議案", "第11屆第1會期 B3", "https://example.org/3");
  insert.run(4, "ly_bill", "立法院", "4", "詐騙防制工作報告", "第10屆第8會期 B4", "https://example.org/4");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const search = query => worker.fetch(new Request("https://gateway.example/national/search?" + query), env);
  try {
    const all = await (await search("q=詐騙防制&jurisdiction=立法院&sort=term")).json();
    assert.deepEqual(all.records.map(row => row.id), [1, 2, 3, 4]);

    const first = await (await search("q=詐騙防制&jurisdiction=立法院&sort=term&limit=2")).json();
    assert.deepEqual(first.records.map(row => row.id), [1, 2]);
    assert.equal(typeof first.next_cursor, "string");
    const second = await (await search(`q=詐騙防制&jurisdiction=立法院&sort=term&limit=2&cursor=${first.next_cursor}`)).json();
    assert.deepEqual(second.records.map(row => row.id), [3, 4]);

    insert.run(5, "bill", "高雄市", "5", "詐騙防制自治條例草案", "第4屆第8次定期大會議員提案 第1號", "https://example.org/5");
    insert.run(6, "bill", "高雄市", "6", "詐騙防制宣導計畫", "第4屆第2次定期大會議員提案 第5號", "https://example.org/6");
    const council = await (await search("q=詐騙防制&jurisdiction=高雄市&sort=term")).json();
    assert.deepEqual(council.records.map(row => row.id), [5, 6]);
  } finally { sqlite.close(); }
});
