import assert from "node:assert/strict";
import test from "node:test";
import { getGptAnswer, isCodexErrorText } from "../../../eval/ask-vs-gpt/gpt-baseline.mjs";

const now = Date.parse("2026-12-07T00:00:00Z");

test("isCodexErrorText detects codex error text", () => {
  assert.equal(isCodexErrorText("ERROR: stream error: model_not_found"), true);
  assert.equal(isCodexErrorText('{"detail":"model_not_found"}'), true);
  assert.equal(isCodexErrorText("高雄市議會最近有三件詐騙提案。"), false);
  assert.equal(isCodexErrorText(""), false);
  assert.equal(isCodexErrorText(null), false);
  assert.equal(isCodexErrorText("甲".repeat(2001) + "model_not_found"), false);
});

test("error text from run is rejected and not cached", async () => {
  const cache = {};
  await assert.rejects(
    getGptAnswer("題目", { cache, now, run: () => "ERROR: model_not_found" }),
    (error) => error.message.startsWith("GPT_ERROR_TEXT"),
  );
  assert.deepEqual(cache, {});
});

test("cached error text is treated as missing and re-asked", async () => {
  const cache = { 題目: { answer: "ERROR: model_not_found", asked_at: "2026-12-06T00:00:00Z" } };
  const calls = [];
  const result = await getGptAnswer("題目", { cache, now, run: (q) => { calls.push(q); return "新答案"; } });
  assert.deepEqual(result, { answer: "新答案", asked_at: "2026-12-07T00:00:00.000Z", cached: false });
  assert.deepEqual(calls, ["題目"]);
  assert.equal(cache.題目.answer, "新答案");
});

test("fresh normal cache entry is still returned", async () => {
  const cache = { 題目: { answer: "正常答案", asked_at: "2026-12-06T00:00:00Z" } };
  const result = await getGptAnswer("題目", { cache, now, run: () => { throw new Error("should not run"); } });
  assert.deepEqual(result, { answer: "正常答案", asked_at: "2026-12-06T00:00:00Z", cached: true });
});
