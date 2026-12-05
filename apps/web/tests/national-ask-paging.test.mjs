import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask returns next_cursor, total and total_capped for paging", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 25; i++) {
    insert.run(i, String(i), `交通改善第${i}案`, `2026-01-${String(i).padStart(2, "0")}`, `https://example.org/${i}`);
  }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const originalError = console.error;
  console.error = () => {};
  const ask = async question => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  try {
    const response = await ask("臺中市交通改善");
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.deepEqual(json.filters, { jurisdiction: "臺中市", q: "交通改善" });
    assert.equal(json.records.length, 20);
    assert.equal(json.records[0].id, 25);
    assert.equal(json.total, 25);
    assert.equal(json.total_capped, false);
    assert.equal(typeof json.next_cursor, "string");

    const page = await worker.fetch(new Request(`https://gateway.example/national/search?q=${encodeURIComponent("交通改善")}&jurisdiction=${encodeURIComponent("臺中市")}&limit=20&cursor=${json.next_cursor}`), env);
    assert.equal(page.status, 200);
    const pageJson = await page.json();
    assert.deepEqual(pageJson.records.map(row => row.id), [5, 4, 3, 2, 1]);
    assert.equal(pageJson.next_cursor, null);

    const short = await (await ask("臺中市交通")).json();
    assert.equal(short.records.length, 20);
    assert.equal(typeof short.next_cursor, "string");
    assert.equal("total" in short, false);
    assert.equal("total_capped" in short, false);

    const empty = await (await ask("臺中市殯葬設施")).json();
    assert.deepEqual(empty.records, []);
    assert.equal(empty.next_cursor, null);
    assert.equal(empty.total, 0);
    assert.equal(empty.total_capped, false);
  } finally { console.error = originalError; sqlite.close(); }
});
