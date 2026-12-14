import assert from "node:assert/strict";
import test from "node:test";
import { verifyLlmAnswerSentences } from "../../../workers/query-gateway/src/national-ask.js";
import { checkAnswerSentences } from "../../../eval/ask-vs-gpt/mechanical.mjs";

const R1 = { id: 1, event_date: "2026-03-05", jurisdiction: "臺中市", title: "吳佩芸議員問警察局：路口 監視器", outcome: "已破獲35件詐騙案", case_number: "第4屆第3次定期會" };
const R2 = { id: 2, event_date: "2026-04-10", jurisdiction: "臺中市", title: "交通改善", outcome: "今年將增設 12 支監視器", case_number: "" };

test("verifyLlmAnswerSentences accepts quotes that differ only in whitespace", () => {
  assert.deepEqual(
    verifyLlmAnswerSentences([{ text: "警察局表示「已破獲 35 件詐騙案」。", record_ids: [1] }], [R1, R2]),
    [{ text: "警察局表示「已破獲 35 件詐騙案」。", record_ids: [1] }]);
  assert.deepEqual(
    verifyLlmAnswerSentences([{ text: "警察局答復「今年將增設12支監視器」。", record_ids: [2] }], [R1, R2]),
    [{ text: "警察局答復「今年將增設12支監視器」。", record_ids: [2] }]);
  assert.deepEqual(
    verifyLlmAnswerSentences([{ text: "議員問到「路口監視器」。", record_ids: [1] }], [R1, R2]),
    [{ text: "議員問到「路口監視器」。", record_ids: [1] }]);
});

test("verifyLlmAnswerSentences still rejects changed wording and whitespace-only quotes", () => {
  assert.equal(verifyLlmAnswerSentences([{ text: "警察局表示「已破獲 35 件竊盜案」。", record_ids: [1] }], [R1, R2]), null);
  assert.equal(verifyLlmAnswerSentences([{ text: "議員問到「 」。", record_ids: [1] }], [R1, R2]), null);
});

test("checkAnswerSentences applies the same whitespace-insensitive quote rule", () => {
  assert.deepEqual(
    checkAnswerSentences({ kind: "llm", sentences: [{ text: "警察局表示「已破獲 35 件詐騙案」。", record_ids: [1] }] }, [R1, R2]),
    { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(
    checkAnswerSentences({ kind: "llm", sentences: [{ text: "警察局表示「已破獲 35 件竊盜案」。", record_ids: [1] }] }, [R1, R2]),
    { uncited_sentences: 0, unsupported_tokens: 1 });
  assert.deepEqual(
    checkAnswerSentences({ kind: "llm", sentences: [{ text: "議員問到「 」。", record_ids: [1] }] }, [R1, R2]),
    { uncited_sentences: 0, unsupported_tokens: 1 });
});
