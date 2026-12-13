import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { leadIntentSentence, INTENT_LEAD_PREFIXES } from "../../../workers/query-gateway/src/national-lead.js";
import { CHAT_INTENT_LEAD_PREFIXES } from "../lib/national-chat.js";

test("INTENT_LEAD_PREFIXES mirrors CHAT_INTENT_LEAD_PREFIXES and is frozen", () => {
  assert.deepEqual([...INTENT_LEAD_PREFIXES], [...CHAT_INTENT_LEAD_PREFIXES]);
  assert.ok(Object.isFrozen(INTENT_LEAD_PREFIXES));
});

test("leadIntentSentence swaps the count sentence behind an intent lead", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const followup = { text: "答復中含會後追蹤承諾的 1 筆：…", record_ids: [2] };
  const qa = { text: "質詢問答（依日期由新到舊）：…", record_ids: [1] };
  const input = [count, followup, qa];
  const result = leadIntentSentence(input);
  assert.deepEqual(result, [followup, count, qa]);
  assert.ok(result[0] === followup);
  assert.ok(input[0] === count);
});

test("leadIntentSentence swaps a page-count lead too", () => {
  const count = { text: "本頁列出 3 筆符合條件的紀錄。", record_ids: [1, 2, 3] };
  const intent = { text: "依本頁質詢問答排序，議員較常問警察局的警政詞：…", record_ids: [1] };
  const qa = { text: "質詢問答（依日期由新到舊）：…", record_ids: [2] };
  const result = leadIntentSentence([count, intent, qa]);
  assert.deepEqual(result, [intent, count, qa]);
});

test("leadIntentSentence leaves non-intent second sentences unchanged", () => {
  const count = { text: "共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const distribution = { text: "本頁紀錄的轄區分布：臺中市 3 筆。", record_ids: [1, 2, 3] };
  const input = [count, distribution];
  assert.ok(leadIntentSentence(input) === input);
});

test("leadIntentSentence leaves the dropped-date-range count sentence first", () => {
  const count = { text: "在 2025-01-01 至 2025-12-31 期間查不到符合條件的紀錄，以下改列不限日期的結果：共找到 3 筆符合條件的紀錄，本頁列出 3 筆。", record_ids: [1, 2, 3] };
  const intent = { text: "答復中含會後追蹤承諾的 1 筆：…", record_ids: [2] };
  const input = [count, intent];
  assert.ok(leadIntentSentence(input) === input);
});

test("leadIntentSentence leaves a caveat first sentence unchanged", () => {
  const caveat = { text: "本站議會資料目前只收錄六都…", record_ids: [] };
  const intent = { text: "答復中含會後追蹤承諾的 1 筆：…", record_ids: [2] };
  const input = [caveat, intent];
  assert.ok(leadIntentSentence(input) === input);
});

test("leadIntentSentence returns short or non-array inputs unchanged", () => {
  const single = [{ text: "共找到 1 筆符合條件的紀錄。", record_ids: [1] }];
  assert.ok(leadIntentSentence(single) === single);
  assert.ok(leadIntentSentence(null) === null);
  assert.ok(leadIntentSentence("x") === "x");
});

test("national-ask.js applies leadIntentSentence after the everyDate splice", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes('import { leadIntentSentence } from "./national-lead.js";'));
  const call = source.indexOf("answer.sentences = leadIntentSentence(answer.sentences);");
  assert.ok(call !== -1);
  const splice = source.indexOf("if (everyDate !== null) answer.sentences.splice(1, 0, everyDate);");
  const note = source.indexOf("let uncoveredNote = null;");
  assert.ok(splice !== -1 && note !== -1);
  assert.ok(call > splice && call < note);
});
