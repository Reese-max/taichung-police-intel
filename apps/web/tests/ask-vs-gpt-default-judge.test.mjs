import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, DEFAULT_JUDGE_MODEL } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

function withEnv(t, value) {
  const savedEnv = process.env.ASK_EVAL_JUDGE_MODEL;
  if (value === undefined) delete process.env.ASK_EVAL_JUDGE_MODEL;
  else process.env.ASK_EVAL_JUDGE_MODEL = value;
  t.after(() => {
    if (savedEnv === undefined) delete process.env.ASK_EVAL_JUDGE_MODEL;
    else process.env.ASK_EVAL_JUDGE_MODEL = savedEnv;
  });
}

async function setup(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-default-judge-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n');
  const judgeCalls = [];
  const fetchImpl = async () => new Response(JSON.stringify({
    parser: { kind: "llm" },
    records: [{ id: 1, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/1" }],
    total: 1, total_capped: false, next_cursor: null,
  }), { status: 200 });
  const run = async (extraArgs, options) => {
    const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache, ...extraArgs], {
      fetchImpl, log: () => {}, runGpt: async (q) => "GPT:" + q,
      now: () => new Date("2026-12-07T00:00:00Z"),
      judge: async (input, opts) => { judgeCalls.push({ input, opts }); return { verdict: "win", reason: "ok" }; },
      ...options,
    });
    return { code, report: JSON.parse(await readFile(out, "utf8")) };
  };
  return { run, judgeCalls };
}

test("DEFAULT_JUDGE_MODEL is gemini-2.5-flash", () => {
  assert.equal(DEFAULT_JUDGE_MODEL, "gemini-2.5-flash");
});

test("main judges with defaultJudgeModel when no flag or env is set", async (t) => {
  withEnv(t, undefined);
  const { run, judgeCalls } = await setup(t);
  const { code, report } = await run([], { defaultJudgeModel: "gemini-2.5-flash" });
  assert.equal(code, 0);
  assert.equal(judgeCalls.length, 1);
  assert.equal(judgeCalls[0].opts.model, "gemini-2.5-flash");
  assert.equal(report.judged, true);
  assert.equal(report.judge_model, "gemini-2.5-flash");
  assert.equal(report.questions[0].verdict, "win");
});

test("--judge-model flag wins over defaultJudgeModel", async (t) => {
  withEnv(t, undefined);
  const { run, judgeCalls } = await setup(t);
  const { code, report } = await run(["--judge-model", "kilo/qwen3-coder:free"], { defaultJudgeModel: "gemini-2.5-flash" });
  assert.equal(code, 0);
  assert.equal(judgeCalls.length, 1);
  assert.equal(judgeCalls[0].opts.model, "kilo/qwen3-coder:free");
  assert.equal(report.judge_model, "kilo/qwen3-coder:free");
});

test("ASK_EVAL_JUDGE_MODEL=none disables judging despite defaultJudgeModel", async (t) => {
  withEnv(t, "none");
  const { run, judgeCalls } = await setup(t);
  const { code, report } = await run([], { defaultJudgeModel: "gemini-2.5-flash" });
  assert.equal(code, 0);
  assert.equal(judgeCalls.length, 0);
  assert.equal(report.judged, false);
  assert.equal(report.judge_model, null);
  assert.equal(report.questions[0].reason, "not_judged");
  assert.equal(report.questions[0].verdict, "invalid");
});

test("--judge-model NONE disables judging despite defaultJudgeModel", async (t) => {
  withEnv(t, undefined);
  const { run, judgeCalls } = await setup(t);
  const { code, report } = await run(["--judge-model", "NONE"], { defaultJudgeModel: "gemini-2.5-flash" });
  assert.equal(code, 0);
  assert.equal(judgeCalls.length, 0);
  assert.equal(report.judged, false);
  assert.equal(report.judge_model, null);
  assert.equal(report.questions[0].reason, "not_judged");
  assert.equal(report.questions[0].verdict, "invalid");
});

test("main keeps not_judged behaviour without defaultJudgeModel", async (t) => {
  withEnv(t, undefined);
  const { run, judgeCalls } = await setup(t);
  const { code, report } = await run([], {});
  assert.equal(code, 0);
  assert.equal(judgeCalls.length, 0);
  assert.equal(report.judged, false);
  assert.equal(report.judge_model, null);
});

test("CLI entry point passes defaultJudgeModel: DEFAULT_JUDGE_MODEL", async () => {
  const source = await readFile(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url), "utf8");
  assert.ok(source.includes("defaultJudgeModel: DEFAULT_JUDGE_MODEL"));
});
