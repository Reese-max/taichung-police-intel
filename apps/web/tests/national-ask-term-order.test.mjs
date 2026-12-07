import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

test("national ask orders undated council results by newest term and session", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '高雄市', ?, ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "1", "詐騙防制自治條例草案", "第4屆第8次定期大會議員提案 第1號", "https://example.org/1");
  insert.run(2, "2", "詐騙防制宣導計畫", "第4屆第2次定期大會議員提案 第5號", "https://example.org/2");
  insert.run(3, "3", "詐騙防制宣導經費", "第3屆第1次定期大會議員提案 第2號", "https://example.org/3");
  insert.run(4, "4", "詐騙防制工作報告", "第1屆第1次定期大會議員提案 第9號", "https://example.org/4");
  insert.run(5, "5", "詐騙防制專案報告", null, "https://example.org/5");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"詐騙防制","jurisdiction":"高雄市"}' } }] });
  console.error = () => {};
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const search = query => worker.fetch(new Request("https://gateway.example/national/search?" + query), env);
  try {
    const asked = await ask("高雄市議會最近對詐騙防制有什麼提案？");
    assert.equal(asked.parser.kind, "llm");
    assert.deepEqual(asked.records.map(row => row.id), [1, 2, 3, 4, 5]);
    assert.ok(!("sort" in asked.filters));
    assert.ok(asked.notice.includes("已捨棄日期範圍重試"));

    const first = await (await search("q=詐騙防制&sort=term&limit=2")).json();
    assert.deepEqual(first.records.map(row => row.id), [1, 2]);
    assert.equal(typeof first.next_cursor, "string");
    const second = await (await search(`q=詐騙防制&limit=2&cursor=${first.next_cursor}`)).json();
    assert.deepEqual(second.records.map(row => row.id), [3, 4]);
    const third = await (await search(`q=詐騙防制&limit=2&cursor=${second.next_cursor}`)).json();
    assert.deepEqual(third.records.map(row => row.id), [5]);
    assert.equal(third.next_cursor, null);

    const unsorted = await (await search("q=詐騙防制")).json();
    assert.deepEqual(unsorted.records.map(row => row.id), [5, 4, 3, 2, 1]);

    const termCursor = encode({ sort: "term", term: 4, session: 2, id: 2 });
    for (const query of [
      "sort=term&sort=term",
      `sort=recent&cursor=${termCursor}`,
      `cursor=${encode({ sort: "term", term: -1, session: 0, id: 2 })}`,
      `sort=term&cursor=${encode({ date: null, id: 2 })}`,
    ]) {
      const response = await search("q=詐騙防制&" + query);
      assert.equal(response.status, 400, query);
      assert.deepEqual(await response.json(), { error: "INVALID_ARGUMENTS" });
    }
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
