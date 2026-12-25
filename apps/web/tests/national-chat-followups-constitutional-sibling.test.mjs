import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";
import worker from "../../../workers/query-gateway/src/index.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);

const JUDGMENT_SIBLING = { label: "大法官解釋", question: "大法官有哪些和集會遊行相關的解釋？" };
const INTERPRETATION_SIBLING = { label: "憲法法庭判決", question: "憲法法庭有哪些和臨檢相關的判決？" };

test("chatFollowUpSuggestions offers 大法官解釋 after keyword 憲法法庭判決 answers", () => {
  const data = {
    filters: { q: "集會遊行" },
    records: [{ id: 1, kind: "constitutional_judgment", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [
    { label: "議會質詢", question: "各縣市議會議員最近有哪些集會遊行相關的警察局質詢？" },
    JUDGMENT_SIBLING,
    { label: "立法院議案", question: "立法院最近有哪些和集會遊行相關的議案？" },
  ]);
});

test("chatFollowUpSuggestions offers 憲法法庭判決 after keyword 大法官解釋 answers", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [
    { label: "議會質詢", question: "各縣市議會議員最近有哪些臨檢相關的警察局質詢？" },
    INTERPRETATION_SIBLING,
    { label: "立法院議案", question: "立法院最近有哪些和臨檢相關的議案？" },
  ]);
});

test("chatFollowUpSuggestions does not offer a sibling for mixed constitutional kinds", () => {
  const data = {
    filters: { q: "集會遊行" },
    records: [
      { id: 1, kind: "constitutional_judgment", jurisdiction: "全國" },
      { id: 2, kind: "constitutional_interpretation", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [
    { label: "議會質詢", question: "各縣市議會議員最近有哪些集會遊行相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院最近有哪些和集會遊行相關的議案？" },
    { label: "警政署新聞稿", question: "警政署最近有哪些和集會遊行相關的新聞稿？" },
  ]);
});

test("chatFollowUpSuggestions drops the sibling question already asked", () => {
  const data = {
    filters: { q: "集會遊行" },
    records: [{ id: 1, kind: "constitutional_judgment", jurisdiction: "全國" }],
  };
  const expected = [
    { label: "議會質詢", question: "各縣市議會議員最近有哪些集會遊行相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院最近有哪些和集會遊行相關的議案？" },
    { label: "警政署新聞稿", question: "警政署最近有哪些和集會遊行相關的新聞稿？" },
  ];
  assert.deepEqual(chatFollowUpSuggestions(JUDGMENT_SIBLING.question, data), expected);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: JUDGMENT_SIBLING.question }), expected);
});

test("chatFollowUpSuggestions keeps keyword-less 憲法法庭判決 follow-ups unchanged", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "constitutional_judgment", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [
    { label: "警政署法規命令", question: starter("警政署法規命令").question },
    { label: "立法院議案", question: starter("立法院議案").question },
    { label: "警政署新聞稿", question: starter("警政署新聞稿").question },
  ]);
});

test("chatFollowUpSuggestions does not mutate the response data for sibling follow-ups", () => {
  const data = {
    filters: { q: "集會遊行" },
    records: [{ id: 1, kind: "constitutional_judgment", jurisdiction: "全國" }],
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
    [1, "constitutional_interpretation", "全國", "集會遊行法許可制之規定違憲？", "2014-12-01"],
    [2, "constitutional_judgment", "全國", "警察臨檢案", "2026-11-20"],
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

test("sibling follow-up questions route to the sibling constitutional kind", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const interpretation = await ask(env, JUDGMENT_SIBLING.question);
    assert.equal(interpretation.filters.kind, "constitutional_interpretation");
    assert.equal(interpretation.filters.q, "集會遊行");
    const judgment = await ask(env, "憲法法庭有哪些和臨檢相關的判決？");
    assert.equal(judgment.filters.kind, "constitutional_judgment");
    assert.equal(judgment.filters.q, "臨檢");
  } finally { sqlite.close(); }
});
