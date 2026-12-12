import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { chatLeadFirstAnswer, CHAT_LEAD_PREFIXES } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("template answers lead with the answering sentence, not the count", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const distribution = { text: "查詢條件：關鍵字「詐騙」；本頁紀錄的轄區分布：臺中市 3 筆。", record_ids: [1, 2, 3] };
  const latest = { text: "日期最新的 3 筆：甲；乙；丙。", record_ids: [1, 2, 3] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [2] };
  const sentences = [count, distribution, latest, qa];
  const answer = { kind: "template", sentences };
  const result = chatLeadFirstAnswer(answer);
  assert.notEqual(result, answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [qa.text, count.text, distribution.text, latest.text]);
  assert.equal(result.sentences[0], qa);
  assert.equal(result.sentences[1], count);
  assert.deepEqual(answer.sentences, [count, distribution, latest, qa]);
});

test("without a council-QA sentence the newest-dated sentence leads", () => {
  const count = { text: "共找到 5 筆符合條件的紀錄，本頁列出 5 筆。", record_ids: [1] };
  const top = { text: "日期最新的一筆是臺中市政府警察局某紀錄。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, top] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [top.text, count.text]);
});

test("the page-listing sentence also triggers the reorder", () => {
  const count = { text: "本頁列出 2 筆符合條件的紀錄。", record_ids: [1, 2] };
  const qa = { text: "質詢問答（依日期由新到舊）：李議員問勤務。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [qa.text, count.text]);
});

test("the date-fallback sentence keeps first place", () => {
  const fallback = { text: "在 2024-01-01 至 2024-12-31 期間查不到符合條件的紀錄，以下改列不限日期的結果：共找到 2 筆。", record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：陳議員問預算。", record_ids: [1] };
  const answer = { kind: "template", sentences: [fallback, qa] };
  assert.equal(chatLeadFirstAnswer(answer), answer);
});

test("llm answers are already ordered by the gateway", () => {
  const answer = {
    kind: "llm",
    sentences: [
      { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1] },
      { text: "質詢問答（依日期由新到舊）：周議員問交通。", record_ids: [1] },
    ],
  };
  assert.equal(chatLeadFirstAnswer(answer), answer);
});

test("answers without a lead sentence or with too few sentences stay unchanged", () => {
  const noLead = {
    kind: "template",
    sentences: [
      { text: "共找到 2 筆符合條件的紀錄，本頁列出 2 筆。", record_ids: [1] },
      { text: "查詢條件：關鍵字「詐騙」。", record_ids: [] },
    ],
  };
  assert.equal(chatLeadFirstAnswer(noLead), noLead);
  assert.equal(chatLeadFirstAnswer(null), null);
  assert.equal(chatLeadFirstAnswer(undefined), undefined);
  const empty = {};
  assert.equal(chatLeadFirstAnswer(empty), empty);
  const single = { kind: "template", sentences: [{ text: "共找到 1 筆符合條件的紀錄。", record_ids: [1] }] };
  assert.equal(chatLeadFirstAnswer(single), single);
});

test("sentences with non-string text are skipped and never picked", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1] };
  const broken = { text: 7, record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：吳議員問裝備。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, broken, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [qa.text, count.text, broken.text]);
  const noString = { kind: "template", sentences: [count, broken] };
  assert.equal(chatLeadFirstAnswer(noString), noString);
});

test("the council-QA prefix is checked first", () => {
  assert.equal(CHAT_LEAD_PREFIXES[0], "質詢問答（");
});

test("the ask page reorders before numbering sources", () => {
  assert.ok(page.includes("chatAnswerSources(chatLeadFirstAnswer(turn.data.answer)"), "ChatAnswer reorders before chatAnswerSources");
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
