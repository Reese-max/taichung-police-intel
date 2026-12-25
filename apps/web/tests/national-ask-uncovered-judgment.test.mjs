import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredJudgmentSentence, UNCOVERED_JUDGMENT_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredJudgmentSentence returns the judgment coverage note", () => {
  assert.equal(UNCOVERED_JUDGMENT_NOTE, "本站目前沒有收錄法院判決、裁判書與檢察機關起訴書，只收錄憲法法庭判決與大法官解釋的字號、日期與案由（可改問「憲法法庭最近有哪些判決？」或「大法官最近有哪些解釋？」）；判決內容請以司法院裁判書查詢系統等官方網站為準，以下若有紀錄，除憲法法庭判決與大法官解釋外，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是判決或起訴書。");
  assert.deepEqual(uncoveredJudgmentSentence("臺中市酒駕致死的判決怎麼判？"), {
    text: UNCOVERED_JUDGMENT_NOTE,
    record_ids: [],
  });
});

test("uncoveredJudgmentSentence matches judgment keywords", () => {
  assert.notEqual(uncoveredJudgmentSentence("這種案件會判刑嗎"), null);
  assert.notEqual(uncoveredJudgmentSentence("有沒有不起訴的案例"), null);
  assert.notEqual(uncoveredJudgmentSentence("釋字第535號"), null);
});

test("uncoveredJudgmentSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredJudgmentSentence("立法院最近有哪些和警察職權相關的議案？"), null);
  assert.equal(uncoveredJudgmentSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredJudgmentSentence(""), null);
  assert.equal(uncoveredJudgmentSentence(undefined), null);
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

test("ask opens with the judgment coverage note for a judgment question", async () => {
  const json = await ask("臺中市酒駕判決", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_JUDGMENT_NOTE);
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});

test("ask shows the six-city council note before the judgment note when both match", async () => {
  const json = await ask("屏東縣議會酒駕判決", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.ok(json.answer.sentences[0].text.startsWith("本站議會資料目前只收錄六都"));
  assert.equal(json.answer.sentences[1].text, UNCOVERED_JUDGMENT_NOTE);
});

test("ask does not add the judgment note when the question has no judgment keyword", async () => {
  const json = await ask("臺中市酒駕", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences.some(sentence => sentence.text === UNCOVERED_JUDGMENT_NOTE), false);
});
