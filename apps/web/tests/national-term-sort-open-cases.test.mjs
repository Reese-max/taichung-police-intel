import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national term sort lists Taipei open cases before closed terms", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
    sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
    const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
    insert.run(1, "bill", "臺北市", "1", "詐騙防制自治條例草案", "第13屆結案 案號10", "https://example.org/1");
    insert.run(2, "bill", "臺北市", "2", "詐騙防制宣導議案", "未結案 案號20", "https://example.org/2");
    insert.run(3, "bill", "臺北市", "3", "詐騙防制工作報告", "第14屆結案 案號30", "https://example.org/3");
    insert.run(4, "bill", "臺北市", "4", "詐騙防制考察報告", null, "https://example.org/4");
    const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
      run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }),
    }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
    const env = { NATIONAL_DB: db };
    const search = query => worker.fetch(new Request("https://gateway.example/national/search?" + query), env);
    const all = await (await search("q=詐騙防制&jurisdiction=臺北市&sort=term")).json();
    assert.deepEqual(all.records.map(row => row.id), [2, 3, 1, 4]);

    const first = await (await search("q=詐騙防制&jurisdiction=臺北市&sort=term&limit=1")).json();
    assert.deepEqual(first.records.map(row => row.id), [2]);
    assert.equal(typeof first.next_cursor, "string");
    const second = await (await search(`q=詐騙防制&jurisdiction=臺北市&sort=term&limit=1&cursor=${first.next_cursor}`)).json();
    assert.deepEqual(second.records.map(row => row.id), [3]);
    const third = await (await search(`q=詐騙防制&jurisdiction=臺北市&sort=term&limit=1&cursor=${second.next_cursor}`)).json();
    assert.deepEqual(third.records.map(row => row.id), [1]);
    const fourth = await (await search(`q=詐騙防制&jurisdiction=臺北市&sort=term&limit=1&cursor=${third.next_cursor}`)).json();
    assert.deepEqual(fourth.records.map(row => row.id), [4]);
  } finally { sqlite.close(); }
});
