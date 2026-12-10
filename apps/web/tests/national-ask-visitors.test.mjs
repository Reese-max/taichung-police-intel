import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask counts every valid visitor per day even when AI parsing is off", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db };
  const ask = (ip, target = env, question = "交通") => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  }), target);
  try {
    let response = await ask("192.0.2.10");
    assert.equal(response.status, 200);
    let body = await response.json();
    assert.equal(body.parser.fallback_reason, "DISABLED");

    assert.equal((await ask("192.0.2.10")).status, 200);
    assert.equal((await ask("192.0.2.11")).status, 200);

    const rows = sqlite.prepare("SELECT client_hash FROM national_ask_visitors").all();
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.match(row.client_hash, /^[a-f0-9]{64}$/);
      assert.ok(!row.client_hash.includes("192.0.2.10"));
    }

    response = await ask("192.0.2.13", env, " ");
    assert.equal(response.status, 400);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM national_ask_visitors").get().n, 2);

    const allowlisted = { NATIONAL_DB: db, NATIONAL_ASK_IP_ALLOWLIST: "192.0.2.12" };
    assert.equal((await ask("192.0.2.12", allowlisted)).status, 200);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM national_ask_visitors").get().n, 2);

    response = await worker.fetch(new Request("https://gateway.example/national/ask/usage", {
      method: "GET", headers: { "CF-Connecting-IP": "192.0.2.60" },
    }), env);
    assert.equal(response.status, 200);
    const text = await response.text();
    body = JSON.parse(text);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
    assert.deepEqual(body.visitor_days, [{ day: today, visitors: 2 }]);
    assert.deepEqual(body.days, []);
    for (const row of rows) assert.ok(!text.includes(row.client_hash));

    const brokenDb = { prepare(sql) {
      if (sql.includes("national_ask_visitors")) throw new Error("visitor store broken");
      return db.prepare(sql);
    } };
    assert.equal((await ask("192.0.2.14", { NATIONAL_DB: brokenDb })).status, 200);
  } finally { sqlite.close(); }
});
