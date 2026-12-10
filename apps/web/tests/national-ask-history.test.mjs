import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory resolves follow-up questions by rules", () => {
  assert.equal(standaloneFromHistory("那高雄呢？", ["臺中市詐騙質詢"]), "高雄市詐騙質詢");
  assert.equal(standaloneFromHistory("那竊盜呢", ["臺中市詐騙質詢"]), "臺中市竊盜質詢");
  assert.equal(standaloneFromHistory("桃園市交通", ["臺中市詐騙質詢"]), "桃園市交通");
  assert.equal(standaloneFromHistory("那桃園呢", ["臺中市詐騙質詢", "那高雄呢？"]), "桃園市詐騙質詢");
  assert.equal(standaloneFromHistory("臺中市詐騙質詢", []), "臺中市詐騙質詢");
});

test("national ask accepts up to three history questions and resolves follow-ups", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "高雄市", "1", "詐騙防治", "2026-01-01", "https://example.org/1");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "false" };
  const post = body => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), env);
  const originalError = console.error;
  console.error = () => {};
  try {
    const resolved = await post({ question: "那高雄呢？", history: [{ question: "臺中市詐騙質詢" }] });
    assert.equal(resolved.status, 200);
    const resolvedBody = await resolved.json();
    assert.equal(resolvedBody.filters.jurisdiction, "高雄市");
    assert.equal(resolvedBody.filters.q, "詐騙");
    assert.equal(resolvedBody.standalone_question, "高雄市詐騙質詢");

    const plain = await post({ question: "臺中市詐騙質詢" });
    assert.equal(plain.status, 200);
    assert.equal((await plain.json()).standalone_question, "臺中市詐騙質詢");

    for (const body of [
      { question: "那高雄呢？", history: [{ question: "一" }, { question: "二" }, { question: "三" }, { question: "四" }] },
      { question: "那高雄呢？", history: [{ question: "x", role: "user" }] },
      { question: "那高雄呢？", history: "x" },
      { question: "那高雄呢？", history: [{ question: "  " }] },
      { question: "交通", foo: 1 },
    ]) {
      const response = await post(body);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error, "INVALID_ARGUMENTS");
    }
  } finally { console.error = originalError; sqlite.close(); }
});
