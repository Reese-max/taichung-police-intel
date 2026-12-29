import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { usesReplyPool, replyPoolLeadSentence } from "../../../workers/query-gateway/src/national-reply-pool-lead.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
const HOW_QUESTION = "臺中市警察局對監視器的質詢怎麼答？";
const FIGURES_QUESTION = "臺中市警察局對監視器的質詢，答復中提到哪些數字？";
const TERMS_QUESTION = "臺中市警察局對監視器的答復，各屆有什麼不同？";

function dayAfter(base, days) {
  return new Date(Date.parse(base + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
  return sqlite;
}

function wrapDb(sqlite) {
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}

async function ask(question, db) {
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

function qa(id, fields) {
  return { id, kind: "council_qa", title: "王小明議員問警察局：監視器", proposer: "王小明", event_date: "2025-01-01", ...fields };
}

async function askWithParser(question, rows) {
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"臺中市"}' } }] });
    return await ask(question, wrapDb(sqlite));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
}

test("worker timeline answers from pooled replies beyond the first page", async () => {
  const rows = [];
  for (let i = 0; i < 22; i++) {
    rows.push({ id: i + 1, title: `陳一新議員問警察局：監視器增設`, event_date: dayAfter("2026-05-01", i), proposer: "陳一新", outcome: null });
  }
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const date = dayAfter("2025-01-01", i);
    dates.push(date);
    rows.push({ id: 23 + i, title: `王${["甲", "乙", "丙", "丁", "戊", "己", "庚"][i]}明議員問警察局：監視器`, event_date: date, proposer: `王${["甲", "乙", "丙", "丁", "戊", "己", "庚"][i]}明`, outcome: `第${i + 1}種答復` });
  }
  const { status, result } = await askWithParser("臺中市警察局對監視器的質詢，過去怎麼答？前後說法一致嗎？", rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("警察局對「監視器」的答復，本次查詢找到 7 筆，由舊到新列出 5 筆："), first.text);
  assert.ok(first.text.indexOf(dates[0]) > -1 && first.text.indexOf(dates[0]) < first.text.indexOf(dates[6]), first.text);
  const ids = result.records.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  const present = new Set(ids);
  for (const sentence of result.answer.sentences) {
    for (const id of sentence.record_ids ?? []) assert.ok(present.has(id), `cited id ${id} missing from records`);
  }
});

test("worker reply pool still applies when there is no next page", async () => {
  const rows = [
    { id: 1, title: "王甲明議員問警察局：監視器", event_date: "2025-01-01", proposer: "王甲明", outcome: "已檢討完成" },
    { id: 2, title: "王乙明議員問警察局：監視器", event_date: "2025-03-01", proposer: "王乙明", outcome: "持續編列預算" },
    { id: 3, title: "王丙明議員問警察局：監視器", event_date: "2025-05-01", proposer: "王丙明", outcome: "規劃增設中" },
  ];
  const { status, result } = await askWithParser("臺中市警察局對監視器的質詢怎麼答？", rows);
  assert.equal(status, 200);
  const first = result.answer.sentences[0];
  assert.ok(first.text.startsWith("警察局對「監視器」的答復，本次查詢找到 3 筆，由新到舊列出 3 筆："), first.text);
  assert.ok(first.text.indexOf("2025-05-01") < first.text.indexOf("2025-01-01"), first.text);
  assert.ok(result.answer.sentences.some(sentence => typeof sentence.text === "string" && sentence.text.startsWith("質詢問答（")), "質詢問答 listing kept");
});

test("figures mode lists replies with numbers and falls back cleanly without them", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { proposer: "王甲明", event_date: "2025-01-01", outcome: "已設置126人專責，並有13個分局配合" }),
    qa(2, { proposer: "王乙明", event_date: "2025-03-01", outcome: "預計3個月內完成盤點" }),
    qa(3, { proposer: "王丙明", event_date: "2025-05-01", outcome: "會再檢討改進" }),
  ], FIGURES_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.deepEqual(lead.record_ids, [2, 1]);
  assert.ok(lead.text.includes("提到「126人」「13個」"), lead.text);
  assert.ok(lead.text.includes("提到「3個月」"), lead.text);
  assert.ok(!lead.record_ids.includes(3), "newer reply without a figure is not cited");

  const none = replyPoolLeadSentence([
    qa(1, { proposer: "王甲明", event_date: "2025-01-01", outcome: "會再檢討" }),
    qa(2, { proposer: "王乙明", event_date: "2025-03-01", outcome: "持續評估中" }),
  ], FIGURES_QUESTION, "監視器");
  assert.ok(none !== null);
  assert.ok(none.text.includes("都沒有提到數字或時程"), none.text);
});

test("on-topic titles on two dates beat a newer reply that only mentions the term", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { title: "王甲明議員問警察局：監視器設置", proposer: "王甲明", event_date: "2025-01-01", outcome: "已設置" }),
    qa(2, { title: "王乙明議員問警察局：監視器預算", proposer: "王乙明", event_date: "2025-02-01", outcome: "編列預算" }),
    qa(3, { title: "王丙明議員問警察局：交通執法", proposer: "王丙明", event_date: "2026-01-01", outcome: "會檢討監視器數量" }),
  ], HOW_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.deepEqual(lead.record_ids, [2, 1]);
});

test("terms mode groups by 屆 ascending and notes a single term", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { event_date: "2020-01-01", outcome: "第3屆的答法", case_number: "第3屆第5次定期會 業務質詢" }),
    qa(2, { event_date: "2024-01-01", outcome: "第4屆的答法", case_number: "第4屆第2次定期會 業務質詢" }),
  ], TERMS_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.ok(lead.text.indexOf("第3屆") > -1 && lead.text.indexOf("第3屆") < lead.text.indexOf("第4屆"), lead.text);

  const single = replyPoolLeadSentence([
    qa(1, { event_date: "2024-01-01", outcome: "第4屆的答法", case_number: "第4屆第2次定期會 業務質詢" }),
    qa(2, { event_date: "2024-06-01", outcome: "第4屆另一答法", case_number: "第4屆第3次定期會 業務質詢" }),
  ], TERMS_QUESTION, "監視器");
  assert.ok(single !== null);
  assert.ok(single.text.includes("查不到其他屆的答復可比較"), single.text);
});

test("a named councilor scopes the replies and returns null without one", () => {
  const lead = replyPoolLeadSentence([
    qa(1, { proposer: "王小明", event_date: "2025-01-01", outcome: "王案的答復" }),
    qa(2, { proposer: "陳大同", title: "陳大同議員問警察局：監視器", event_date: "2025-02-01", outcome: "陳案的答復" }),
  ], "王小明議員問監視器，臺中市警察局怎麼答？", "監視器");
  assert.ok(lead !== null);
  assert.deepEqual(lead.record_ids, [1]);

  const none = replyPoolLeadSentence([
    qa(1, { proposer: "王小明", event_date: "2025-01-01", outcome: null }),
    qa(2, { proposer: "陳大同", title: "陳大同議員問警察局：監視器", event_date: "2025-02-01", outcome: "陳案的答復" }),
  ], "王小明議員問監視器，臺中市警察局怎麼答？", "監視器");
  assert.equal(none, null);
});

test("a topic term past character 60 of a long outcome stays inside the quote", () => {
  const names = ["王甲明", "王乙明", "王丙明", "王丁明", "王戊明"];
  const records = names.map((name, i) => qa(i + 1, {
    title: `${name}議員問警察局：交通執法`, proposer: name, event_date: dayAfter("2025-01-01", i),
    outcome: "甲".repeat(70) + `監視器方案第${i + 1}版` + "乙".repeat(40),
  }));
  const lead = replyPoolLeadSentence(records, HOW_QUESTION, "監視器");
  assert.ok(lead !== null);
  assert.ok(/答「[^」]*監視器/.test(lead.text), lead.text);
  assert.ok(typeof lead.source_text === "string");
  assert.ok([...lead.source_text].length <= 1200, [...lead.source_text].length);
});

test("usesReplyPool only accepts the how-answered intents", () => {
  assert.equal(usesReplyPool("哪些議員問過詐騙？警察局怎麼答？"), false);
  assert.equal(usesReplyPool("臺中市警察局在最近一次業務質詢中怎麼答？"), false);
  assert.equal(usesReplyPool(null), false);
});
