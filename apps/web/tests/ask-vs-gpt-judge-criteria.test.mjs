import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { buildJudgePrompt, parseJudgeVerdict } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { scoreQuestion } = await import(new URL("../../../eval/ask-vs-gpt/score.mjs", import.meta.url));
const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("buildJudgePrompt asks for a per-criterion verdict", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] } });
  const lines = prompt.split("\n");
  const rubric = lines.indexOf("【評分標準】");
  assert.notEqual(rubric, -1);
  const judgeLine = lines[rubric + 6];
  assert.ok(judgeLine.startsWith("請以本站的角度評判"));
  assert.ok(judgeLine.includes('"correct":"site|gpt|tie"'));
  assert.ok(judgeLine.includes('"complete":"site|gpt|tie"'));
  assert.ok(judgeLine.includes('"cited":"site|gpt|tie"'));
  assert.ok(judgeLine.includes('"fresh":"site|gpt|tie"'));
});

test("parseJudgeVerdict keeps normalized per-criterion verdicts", () => {
  const parsed = parseJudgeVerdict('{"verdict":"loss","correct":"GPT","complete":" site ","cited":"tie","fresh":"maybe","reason":"r"}');
  assert.deepEqual(parsed, { verdict: "loss", reason: "r", overridden: null, criteria: { correct: "gpt", complete: "site", cited: "tie" } });
});

test("parseJudgeVerdict adds no criteria property when none are valid", () => {
  const parsed = parseJudgeVerdict('{"verdict":"win","reason":"r"}');
  assert.equal(Object.hasOwn(parsed, "criteria"), false);
});

test("scoreQuestion copies only valid criteria keys", async () => {
  const site = { ok: true, records: [{ id: 1, official_url: "https://example.org/1" }] };
  const gpt = { ok: true, answer: "a" };
  const judge = async () => ({ verdict: "loss", reason: "x", criteria: { correct: "gpt", fresh: "site", bogus: "gpt", cited: "nope" } });
  const scored = await scoreQuestion({ question: "q", site, gpt }, { judgeModel: "gemini-2.5-flash", judge });
  assert.deepEqual(scored.criteria, { correct: "gpt", fresh: "site" });
});

test("scoreQuestion adds no criteria property when the judge has none", async () => {
  const site = { ok: true, records: [{ id: 1, official_url: "https://example.org/1" }] };
  const gpt = { ok: true, answer: "a" };
  const scored = await scoreQuestion({ question: "q", site, gpt }, { judgeModel: "gemini-2.5-flash", judge: async () => ({ verdict: "win", reason: "x" }) });
  assert.equal(Object.hasOwn(scored, "criteria"), false);
});

test("main aggregates a loss breakdown from row criteria", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-criteria-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, ["今年甲", "今年乙", "今年丙", "今年丁"].map(q => JSON.stringify({ question: q, category: "a" })).join("\n") + "\n");
  const fetchImpl = async (url, options) => {
    const q = JSON.parse(options.body).question;
    if (q === "今年丙") return new Response("{}", { status: 503 });
    return new Response(JSON.stringify({
      parser: { kind: "llm" },
      records: [{ id: 1, event_date: "2026-11-01", official_url: "https://example.org/1" }],
      total: 1, total_capped: false, next_cursor: null,
    }), { status: 200 });
  };
  const judge = async (input) => ({
    "今年甲": { verdict: "loss", reason: "x", criteria: { correct: "gpt", complete: "gpt" } },
    "今年乙": { verdict: "loss", reason: "x", criteria: { correct: "gpt" } },
    "今年丁": { verdict: "win", reason: "x", criteria: { cited: "gpt" } },
  })[input.question];
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {}, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"), judgeModel: "gemini-2.5-flash", judge,
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.loss_breakdown, { site_error: 1, fabricated: 0, judged: 2, criteria_gpt: { correct: 2, complete: 1, cited: 1, fresh: 0 } });
  assert.deepEqual(report.questions[0].criteria, { correct: "gpt", complete: "gpt" });
});
