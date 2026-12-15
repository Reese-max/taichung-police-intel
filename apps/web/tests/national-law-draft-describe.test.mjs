import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";
import { chatNoAnswerMessage } from "../lib/national-chat.js";

test("describeFilters names the record type for police_law_draft", () => {
  assert.equal(
    describeFilters({ kind: "police_law_draft" }),
    "查詢條件：轄區不限、類型 警政署法規草案預告");
  assert.equal(
    describeFilters({ q: "槍砲", kind: "police_law_draft" }),
    "查詢條件：關鍵字「槍砲」、轄區不限、類型 警政署法規草案預告");
});

test("buildAskAnswer names the record type in the empty-result sentence", () => {
  assert.ok(
    buildAskAnswer([], { filters: { kind: "police_law_draft" } }).sentences[0].text
      .startsWith("查詢條件：轄區不限、類型 警政署法規草案預告"));
});

test("chatNoAnswerMessage suggests dropping the type limit for police_law_draft", () => {
  const message = chatNoAnswerMessage({
    filters: { q: "槍砲", jurisdiction: "全國", kind: "police_law_draft" },
    records: [],
  });
  assert.ok(message.includes("不限資料類型"));
  assert.ok(!message.includes("不指定縣市"));
  assert.ok(!message.includes("指定縣市再問"));
});

test("chatNoAnswerMessage still suggests a city for other kinds", () => {
  const message = chatNoAnswerMessage({
    filters: { q: "監視器", kind: "tender" },
    records: [],
  });
  assert.ok(message.includes("指定縣市再問"));
});
