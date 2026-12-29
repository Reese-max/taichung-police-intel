import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { CIB_CASE_NEWS_TITLE_ONLY_NOTE, cibCaseNewsTitleOnlySentence } from "../../../workers/query-gateway/src/national-empty-hint.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "cib_case_news", "全國", "破獲跨境詐騙機房", "2026-12-20"],
    [2, "cib_case_news", "全國", "查獲毒品工廠", "2026-12-18"],
    [3, "police_press_release", "全國", "警政署打詐新聞稿", "2026-12-19"],
    [4, "bill", "臺中市", "請市府說明刑事局破案快訊", "2026-12-01"],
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

test("CIB_CASE_NEWS_TITLE_ONLY_NOTE says answers carry only title, date and link", () => {
  assert.equal(CIB_CASE_NEWS_TITLE_ONLY_NOTE, "刑事局破案快訊只收錄刑事警察局網站公布的標題、發布日期與官方連結，不含新聞內文；嫌犯人數、查扣物品與案情細節請開啟下列各筆官方原文查證。");
});

test("cibCaseNewsTitleOnlySentence returns a fresh note object for cib_case_news results", () => {
  const expected = { text: CIB_CASE_NEWS_TITLE_ONLY_NOTE, record_ids: [] };
  assert.deepEqual(cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, [{ kind: "cib_case_news" }]), expected);
  const first = cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, [{ kind: "cib_case_news" }]);
  const second = cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, [{ kind: "cib_case_news" }]);
  assert.notStrictEqual(first, second);
});

test("cibCaseNewsTitleOnlySentence returns null without cib_case_news filters or records", () => {
  assert.equal(cibCaseNewsTitleOnlySentence({ kind: "police_press_release" }, [{ kind: "cib_case_news" }]), null);
  assert.equal(cibCaseNewsTitleOnlySentence({}, [{ kind: "cib_case_news" }]), null);
  assert.equal(cibCaseNewsTitleOnlySentence(null, [{ kind: "cib_case_news" }]), null);
  assert.equal(cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, []), null);
  assert.equal(cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, [{ kind: "bill" }]), null);
  assert.equal(cibCaseNewsTitleOnlySentence({ kind: "cib_case_news" }, null), null);
});

test("ask prepends the title-only note when kind routes to cib_case_news", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "刑事局破案快訊有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");
    const notes = result.answer.sentences.filter(sentence => sentence !== null && typeof sentence === "object" && sentence.text === CIB_CASE_NEWS_TITLE_ONLY_NOTE);
    assert.equal(notes.length, 1);
    assert.deepEqual(notes[0].record_ids, []);
  } finally { sqlite.close(); }
});

test("ask does not add the note for other kinds", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "警政署最近發布了哪些新聞稿？");
    assert.equal(result.answer.sentences.some(sentence => sentence !== null && typeof sentence === "object" && sentence.text === CIB_CASE_NEWS_TITLE_ONLY_NOTE), false);
  } finally { sqlite.close(); }
});

test("ask does not add the note when no cib_case_news records match", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "刑事局關於槍枝的破案快訊");
    assert.equal(result.records.length, 0);
    assert.equal(result.answer.sentences.some(sentence => sentence !== null && typeof sentence === "object" && sentence.text === CIB_CASE_NEWS_TITLE_ONLY_NOTE), false);
  } finally { sqlite.close(); }
});
