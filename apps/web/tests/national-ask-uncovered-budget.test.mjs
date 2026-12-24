import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredBudgetSentence, UNCOVERED_BUDGET_NOTE, UNCOVERED_JUDGMENT_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredBudgetSentence returns the budget coverage note", () => {
  assert.equal(UNCOVERED_BUDGET_NOTE, "本站目前沒有收錄各機關的預算書與決算書；預算與決算數字請以各級政府主計機關公布的預算書、決算書為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是預算書或決算書。");
  assert.deepEqual(uncoveredBudgetSentence("臺中市警察局今年預算編列多少？"), {
    text: UNCOVERED_BUDGET_NOTE,
    record_ids: [],
  });
});

test("uncoveredBudgetSentence matches budget keywords", () => {
  assert.notEqual(uncoveredBudgetSentence("警察局決算"), null);
  assert.notEqual(uncoveredBudgetSentence("這個計畫經費多少"), null);
  assert.notEqual(uncoveredBudgetSentence("科技執法花了多少錢"), null);
});

test("uncoveredBudgetSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredBudgetSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredBudgetSentence("臺中市酒駕"), null);
  assert.equal(uncoveredBudgetSentence(""), null);
  assert.equal(uncoveredBudgetSentence(undefined), null);
});

async function ask(question, rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'bill', '臺中市', ?, ?, '2026-02-01', 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY', ?)");
  rows.forEach((row, index) => insert.run(index + 1, String(index + 1), row.title, row.proposer));
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return await response.json();
  } finally { console.error = originalError; sqlite.close(); }
}

test("ask opens with the budget coverage note for a budget question", async () => {
  const json = await ask("臺中市警察局預算", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_BUDGET_NOTE);
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});

test("ask shows the six-city council note before the budget note when both match", async () => {
  const json = await ask("屏東縣議會警察局預算", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.ok(json.answer.sentences[0].text.startsWith("本站議會資料目前只收錄六都"));
  assert.equal(json.answer.sentences[1].text, UNCOVERED_BUDGET_NOTE);
});

test("ask shows the judgment note before the budget note when both match", async () => {
  const json = await ask("臺中市酒駕判決預算", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_JUDGMENT_NOTE);
  assert.equal(json.answer.sentences[1].text, UNCOVERED_BUDGET_NOTE);
});

test("ask does not add the budget note when the question has no budget keyword", async () => {
  const json = await ask("臺中市酒駕", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences.some(sentence => sentence.text === UNCOVERED_BUDGET_NOTE), false);
});
