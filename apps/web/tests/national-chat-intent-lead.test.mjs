import assert from "node:assert/strict";
import test from "node:test";
import { chatLeadFirstAnswer, CHAT_INTENT_LEAD_PREFIXES } from "../lib/national-chat.js";

test("the gateway's followup intent sentence at index 1 leads the answer", () => {
  const count = { text: "共找到 5 筆符合條件的紀錄，本頁列出 5 筆。", record_ids: [1, 2, 3, 4, 5] };
  const followup = { text: "答復中含會後追蹤承諾的 1 筆（會後提供書面資料）：王議員問詐騙。", record_ids: [2] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [2] };
  const sync = { text: "這些紀錄最近一次同步於 2026-12-01（資料截至日期）。", record_ids: [] };
  const sentences = [count, followup, qa, sync];
  const answer = { kind: "template", sentences };
  const result = chatLeadFirstAnswer(answer);
  assert.notEqual(result, answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [followup.text, count.text, qa.text, sync.text]);
  assert.equal(result.sentences[0], followup);
  assert.equal(result.sentences[1], count);
  assert.deepEqual(answer.sentences, [count, followup, qa, sync]);
});

test("the gateway's forecast sentence at index 1 beats the generic QA list", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const forecast = { text: "依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙、交通。", record_ids: [1, 2] };
  const qa = { text: "質詢問答（依日期由新到舊）：李議員問交通。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, forecast, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [forecast.text, count.text, qa.text]);
});

test("the latest-day followup sentence at index 1 leads", () => {
  const count = { text: "共找到 4 筆符合條件的紀錄，本頁列出 4 筆。", record_ids: [1, 2, 3, 4] };
  const latest = { text: "最近一次質詢日的會後追蹤承諾：陳議員問預算。", record_ids: [3] };
  const qa = { text: "質詢問答（依日期由新到舊）：陳議員問預算。", record_ids: [3] };
  const answer = { kind: "template", sentences: [count, latest, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [latest.text, count.text, qa.text]);
});

test("an intent sentence away from index 1 keeps the existing prefix order", () => {
  const count = { text: "共找到 5 筆符合條件的紀錄，本頁列出 5 筆。", record_ids: [1, 2, 3, 4, 5] };
  const distribution = { text: "查詢條件：關鍵字「詐騙」；本頁紀錄的轄區分布：臺中市 5 筆。", record_ids: [1, 2, 3, 4, 5] };
  const followup = { text: "答復中含會後追蹤承諾的 1 筆：王議員問詐騙。", record_ids: [2] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [2] };
  const answer = { kind: "template", sentences: [count, distribution, followup, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [qa.text, count.text, distribution.text, followup.text]);
});

test("llm answers are already ordered by the gateway", () => {
  const answer = {
    kind: "llm",
    sentences: [
      { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1] },
      { text: "答復中含會後追蹤承諾的 1 筆：周議員問交通。", record_ids: [1] },
    ],
  };
  assert.equal(chatLeadFirstAnswer(answer), answer);
});

test("answers not led by a count sentence stay unchanged", () => {
  const answer = {
    kind: "template",
    sentences: [
      { text: "在 2024-01-01 至 2024-12-31 期間查不到符合條件的紀錄，以下改列不限日期的結果：共找到 2 筆。", record_ids: [1] },
      { text: "答復中含會後追蹤承諾的 1 筆：陳議員問預算。", record_ids: [1] },
    ],
  };
  assert.equal(chatLeadFirstAnswer(answer), answer);
});

test("non-string text at index 1 falls back to the existing loop", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1] };
  const broken = { text: 7, record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：吳議員問裝備。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, broken, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences.map(sentence => sentence.text), [qa.text, count.text, broken.text]);
});

test("CHAT_INTENT_LEAD_PREFIXES is a frozen copy of the gateway prefixes", () => {
  assert.equal(Object.isFrozen(CHAT_INTENT_LEAD_PREFIXES), true);
  assert.ok(CHAT_INTENT_LEAD_PREFIXES.includes("答復中含會後追蹤承諾"));
  assert.equal(CHAT_INTENT_LEAD_PREFIXES.length, 14);
});
