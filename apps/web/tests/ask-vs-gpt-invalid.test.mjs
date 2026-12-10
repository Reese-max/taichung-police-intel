import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, summarize } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("summarize counts invalid verdicts separately", () => {
  assert.deepEqual(summarize([
    { category: "a", verdict: "win", fabricated: false },
    { category: "a", verdict: "invalid", fabricated: false },
    { category: "b", verdict: "loss", fabricated: true },
    { category: "b", verdict: "invalid", fabricated: false },
  ]), {
    overall: { n: 4, win: 1, tie: 0, loss: 1, invalid: 2, fabricated: 1 },
    byCategory: {
      a: { n: 2, win: 1, tie: 0, loss: 0, invalid: 1 },
      b: { n: 2, win: 0, tie: 0, loss: 1, invalid: 1 },
    },
    counted: true,
  });
});

test("summarize flags runs with too many invalid rows and empty input", () => {
  assert.equal(summarize([
    { category: "a", verdict: "invalid", fabricated: false },
    { category: "b", verdict: "invalid", fabricated: false },
    { category: "a", verdict: "win", fabricated: false },
  ]).counted, false);
  assert.deepEqual(summarize([]), {
    overall: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0, fabricated: 0 },
    byCategory: {},
    counted: false,
  });
  assert.throws(() => summarize([{ category: "x", verdict: "draw", fabricated: false }]), /BAD_VERDICT/);
});

test("main marks unjudgeable questions invalid without calling the judge", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-invalid-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n{"question":"今年乙","category":"a"}\n{"question":"今年丙","category":"a"}\n');
  const record = { id: 1, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/1" };
  const fetchImpl = async (url, options) => {
    const q = JSON.parse(options.body).question;
    return new Response(JSON.stringify({
      parser: { kind: q === "今年乙" ? "rules" : "llm" },
      records: [record],
      total: 1, total_capped: false, next_cursor: null,
    }), { status: 200 });
  };
  const judgeCalls = [];
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {},
    runGpt: async (q) => {
      if (q === "今年乙" || q === "今年丙") throw new Error("model_not_found");
      return "GPT:" + q;
    },
    now: () => new Date("2026-12-07T00:00:00Z"),
    judgeModel: "gemini-2.5-flash",
    judge: async (...args) => { judgeCalls.push(args); return { verdict: "win", reason: "ok" }; },
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.questions.map(r => r.verdict), ["win", "invalid", "invalid"]);
  assert.deepEqual(report.questions.map(r => r.reason), ["ok", "gpt_unavailable", "gpt_unavailable"]);
  assert.equal(judgeCalls.length, 1);
  assert.deepEqual(report.overall, { n: 3, win: 1, tie: 0, loss: 0, invalid: 2, fabricated: 0 });
  assert.deepEqual(report.overall_by_parser, {
    llm: { n: 2, win: 1, tie: 0, loss: 0, invalid: 1 },
    rules: { n: 1, win: 0, tie: 0, loss: 0, invalid: 1 },
  });
  assert.equal(report.counted, false);
});
