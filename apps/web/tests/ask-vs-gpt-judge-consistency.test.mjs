import assert from "node:assert/strict";
import test from "node:test";

const { scoreQuestion } = await import(new URL("../../../eval/ask-vs-gpt/score.mjs", import.meta.url));

const site = () => ({ ok: true, records: [{ id: 1, official_url: "https://example.org/1" }] });
const gpt = { ok: true, answer: "a" };
const question = "q";

async function score(judgeResult) {
  return scoreQuestion({ question, site: site(), gpt }, { judgeModel: "gemini-2.5-flash", judge: async () => judgeResult });
}

test("scoreQuestion marks a loss verdict invalid when criteria favor site", async () => {
  const criteria = { correct: "site", complete: "site", cited: "site", fresh: "gpt" };
  const scored = await score({ verdict: "loss", reason: "x", criteria });
  assert.equal(scored.verdict, "invalid");
  assert.equal(scored.reason, "judge_inconsistent: verdict=loss site=3 gpt=1");
  assert.equal(scored.fabricated, false);
  assert.equal(scored.judge_model, "gemini-2.5-flash");
  assert.deepEqual(scored.criteria, criteria);
});

test("scoreQuestion marks a win verdict invalid when criteria favor gpt", async () => {
  const scored = await score({ verdict: "win", reason: "x", criteria: { correct: "gpt", complete: "gpt", cited: "tie", fresh: "site" } });
  assert.equal(scored.verdict, "invalid");
  assert.equal(scored.reason, "judge_inconsistent: verdict=win site=1 gpt=2");
});

test("scoreQuestion keeps a consistent loss verdict", async () => {
  const scored = await score({ verdict: "loss", reason: "x", criteria: { correct: "gpt", complete: "site", cited: "tie", fresh: "gpt" } });
  assert.equal(scored.verdict, "loss");
  assert.equal(scored.reason, "x");
});

test("scoreQuestion never marks a tie verdict inconsistent", async () => {
  const scored = await score({ verdict: "tie", reason: "x", criteria: { correct: "site", complete: "site", cited: "site", fresh: "site" } });
  assert.equal(scored.verdict, "tie");
});

test("scoreQuestion keeps the verdict when criteria are partial", async () => {
  const scored = await score({ verdict: "loss", reason: "x", criteria: { correct: "site", complete: "site", cited: "site" } });
  assert.equal(scored.verdict, "loss");
});

test("scoreQuestion keeps the verdict when criteria are missing", async () => {
  const scored = await score({ verdict: "win", reason: "x" });
  assert.equal(scored.verdict, "win");
});
