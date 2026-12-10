import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, readQuestions, summarize, askSite, parseArgs } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("summarize counts verdicts and categories", () => {
  assert.deepEqual(summarize([
    { category: "recent", verdict: "win", fabricated: false },
    { category: "recent", verdict: "loss", fabricated: true },
    { category: "count", verdict: "tie", fabricated: false },
  ]), { overall: { n: 3, win: 1, tie: 1, loss: 1, invalid: 0, fabricated: 1 }, byCategory: {
    recent: { n: 2, win: 1, tie: 0, loss: 1, invalid: 0 }, count: { n: 1, win: 0, tie: 1, loss: 0, invalid: 0 },
  }, counted: true });
  assert.throws(() => summarize([{ category: "x", verdict: "draw", fabricated: false }]), /BAD_VERDICT/);
});

test("readQuestions validates JSONL and preserves ids", () => {
  assert.deepEqual(readQuestions('{"id":"Q01","question":"甲","category":"recent"}\n\n{"id":"Q02","question":"乙","category":"count"}\n'), [
    { id: "Q01", question: "甲", category: "recent" }, { id: "Q02", question: "乙", category: "count" },
  ]);
  assert.throws(() => readQuestions('{"question":"甲"}'), /QUESTIONS_INVALID line/);
  assert.deepEqual(readQuestions('\n{"question":"甲","category":"x"}')[0].id, "#1");
  assert.throws(() => readQuestions('\n{'), /QUESTIONS_INVALID line 2/);
});

test("main queries sequentially and writes conservative results", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"count"}\n');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return JSON.parse(options.body).question === "甲"
      ? new Response(JSON.stringify({ parser: { kind: "rules" }, records: [{ id: 5 }, { id: 7 }], next_cursor: null, total: 2, total_capped: false }), { status: 200 })
      : new Response("{}", { status: 503 });
  };
  const args = ["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example"];
  assert.equal(await main(args, { fetchImpl, now: () => new Date("2026-12-07T00:00:00Z"), runGpt: async (q) => "GPT:" + q }), 0);
  assert.equal(calls.length, 2);
  for (const [index, question] of ["甲", "乙"].entries()) {
    assert.equal(calls[index].url, "https://gw.example/national/ask");
    assert.equal(calls[index].options.method, "POST");
    assert.deepEqual(JSON.parse(calls[index].options.body), { question });
  }
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.overall, { n: 2, win: 0, tie: 0, loss: 1, invalid: 1, fabricated: 0 });
  assert.deepEqual(report.byCategory, { recent: { n: 1, win: 0, tie: 0, loss: 0, invalid: 1 }, count: { n: 1, win: 0, tie: 0, loss: 1, invalid: 0 } });
  assert.equal(report.judged, false);
  assert.deepEqual(report.questions[0].site.record_ids, [5, 7]);
  assert.equal(report.questions[0].site.total, 2);
  assert.equal(report.questions[0].reason, "not_judged");
  assert.deepEqual(report.overall_by_parser, {
    llm: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 },
    rules: { n: 1, win: 0, tie: 0, loss: 0, invalid: 1 },
  });
  assert.deepEqual(report.questions[1].site, { ok: false, error: "HTTP_503" });
  assert.equal(report.questions[1].reason, "site_error");
  let savedCache = JSON.parse(await readFile(cache, "utf8"));
  assert.equal(savedCache["甲"].answer, "GPT:甲");
  assert.equal(savedCache["乙"].answer, "GPT:乙");
  await writeFile(cache, '{"k":1}');
  assert.equal(await main(args, { fetchImpl, runGpt: async (q) => "GPT:" + q }), 0);
  savedCache = JSON.parse(await readFile(cache, "utf8"));
  assert.equal(savedCache.k, 1);
  assert.equal(savedCache["甲"].answer, "GPT:甲");
  assert.equal(savedCache["乙"].answer, "GPT:乙");
});

test("missing required flag returns 2 without fetching or writing", async () => {
  let called = false;
  assert.equal(await main(["--questions", "q", "--gpt-cache", "cache"], { fetchImpl: () => { called = true; }, log: () => {}, runGpt: async (q) => "GPT:" + q }), 2);
  assert.equal(called, false);
  assert.throws(() => parseArgs(["--questions", "q", "--out", "--gpt-cache", "cache"]), (error) => error.message.startsWith("USAGE"));
});

test("askSite handles fetch failures and invalid JSON", async () => {
  assert.deepEqual(await askSite("x", { gatewayUrl: "https://gw.example", fetchImpl: async () => { throw new Error("offline"); } }), { ok: false, error: "FETCH_ERROR: offline" });
  assert.deepEqual(await askSite("x", { gatewayUrl: "https://gw.example", fetchImpl: async () => new Response("invalid") }), { ok: false, error: "BAD_JSON" });
});
