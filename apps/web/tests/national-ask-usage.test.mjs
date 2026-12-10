import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask usage reports daily distinct users and calls for the last 14 days", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const yesterday = back(1), twentyDaysAgo = back(20);
  const usage = (method = "GET", target = env) => worker.fetch(new Request("https://gateway.example/national/ask/usage", {
    method, headers: { "CF-Connecting-IP": "192.0.2.60" },
  }), target);
  try {
    let response = await usage();
    assert.equal(response.status, 200);
    let body = await response.json();
    assert.equal(body.schema_version, 1);
    assert.equal(body.today, today);
    assert.deepEqual(body.days, []);

    const hashes = ["usagehashA001", "usagehashB002", "usagehashC003", "usagehashD004"];
    const insert = sqlite.prepare("INSERT INTO national_ask_budget (day, client_hash, calls) VALUES (?, ?, ?)");
    insert.run(today, hashes[0], 3);
    insert.run(today, hashes[1], 1);
    insert.run(yesterday, hashes[2], 2);
    insert.run(twentyDaysAgo, hashes[3], 5);
    response = await usage();
    assert.equal(response.status, 200);
    const text = await response.text();
    body = JSON.parse(text);
    assert.equal(body.since, back(13));
    assert.deepEqual(body.days, [
      { day: today, users: 2, calls: 4 },
      { day: yesterday, users: 1, calls: 2 },
    ]);
    for (const hash of hashes) assert.ok(!text.includes(hash));

    assert.equal((await usage("POST")).status, 404);
    const missing = await usage("GET", {});
    assert.equal(missing.status, 503);
    assert.deepEqual(await missing.json(), { error: "USAGE_UNAVAILABLE" });
    const failing = await usage("GET", { NATIONAL_DB: { prepare() { throw new Error("secret 交通"); } } });
    assert.equal(failing.status, 503);
    assert.ok(!(await failing.text()).includes("secret"));
    assert.equal((await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "GET", headers: { "CF-Connecting-IP": "192.0.2.60" },
    }), env)).status, 404);
  } finally { sqlite.close(); }
});
