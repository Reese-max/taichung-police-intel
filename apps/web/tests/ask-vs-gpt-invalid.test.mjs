import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, summarize, askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("summarize counts invalid rows separately from judged verdicts", () => {
  assert.deepEqual(summarize([
    { category: "a", verdict: "invalid", fabricated: true },
    { category: "a", verdict: "win", fabricated: false },
    { category: "b", verdict: "invalid", fabricated: false },
  ]), { overall: { n: 1, win: 1, tie: 0, loss: 0, fabricated: 0, invalid: 2 }, byCategory: {
    a: { n: 1, win: 1, tie: 0, loss: 0, invalid: 1 }, b: { n: 0, win: 0, tie: 0, loss: 0, invalid: 1 },
  } });
  assert.throws(() => summarize([{ category: "a", verdict: "skip" }]), /BAD_VERDICT/);
});

test("askSite sends x-eval-token only when the token is non-empty", async () => {
  const seen = [];
  const fetchImpl = async (url, options) => {
    seen.push(options.headers);
    return new Response(JSON.stringify({ parser: { kind: "llm" }, records: [] }), { status: 200 });
  };
  await askSite("x", { gatewayUrl: "https://gw.example", fetchImpl, evalToken: " tok " });
  assert.equal(seen[0]["x-eval-token"], "tok");
  await askSite("x", { gatewayUrl: "https://gw.example", fetchImpl, evalToken: "" });
  assert.equal(Object.hasOwn(seen[1], "x-eval-token"), false);
  await askSite("x", { gatewayUrl: "https://gw.example", fetchImpl });
  assert.equal(Object.hasOwn(seen[2], "x-eval-token"), false);
});

test("main marks non-llm parser rows invalid and reports eval_token_sent", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-invalid-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const fetchImpl = async (url, options) => JSON.parse(options.body).question === "甲"
    ? new Response(JSON.stringify({ parser: { kind: "llm" }, records: [] }), { status: 200 })
    : new Response(JSON.stringify({ parser: { kind: "rules", fallback_reason: "QUOTA" }, records: [] }), { status: 200 });
  const args = ["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example"];
  assert.equal(await main(args, { fetchImpl, evalToken: "tok", runGpt: async () => "stub", now: () => new Date("2026-12-07T00:00:00Z"), log: () => {} }), 0);
  const text = await readFile(out, "utf8");
  const report = JSON.parse(text);
  assert.equal(report.questions[0].verdict, "loss");
  assert.equal(report.questions[1].verdict, "invalid");
  assert.equal(report.questions[1].reason, "parser_not_llm");
  assert.equal(report.overall.n, 1);
  assert.equal(report.overall.invalid, 1);
  assert.equal(report.eval_token_sent, true);
  assert.equal(text.replaceAll("eval_token_sent", "").includes("tok"), false);
});
