import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { UNCOVERED_LAW_ORDER_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";
import { storedPoliceLawTitle, asksAboutNamedLaw, asksPoliceLawList, policeLawLeadSentence, policeLawCoverageSentence } from "../../../workers/query-gateway/src/national-police-law.js";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup({ laws = true } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, caseNumber, date] of [
    [1, "police_law", "內政部", "社會秩序維護法", "內政部主管法規（警政）・法律", "2025-06-11"],
    [2, "police_law", "內政部", "社會秩序維護法施行細則", "內政部主管法規（警政）・法規命令", "2024-03-05"],
    [3, "police_law", "內政部", "警察法", "內政部主管法規（警政）・法律", "2023-11-20"],
    [4, "police_law", "內政部", "違警罰法", "內政部主管法規（警政）・法律（已廢止）", "1991-06-29"],
    [5, "police_law", "內政部", "警械使用條例", "內政部主管法規（警政）・法律", null],
    [6, "police_law", "內政部", "警察人員陞遷辦法", "內政部主管法規（警政）・法規命令", "2024-05-08"],
    [7, "police_law", "內政部", "警察人員獎懲標準", "內政部主管法規（警政）・法規命令", "2024-05-08"],
    [8, "police_law_order", "內政部警政署", "修正「警察人員獎懲標準」第二點", "內政部警政署法規命令", "2026-12-11"],
    [9, "bill", "臺中市", "請市府依社會秩序維護法加強稽查", null, "2026-12-01"],
    [10, "council_qa", "臺中市", "質詢社會秩序維護法執行情形", null, "2026-12-02"],
  ]) {
    if (!laws && kind === "police_law") continue;
    insert.run(id, kind, jurisdiction, String(id), title, caseNumber, date, `https://example.org/${id}`);
  }
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

const coverageNotes = result => result.answer.sentences.filter(sentence => typeof sentence?.text === "string" && sentence.text === UNCOVERED_LAW_ORDER_NOTE);

test("named law question is answered from the stored police_law row", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "社會秩序維護法最近什麼時候修正？原文在哪裡看？");
    assert.deepEqual(result.filters, { kind: "police_law", q: "社會秩序維護法" });
    assert.ok(result.records.length > 0);
    assert.ok(result.records.every(record => record.kind === "police_law"));
    const first = result.answer.sentences[0].text;
    assert.ok(first.includes("社會秩序維護法") && first.includes("2025-06-11") && first.includes("法律"), first);
    assert.equal(coverageNotes(result).length, 1);
  } finally { sqlite.close(); }
});

test("title inside quotes, with inner spaces, alone, or with an article reference selects the same law", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of [
      "「社會秩序維護法」最近什麼時候修正？",
      "社會秩序 維護法最近什麼時候修正？",
      "社會秩序維護法",
      "社會秩序維護法第63條的內容是什麼？",
    ]) {
      const result = await ask(env, question);
      assert.deepEqual(result.filters, { kind: "police_law", q: "社會秩序維護法" }, question);
    }
  } finally { sqlite.close(); }
});

test("the longer stored title wins, and an unstored 施行細則 does not fall back to its parent law", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "社會秩序維護法施行細則何時修正？");
    assert.deepEqual(result.filters, { kind: "police_law", q: "社會秩序維護法施行細則" });
    sqlite.prepare("DELETE FROM records WHERE id = 2").run();
    result = await ask(env, "社會秩序維護法施行細則何時修正？");
    assert.notEqual(result.filters.kind, "police_law");
  } finally { sqlite.close(); }
});

test("repealed and undated laws are labelled in the lead sentence", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "違警罰法什麼時候廢止？");
    assert.deepEqual(result.filters, { kind: "police_law", q: "違警罰法" });
    assert.ok(result.answer.sentences[0].text.includes("已廢止"), result.answer.sentences[0].text);
    result = await ask(env, "警械使用條例的內容是什麼？");
    assert.deepEqual(result.filters, { kind: "police_law", q: "警械使用條例" });
    assert.ok(result.answer.sentences[0].text.includes("清單未標示日期"), result.answer.sentences[0].text);
  } finally { sqlite.close(); }
});

test("whole-list questions select kind police_law, generic 警察法規 question does not", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "內政部主管的警政法規有哪些？");
    assert.deepEqual(result.filters, { kind: "police_law" });
    result = await ask(env, "現行警察法規有哪些？");
    assert.deepEqual(result.filters, { kind: "police_law" });
    result = await ask(env, "警察法規有哪些？");
    assert.notEqual(result.filters.kind, "police_law");
  } finally { sqlite.close(); }
});

test("llm parser output is replaced by the police_law filters too", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ q: "社會秩序維護法", topic: "police", from: "2025-01-01", to: "2025-12-31" }) } }] });
  console.error = () => {};
  try {
    const result = await ask(env, "社會秩序維護法最近什麼時候修正？原文在哪裡看？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { kind: "police_law", q: "社會秩序維護法" });
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("a named 辦法 stored only as police_law is found after the empty order search; an existing order is kept", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "警察人員陞遷辦法最近修正了什麼？");
    assert.deepEqual(result.filters, { kind: "police_law", q: "警察人員陞遷辦法" });
    assert.deepEqual(result.records.map(row => row.id).sort(), [6]);
    result = await ask(env, "警察人員獎懲標準最近修正了什麼？");
    assert.equal(result.filters.kind, "police_law_order");
    assert.deepEqual(result.records.map(row => row.id).sort(), [8]);
  } finally { sqlite.close(); }
});

test("council, bill and unstored-law questions never get kind police_law", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of [
      "臺中市議員質詢社會秩序維護法的紀錄",
      "立法院有哪些社會秩序維護法修法提案？",
      "集會遊行法最近什麼時候修正？",
    ]) {
      const result = await ask(env, question);
      assert.notEqual(result.filters.kind, "police_law", question);
    }
  } finally { sqlite.close(); }
});

test("with no police_law rows the same question keeps the generic search and still answers", async () => {
  const { sqlite, db } = await setup({ laws: false });
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "社會秩序維護法最近什麼時候修正？原文在哪裡看？");
    assert.notEqual(result.filters.kind, "police_law");
    assert.ok(Array.isArray(result.records));
    assert.ok(Array.isArray(result.answer.sentences) && result.answer.sentences.length > 0);
  } finally { sqlite.close(); }
});

test("helpers return null or false on bad input and on a broken db", async () => {
  const { sqlite, db } = await setup();
  try {
    assert.equal(await storedPoliceLawTitle(null, "社會秩序維護法何時修正"), null);
    assert.equal(await storedPoliceLawTitle(db, null), null);
    assert.equal(await storedPoliceLawTitle(db, 42), null);
    assert.equal(await storedPoliceLawTitle({ prepare() { throw new Error("down"); } }, "社會秩序維護法"), null);
    assert.equal(await storedPoliceLawTitle(db, "社會秩序維護法何時修正"), "社會秩序維護法");
    assert.equal(asksAboutNamedLaw(null, "社會秩序維護法"), false);
    assert.equal(asksAboutNamedLaw("社會秩序維護法", null), false);
    assert.equal(asksAboutNamedLaw("警察局辦理社會秩序維護法業務", "社會秩序維護法"), false);
    assert.equal(asksPoliceLawList(null), false);
    assert.equal(asksPoliceLawList("內政部主管的警政法規有哪些？"), true);
    assert.equal(policeLawLeadSentence([], { kind: "police_law", q: "社會秩序維護法" }), null);
    assert.equal(policeLawLeadSentence(null, null), null);
    assert.equal(policeLawCoverageSentence({ kind: "police_law" }, []), null);
    assert.equal(policeLawCoverageSentence(null, null), null);
  } finally { sqlite.close(); }
});
