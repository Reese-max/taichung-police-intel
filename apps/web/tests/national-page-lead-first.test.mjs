import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatLeadFirstAnswer } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national page imports chatLeadFirstAnswer from national-chat.js", () => {
  assert.ok(page.includes('import { CHAT_ASK_TIMEOUT_MS, chatLeadFirstAnswer } from "../../lib/national-chat.js";'));
});

test("national page derives leadAnswer via chatLeadFirstAnswer", () => {
  assert.ok(page.includes("const leadAnswer = results?.answer ? chatLeadFirstAnswer(results.answer) : null;"));
});

test("national answer box renders leadAnswer.sentences so the question-specific sentence shows first", () => {
  assert.ok(page.includes("leadAnswer.sentences.map((sentence, index) =>"));
  assert.ok(!page.includes("results.answer.sentences.map("));
});

test("national copyAnswer copies leadAnswer so copied text matches the screen order", () => {
  assert.ok(page.includes("answerCopyText(results?.question, leadAnswer, results?.records)"));
  assert.ok(!page.includes("answerCopyText(results?.question, results?.answer, results?.records)"));
});

test("chatLeadFirstAnswer moves the question-specific sentence ahead of the aggregate count", () => {
  const answer = {
    kind: "template",
    sentences: [
      { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [] },
      { text: "答復中含會後追蹤承諾的 1 筆：…", record_ids: [5] },
    ],
  };
  const lead = chatLeadFirstAnswer(answer);
  assert.ok(lead.sentences[0].text.startsWith("答復中含會後追蹤承諾"));
  assert.ok(lead.sentences[1].text.startsWith("共找到 3 筆"));
});
