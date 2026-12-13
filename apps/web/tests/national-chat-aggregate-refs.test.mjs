import assert from "node:assert/strict";
import test from "node:test";
import { chatAggregateSentence, chatAnswerSources, chatOtherRecords } from "../lib/national-chat.js";

const COUNT_SENTENCE = "共找到 5 筆符合條件的紀錄，本頁列出 5 筆。";
const DISTRIBUTION_SENTENCE = "查詢條件：關鍵字「詐騙」；本頁紀錄的轄區分布：臺中市 3 筆。";

function record(id) {
  return { id, title: `紀錄 ${id}`, event_date: "2026-01-0" + id };
}

const records = [record(1), record(2), record(3), record(4), record(5)];

const templateAnswer = {
  kind: "template",
  sentences: [
    { text: COUNT_SENTENCE, record_ids: [1, 2, 3, 4, 5] },
    { text: "日期最新的 2 筆：甲；乙。", record_ids: [4, 3] },
    { text: DISTRIBUTION_SENTENCE, record_ids: [1, 2, 3, 4, 5] },
  ],
};

test("chatAggregateSentence detects gateway aggregate sentences", () => {
  for (const text of [
    COUNT_SENTENCE,
    "本頁列出 3 筆符合條件的紀錄。",
    "在 2024-01-01 至 2024-12-31 期間查不到符合條件的紀錄，以下改列不限日期的結果：共找到 2 筆符合條件的紀錄，本頁列出 2 筆。",
    DISTRIBUTION_SENTENCE,
    "全部命中的轄區分布：臺中市 3 筆。",
    "這些紀錄最近一次同步於 2026-12-01（資料截至日期）。",
  ]) {
    assert.equal(chatAggregateSentence(text), true, `expected aggregate: ${text}`);
  }
  for (const text of ["日期最新的 2 筆：…", "質詢問答（依日期由新到舊）：…", "A", null, 42]) {
    assert.equal(chatAggregateSentence(text), false, `expected not aggregate: ${text}`);
  }
});

test("chatAnswerSources leaves aggregate sentences unnumbered for template answers", () => {
  const { sentences, sources } = chatAnswerSources(templateAnswer, records);
  assert.deepEqual(sentences, [
    { text: COUNT_SENTENCE, refs: [] },
    { text: "日期最新的 2 筆：甲；乙。", refs: [1, 2] },
    { text: DISTRIBUTION_SENTENCE, refs: [] },
  ]);
  assert.deepEqual(sources.map(source => source.id), [4, 3]);
});

test("chatOtherRecords now lists records only cited by aggregate sentences", () => {
  const result = chatOtherRecords(templateAnswer, records);
  assert.deepEqual(result.items.map(item => item.id), [1, 2, 5]);
  assert.equal(result.total, 3);
});

test("chatAnswerSources keeps numbering every citation for llm answers", () => {
  const { sentences, sources } = chatAnswerSources({ ...templateAnswer, kind: "llm" }, records);
  assert.deepEqual(sentences[0].refs, [1, 2, 3, 4, 5]);
  assert.equal(sources.length, 5);
});

test("chatAnswerSources treats answers without kind as template answers", () => {
  const answer = { ...templateAnswer };
  delete answer.kind;
  const { sentences } = chatAnswerSources(answer, records);
  assert.deepEqual(sentences[0], { text: COUNT_SENTENCE, refs: [] });
});
