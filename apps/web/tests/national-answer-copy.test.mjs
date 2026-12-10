import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answerCopyText } from "../lib/national-answer-copy.js";

test("copies the question, answer and cited sources", () => {
  const answer = { as_of: "2026-12-09", sentences: [{ text: "A句", record_ids: [3, 7] }, { text: "B句", record_ids: [] }] };
  const records = [{ id: 3, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" }, { id: 7, title: null, event_date: null, official_url: null }];
  assert.equal(answerCopyText("臺中市議員問過酒駕嗎？", answer, records), [
    "問題：臺中市議員問過酒駕嗎？", "一句話答案（資料截至 2026-12-09）：", "1. A句",
    "   依據：#3（2025-03-04）、#7（官方未提供日期）", "2. B句", "", "出處：",
    "#3 酒駕質詢（2025-03-04） https://example.gov.tw/a", "#7 標題未提供（官方未提供日期） 官方連結無法驗證",
    "資料來源：警察工作知識查詢；請以官方原文為準。",
  ].join("\n"));
});

test("keeps missing citations without listing a source", () => {
  const text = answerCopyText("", { sentences: [{ text: "A句", record_ids: [99] }] }, []);
  assert.match(text, /^   依據：#99$/m);
  assert.doesNotMatch(text, /^出處：$/m);
});

test("rejects empty answers and omits empty question and date", () => {
  for (const answer of [null, undefined, { sentences: [] }]) assert.equal(answerCopyText("", answer, []), "");
  const text = answerCopyText("  ", { as_of: null, sentences: [{ text: "A句", record_ids: [] }] }, []);
  assert.equal(text.split("\n")[0], "一句話答案：");
});

test("preserves non-empty whitespace strings where trimming is not specified", () => {
  const text = answerCopyText("", { as_of: "  ", sentences: [{ text: "A", record_ids: [1] }] },
    [{ id: 1, title: " ", event_date: " ", official_url: " " }]);
  assert.match(text, /^一句話答案（資料截至   ）：$/m);
  assert.ok(text.includes("#1  （官方未提供日期）  \n"));
});

test("page wires the copy button inside the answer", () => {
  const page = readFileSync(new URL("../app/national/page.js", import.meta.url), "utf8");
  for (const value of ["answerCopyText(", "複製答案與出處", "navigator.clipboard", "question: text"]) assert.ok(page.includes(value));
  assert.ok(page.indexOf("複製答案與出處") > page.indexOf('className="national-answer"'));
  assert.ok(page.indexOf("複製答案與出處") < page.indexOf('className="national-list-head"'));
});

test("source list preserves citation order and caps at twenty", () => {
  const records = Array.from({ length: 25 }, (_, id) => ({ id, title: `T${id}`, event_date: " 2025-01-01 ", official_url: "url" }));
  const sentences = Array.from({ length: 5 }, (_, i) => ({ text: "A", record_ids: [i * 5, i * 5 + 1, i * 5 + 2, i * 5 + 3, i * 5 + 4, 99] }));
  const text = answerCopyText(" Q ", { sentences }, records);
  assert.match(text, /^問題：Q$/m);
  assert.match(text, /^#19 T19（2025-01-01） url$/m);
  assert.doesNotMatch(text, /^#20 T20/m);
  assert.doesNotMatch(text, /#99/);
});
