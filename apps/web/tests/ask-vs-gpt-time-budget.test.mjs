import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, resolveTimeBudgetMs, DEFAULT_TIME_BUDGET_MS } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("resolveTimeBudgetMs only accepts a positive integer string of seconds", () => {
  assert.equal(DEFAULT_TIME_BUDGET_MS, 8400000);
  for (const env of [{}, { ASK_EVAL_TIME_BUDGET_S: "" }, { ASK_EVAL_TIME_BUDGET_S: "0" }, { ASK_EVAL_TIME_BUDGET_S: "-5" }, { ASK_EVAL_TIME_BUDGET_S: "abc" }]) {
    assert.equal(resolveTimeBudgetMs(env), DEFAULT_TIME_BUDGET_MS);
  }
  assert.equal(resolveTimeBudgetMs({ ASK_EVAL_TIME_BUDGET_S: "600" }), 600000);
});

async function setupRun(t, { times, timeBudgetMs }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-budget-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n{"id":"Q03","question":"丙","category":"recent"}\n');
  const logged = [];
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls++;
    return new Response('{"parser":{"kind":"rules"},"records":[{"id":1}],"next_cursor":null}', { status: 200 });
  };
  let gptCalls = 0;
  const runGpt = async (question) => { gptCalls++; return "GPT:" + question; };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], {
    fetchImpl, runGpt, log: (...args) => { logged.push(args[0]); }, sleep: async () => {},
    now: () => new Date("2026-12-11T00:00:00Z"), clock: () => times.shift(), timeBudgetMs,
  });
  const report = JSON.parse(await readFile(out, "utf8"));
  return { rc, logged, report, fetchCalls, gptCalls };
}

test("run stops at the time budget and marks the remaining questions invalid", async (t) => {
  const { rc, logged, report, fetchCalls, gptCalls } = await setupRun(t, { times: [0, 100000, 200000], timeBudgetMs: 150000 });
  assert.equal(rc, 0);
  assert.equal(fetchCalls, 2);
  assert.equal(gptCalls, 2);
  assert.equal(report.questions.length, 3);
  const skipped = report.questions.find((row) => row.id === "Q03");
  assert.equal(skipped.verdict, "invalid");
  assert.equal(skipped.reason, "time_budget");
  assert.equal(report.overall.n, 3);
  assert.equal(report.invalid_reasons.time_budget, 1);
  assert.equal(report.partial, false);
  assert.ok(logged.some((line) => typeof line === "string" && line.startsWith("ask-vs-gpt time budget reached: skipped 1 of 3")));
});

test("run asks every question when the time budget is not reached", async (t) => {
  const { rc, report, fetchCalls } = await setupRun(t, { times: [0, 100000, 200000, 300000], timeBudgetMs: 1000000 });
  assert.equal(rc, 0);
  assert.equal(fetchCalls, 3);
  assert.equal(report.questions.length, 3);
  assert.ok(report.questions.every((row) => row.reason !== "time_budget"));
});
