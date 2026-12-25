import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredJudgmentSentence, UNCOVERED_JUDGMENT_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("UNCOVERED_JUDGMENT_NOTE says judgments are excluded except constitutional records", () => {
  assert.equal(UNCOVERED_JUDGMENT_NOTE, "本站目前沒有收錄法院判決、裁判書與檢察機關起訴書，只收錄憲法法庭判決與大法官解釋的字號、日期與案由（可改問「憲法法庭最近有哪些判決？」或「大法官最近有哪些解釋？」）；判決內容請以司法院裁判書查詢系統等官方網站為準，以下若有紀錄，除憲法法庭判決與大法官解釋外，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是判決或起訴書。");
  assert.ok(UNCOVERED_JUDGMENT_NOTE.startsWith("本站目前沒有收錄法院判決"));
  assert.ok(UNCOVERED_JUDGMENT_NOTE.includes("只收錄憲法法庭判決與大法官解釋的字號、日期與案由"));
  assert.ok(UNCOVERED_JUDGMENT_NOTE.includes("「憲法法庭最近有哪些判決？」"));
  assert.ok(UNCOVERED_JUDGMENT_NOTE.includes("「大法官最近有哪些解釋？」"));
  assert.ok(UNCOVERED_JUDGMENT_NOTE.includes("除憲法法庭判決與大法官解釋外"));
});

test("uncoveredJudgmentSentence returns the updated note for a judgment question", () => {
  assert.deepEqual(uncoveredJudgmentSentence("臨檢的判決"), {
    text: UNCOVERED_JUDGMENT_NOTE,
    record_ids: [],
  });
});

async function ask(question, rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY', ?)");
  rows.forEach((row, index) => insert.run(index + 1, row.kind, row.jurisdiction, String(index + 1), row.title, row.case_number ?? null, row.event_date, row.proposer ?? null));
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

test("ask opens with the updated judgment coverage note for a judgment question", async () => {
  const json = await ask("臺中市酒駕判決", [
    { kind: "bill", jurisdiction: "臺中市", title: "酒駕防制", event_date: "2026-02-01" },
  ]);
  assert.equal(json.answer.sentences[0].text, UNCOVERED_JUDGMENT_NOTE);
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});

test("ask routes the suggested interpretation question to constitutional_interpretation without the note", async () => {
  const json = await ask("大法官最近有哪些解釋？", [
    { kind: "constitutional_interpretation", jurisdiction: "全國", title: "臨檢案", case_number: "釋字第535號", event_date: "2001-12-14" },
  ]);
  assert.equal(json.filters.kind, "constitutional_interpretation");
  assert.equal(json.answer.sentences.some(sentence => sentence.text.includes("本站目前沒有收錄法院判決")), false);
});
