import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatConversationCopyText } from "../lib/national-chat-export.js";

function buildTurn(kind) {
  return {
    id: 1,
    question: "臺中市酒駕質詢",
    status: "done",
    error: "",
    data: {
      answer: {
        kind,
        sentences: [
          { text: "共找到 2 筆符合條件的紀錄。", record_ids: [1, 2] },
          { text: "日期最新的一筆是2025-03-04「酒駕質詢」。", record_ids: [1] },
        ],
      },
      records: [
        { id: 1, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
        { id: 2, title: "酒駕取締", event_date: "2025-01-02", official_url: "https://example.gov.tw/b" },
      ],
    },
  };
}

test("chatConversationCopyText copies template answers in the lead-first order shown on screen", () => {
  const result = chatConversationCopyText([buildTurn("template")]);
  const lines = result.split("\n");
  assert.ok(lines.includes("1. 日期最新的一筆是2025-03-04「酒駕質詢」。"));
  assert.ok(lines.includes("2. 共找到 2 筆符合條件的紀錄。"));
  assert.ok(lines.indexOf("1. 日期最新的一筆是2025-03-04「酒駕質詢」。") < lines.indexOf("2. 共找到 2 筆符合條件的紀錄。"));
});

test("chatConversationCopyText keeps the original order for llm answers", () => {
  const result = chatConversationCopyText([buildTurn("llm")]);
  const lines = result.split("\n");
  assert.ok(lines.includes("1. 共找到 2 筆符合條件的紀錄。"));
  assert.ok(lines.includes("2. 日期最新的一筆是2025-03-04「酒駕質詢」。"));
});

test("national ask page copies a single turn in the lead-first order shown on screen", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("answerCopyText(turn.question, chatLeadFirstAnswer(turn.data?.answer), turn.data?.records)"));
});
