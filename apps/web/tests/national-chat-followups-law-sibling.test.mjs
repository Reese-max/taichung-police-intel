import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { chatFollowUpSuggestions } from "../lib/national-chat.js";
import worker from "../../../workers/query-gateway/src/index.js";

const DRAFT_SIBLING = { label: "法規草案預告", question: "警政署有哪些和臨檢相關的法規草案預告？" };
const ORDER_SIBLING = { label: "警政署法規命令", question: "警政署有哪些和臨檢相關的法規命令？" };
const COUNCIL_ITEM = { label: "議會質詢", question: "各縣市議會議員最近有哪些臨檢相關的警察局質詢？" };
const LY_ITEM = { label: "立法院議案", question: "立法院最近有哪些和臨檢相關的議案？" };
const PRESS_ITEM = { label: "警政署新聞稿", question: "警政署最近有哪些和臨檢相關的新聞稿？" };

test("chatFollowUpSuggestions offers 法規草案預告 after keyword 警政署法規命令 answers", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "police_law_order", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [COUNCIL_ITEM, DRAFT_SIBLING, LY_ITEM]);
});

test("chatFollowUpSuggestions offers 警政署法規命令 after keyword 法規草案預告 answers", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "police_law_draft", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [COUNCIL_ITEM, ORDER_SIBLING, LY_ITEM]);
});

test("chatFollowUpSuggestions does not offer a sibling for mixed law kinds", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [
      { id: 1, kind: "police_law_order", jurisdiction: "全國" },
      { id: 2, kind: "police_law_draft", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [COUNCIL_ITEM, LY_ITEM, PRESS_ITEM]);
});

test("chatFollowUpSuggestions drops the sibling question already asked", () => {
  const expected = [COUNCIL_ITEM, LY_ITEM, PRESS_ITEM];
  const orderData = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "police_law_order", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(DRAFT_SIBLING.question, orderData), expected);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...orderData, standalone_question: DRAFT_SIBLING.question }), expected);
  const draftData = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "police_law_draft", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(ORDER_SIBLING.question, draftData), expected);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...draftData, standalone_question: ORDER_SIBLING.question }), expected);
});

test("chatFollowUpSuggestions does not mutate the response data for law sibling follow-ups", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "police_law_order", jurisdiction: "全國" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "police_law_order", "全國", "警察臨檢作業規定修正", "2026-11-20"],
    [2, "police_law_draft", "全國", "警察臨檢程序草案預告", "2026-11-20"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`);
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

test("sibling follow-up questions route to the sibling law kind", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const draft = await ask(env, DRAFT_SIBLING.question);
    assert.equal(draft.filters.kind, "police_law_draft");
    assert.equal(draft.filters.q, "臨檢");
    const order = await ask(env, ORDER_SIBLING.question);
    assert.equal(order.filters.kind, "police_law_order");
    assert.equal(order.filters.q, "臨檢");
  } finally { sqlite.close(); }
});
