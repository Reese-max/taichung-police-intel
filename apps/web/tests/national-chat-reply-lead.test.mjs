import assert from "node:assert/strict";
import test from "node:test";
import { chatLeadFirstAnswer, CHAT_INTENT_LEAD_PREFIXES } from "../lib/national-chat.js";
import { TPE_REPLY_LINK_PREFIX, REPLY_GAP_PREFIX } from "../../../workers/query-gateway/src/national-reply-gap.js";
import { CATALOG_EVERY_DATE_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

test("CHAT_INTENT_LEAD_PREFIXES stays in sync with the gateway reply constants", () => {
  assert.ok(CHAT_INTENT_LEAD_PREFIXES.includes(TPE_REPLY_LINK_PREFIX));
  assert.ok(CHAT_INTENT_LEAD_PREFIXES.includes(REPLY_GAP_PREFIX));
  assert.ok(CHAT_INTENT_LEAD_PREFIXES.includes(CATALOG_EVERY_DATE_PREFIX));
});

test("the gateway's reply-link sentence at index 1 leads the answer", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const link = { text: TPE_REPLY_LINK_PREFIX + "本頁 2 筆中，0 筆官方頁面已附答復連結（本站未收錄答復內容）、2 筆同步時官方頁面未見答復連結。", record_ids: [1, 2] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [1] };
  const sentences = [count, link, qa];
  const answer = { kind: "template", sentences };
  const result = chatLeadFirstAnswer(answer);
  assert.notEqual(result, answer);
  assert.deepEqual(result.sentences, [link, count, qa]);
  assert.equal(result.sentences[0], link);
  assert.equal(result.sentences[1], count);
  assert.equal(result.sentences[2], qa);
  assert.deepEqual(answer.sentences, [count, link, qa]);
});

test("the gateway's reply-gap sentence at index 1 leads the answer", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const gap = { text: REPLY_GAP_PREFIX + "王議員 2 筆、李議員 1 筆，共 3 筆。", record_ids: [1, 2, 3] };
  const latest = { text: "日期最新的 2 筆：王議員問交通。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, gap, latest] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences, [gap, count, latest]);
});

test("the gateway's every-date sentence at index 1 leads the answer", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const everyDate = { text: CATALOG_EVERY_DATE_PREFIX + "共 2 個日期（2026-11-01～2026-11-02），每個日期都列名的議員：王議員。", record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問交通。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, everyDate, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences, [everyDate, count, qa]);
});

test("a reply-link sentence away from index 1 keeps the existing prefix order", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const distribution = { text: "查詢條件：關鍵字「詐騙」；本頁紀錄的轄區分布：臺北市 3 筆。", record_ids: [1, 2, 3] };
  const link = { text: TPE_REPLY_LINK_PREFIX + "本頁 2 筆中，0 筆官方頁面已附答復連結。", record_ids: [1, 2] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [1] };
  const answer = { kind: "template", sentences: [count, distribution, link, qa] };
  const result = chatLeadFirstAnswer(answer);
  assert.deepEqual(result.sentences, [qa, count, distribution, link]);
});

test("llm answers are already ordered by the gateway", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1] };
  const link = { text: TPE_REPLY_LINK_PREFIX + "本頁 2 筆中，0 筆官方頁面已附答復連結。", record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：王議員問詐騙。", record_ids: [1] };
  const answer = { kind: "llm", sentences: [count, link, qa] };
  assert.equal(chatLeadFirstAnswer(answer), answer);
});
