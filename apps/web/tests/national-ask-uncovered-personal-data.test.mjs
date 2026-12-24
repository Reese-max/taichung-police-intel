import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredPersonalDataSentence, UNCOVERED_PERSONAL_DATA_NOTE, UNCOVERED_BUDGET_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredPersonalDataSentence returns the personal-data coverage note", () => {
  assert.equal(UNCOVERED_PERSONAL_DATA_NOTE, "本站只收錄官方公開資料，不提供個人前科、通緝、車籍、戶籍或個案報案與筆錄等資料查詢；這類資料請依權限與規定使用機關內部系統查詢，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是個人或個案資料。");
  assert.deepEqual(uncoveredPersonalDataSentence("幫我查王小明有沒有前科"), {
    text: UNCOVERED_PERSONAL_DATA_NOTE,
    record_ids: [],
  });
});

test("uncoveredPersonalDataSentence matches personal-data keywords", () => {
  assert.notEqual(uncoveredPersonalDataSentence("ABC-1234 車主是誰"), null);
  assert.notEqual(uncoveredPersonalDataSentence("這個人是否通緝"), null);
  assert.notEqual(uncoveredPersonalDataSentence("戶籍資料怎麼調"), null);
  assert.notEqual(uncoveredPersonalDataSentence("報案進度查詢"), null);
});

test("uncoveredPersonalDataSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredPersonalDataSentence("臺中市議會議員質詢毒品前科犯管理"), null);
  assert.equal(uncoveredPersonalDataSentence("臺中市酒駕"), null);
  assert.equal(uncoveredPersonalDataSentence(""), null);
  assert.equal(uncoveredPersonalDataSentence(undefined), null);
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

test("ask opens with the personal-data coverage note for a personal-data question", async () => {
  const json = await ask("臺中市有沒有前科查詢", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_PERSONAL_DATA_NOTE);
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});

test("ask shows the budget note before the personal-data note when both match", async () => {
  const json = await ask("臺中市前科紀錄預算", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_BUDGET_NOTE);
  assert.equal(json.answer.sentences[1].text, UNCOVERED_PERSONAL_DATA_NOTE);
});

test("ask does not add the personal-data note when the question has no personal-data keyword", async () => {
  const json = await ask("臺中市酒駕", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.equal(json.answer.sentences.some(sentence => sentence.text === UNCOVERED_PERSONAL_DATA_NOTE), false);
});
