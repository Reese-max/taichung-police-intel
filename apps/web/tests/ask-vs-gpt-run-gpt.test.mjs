import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { main } from "../../../eval/ask-vs-gpt/run.mjs";

test("GPT answers use the cache, refresh after expiry, and isolate failures", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-baseline-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl");
  const out = path.join(dir, "report.json");
  const cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"甲","category":"x"}\n{"question":"乙","category":"x"}\n');
  const args = ["--questions", questions, "--out", out, "--gpt-cache", cache];
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [{ id: 1 }], next_cursor: null, total: 1, total_capped: false }), { status: 200 });
  const options = { fetchImpl, evalToken: "t", log: () => {} };
  const calls = [];
  assert.equal(await main(args, { ...options, now: () => new Date("2026-12-07T00:00:00Z"), runGpt: async (q) => { calls.push(q); return "ANS " + q; } }), 0);
  assert.deepEqual(calls, ["甲", "乙"]);
  const saved = JSON.parse(await readFile(cache, "utf8"));
  assert.equal(saved.甲.answer, "ANS 甲");
  assert.equal(saved.甲.asked_at, "2026-12-07T00:00:00.000Z");
  let report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.questions.map(row => row.gpt), [
    { ok: true, answer: "ANS 甲", asked_at: "2026-12-07T00:00:00.000Z", cached: false },
    { ok: true, answer: "ANS 乙", asked_at: "2026-12-07T00:00:00.000Z", cached: false },
  ]);
  assert.equal(report.gpt_answered, 2);
  assert.equal(report.gpt_cached, 0);

  let called = false;
  assert.equal(await main(args, { ...options, now: () => new Date("2026-12-08T00:00:00Z"), runGpt: async () => { called = true; throw new Error("unexpected"); } }), 0);
  assert.equal(called, false);
  report = JSON.parse(await readFile(out, "utf8"));
  assert.ok(report.questions.every(row => row.gpt.cached === true));
  assert.equal(report.gpt_cached, 2);

  assert.equal(await main(args, { ...options, now: () => new Date("2026-12-20T00:00:00Z"), runGpt: async (q) => { if (q === "甲") throw new Error("boom"); return "NEW"; } }), 0);
  report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.questions[0].gpt, { ok: false, error: "boom" });
  assert.equal(report.questions[1].gpt.answer, "NEW");
  assert.equal(report.gpt_answered, 1);
});

test("invalid GPT cache stops before fetching or writing the report", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-invalid-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"甲","category":"x"}\n');
  await writeFile(cache, "not json");
  let called = false;
  const logs = [];
  assert.equal(await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl: async () => { called = true; }, evalToken: "t", log: (message) => logs.push(message), runGpt: async () => "unexpected",
  }), 2);
  assert.equal(called, false);
  assert.match(logs[0], /^GPT_CACHE_INVALID/);
  await assert.rejects(access(out), { code: "ENOENT" });
});

test("an empty question set still creates the GPT cache", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-empty-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, "");
  assert.equal(await main(["--questions", questions, "--out", out, "--gpt-cache", cache], { evalToken: "t", log: () => {}, runGpt: async () => { throw new Error("unexpected"); } }), 0);
  assert.deepEqual(JSON.parse(await readFile(cache, "utf8")), {});
});
