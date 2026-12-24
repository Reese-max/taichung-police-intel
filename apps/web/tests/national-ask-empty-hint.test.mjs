import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { emptyResultHintSentence, EMPTY_COVERAGE_NOTE, KHH_CATALOG_KEYWORD_NOTE, KHH_CATALOG_KEYWORD_SUGGESTION } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence suggests rephrasing from the searched filters", () => {
  assert.deepEqual(emptyResultHintSentence({ q: "詐騙", jurisdiction: "高雄市" }),
    { text: "可以改這樣問：" + KHH_CATALOG_KEYWORD_SUGGESTION + "；換較短的關鍵字或同義詞（原關鍵字「詐騙」）；拿掉轄區「高雄市」改查全國。" + KHH_CATALOG_KEYWORD_NOTE + EMPTY_COVERAGE_NOTE, record_ids: [] });
  assert.equal(
    emptyResultHintSentence({ q: "酒駕", region: "six", from: "2025-01-01", to: "2025-12-31", topic: "police", scope: "council" }).text,
    "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「酒駕」）；拿掉六都限制改查全國；放寬或拿掉日期範圍；拿掉警政主題限制；不限議案與質詢類紀錄。" + EMPTY_COVERAGE_NOTE);
});

test("emptyResultHintSentence prefers jurisdiction over the six-municipalities region", () => {
  const { text } = emptyResultHintSentence({ jurisdiction: "臺中市", region: "six" });
  assert.ok(text.includes("拿掉轄區「臺中市」改查全國"));
  assert.ok(!text.includes("拿掉六都限制"));
});

test("emptyResultHintSentence falls back to a generic suggestion without usable filters", () => {
  const expected = "可以改這樣問：寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）。" + EMPTY_COVERAGE_NOTE;
  assert.equal(emptyResultHintSentence({}).text, expected);
  assert.equal(emptyResultHintSentence({ from: "bad", q: "  " }).text, expected);
});

test("emptyResultHintSentence returns null for non-object input", () => {
  assert.equal(emptyResultHintSentence(null), null);
  assert.equal(emptyResultHintSentence([]), null);
  assert.equal(emptyResultHintSentence("x"), null);
  assert.equal(emptyResultHintSentence(undefined), null);
});

test("national ask appends a rephrasing hint when nothing is found", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市交通改善" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    const last = json.answer.sentences[json.answer.sentences.length - 1];
    assert.ok(last.text.startsWith("可以改這樣問："));
    assert.ok(last.text.includes("拿掉轄區「臺中市」改查全國"));
    assert.deepEqual(last.record_ids, []);
  } finally { console.error = originalError; sqlite.close(); }
});

test("national ask does not append the hint when records are found", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 25; i++) {
    insert.run(i, String(i), `交通改善第${i}案`, `2026-01-${String(i).padStart(2, "0")}`, `https://example.org/${i}`);
  }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "臺中市交通改善" }),
    }), env);
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.ok(!json.answer.sentences.some(sentence => sentence.text.startsWith("可以改這樣問：")));
  } finally { console.error = originalError; sqlite.close(); }
});
