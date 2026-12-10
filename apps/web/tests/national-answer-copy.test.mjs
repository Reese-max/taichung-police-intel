import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { answerCopyText } from "../lib/national-answer-copy.js";

test("answerCopyText renders the question, sentences, citations and sources", () => {
  const result = answerCopyText("臺中市議員問過酒駕嗎？", {
    as_of: "2026-12-09",
    sentences: [
      { text: "A句", record_ids: [3, 7] },
      { text: "B句", record_ids: [] },
    ],
  }, [
    { id: 3, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
    { id: 7, title: null, event_date: null, official_url: null },
  ]);
  assert.equal(result, [
    "問題：臺中市議員問過酒駕嗎？",
    "一句話答案（資料截至 2026-12-09）：",
    "1. A句",
    "   依據：#3（2025-03-04）、#7（官方未提供日期）",
    "2. B句",
    "",
    "出處：",
    "#3 酒駕質詢（2025-03-04） https://example.gov.tw/a",
    "#7 標題未提供（官方未提供日期） 官方連結無法驗證",
    "資料來源：警察工作知識查詢；請以官方原文為準。",
  ].join("\n"));
});

test("answerCopyText cites missing ids without a date and omits the sources block", () => {
  const result = answerCopyText("問題", {
    as_of: "2026-12-09",
    sentences: [{ text: "A句", record_ids: [99] }],
  }, []);
  assert.ok(result.includes("   依據：#99"));
  assert.ok(!result.includes("出處："));
});

test("answerCopyText returns empty text without an answer", () => {
  assert.equal(answerCopyText("問題", null, []), "");
  assert.equal(answerCopyText("問題", undefined, []), "");
  assert.equal(answerCopyText("問題", { sentences: [] }, []), "");
});

test("answerCopyText skips a blank question and a missing as_of", () => {
  const result = answerCopyText("  ", {
    as_of: null,
    sentences: [{ text: "A句", record_ids: [] }],
  }, []);
  assert.equal(result.split("\n")[0], "一句話答案：");
});

test("national page wires the copy button into the answer block", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  for (const needle of ["answerCopyText(", "複製答案與出處", "navigator.clipboard", "question: text"]) {
    assert.ok(page.includes(needle), `page should contain ${needle}`);
  }
  const copyIndex = page.indexOf("複製答案與出處");
  assert.ok(copyIndex > page.indexOf('className="national-answer"'));
  assert.ok(copyIndex < page.indexOf('className="national-list-head"'));
});
