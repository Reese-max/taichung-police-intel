import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("transient codex exit failure is retried once and can recover", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-gpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [{ id: 1 }], next_cursor: null }), { status: 200 });
  let calls = 0;
  const runGpt = async () => {
    calls++;
    if (calls === 1) throw new Error("CODEX_EXIT_1: boom");
    return "GPT答案";
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [5000]);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.gpt_retried, 1);
  assert.equal(report.questions[0].gpt.ok, true);
  assert.equal(report.questions[0].reason, "not_judged");
  assert.deepEqual(report.gpt_error_reasons, {});
});

test("persistent codex exit failure retries once then reports gpt_unavailable", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-gpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [{ id: 1 }], next_cursor: null }), { status: 200 });
  let calls = 0;
  const runGpt = async () => {
    calls++;
    throw new Error("CODEX_EXIT_2: x");
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 2);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].reason, "gpt_unavailable");
  assert.equal(report.questions[0].gpt.error, "CODEX_EXIT_2: x");
  assert.equal(report.gpt_retried, 1);
  assert.deepEqual(report.gpt_error_reasons, { CODEX_EXIT_2: 1 });
});

test("non-transient gpt errors are not retried but still counted", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-gpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [{ id: 1 }], next_cursor: null }), { status: 200 });
  let calls = 0;
  const runGpt = async () => {
    calls++;
    throw new Error("CODEX_TIMEOUT");
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.gpt_retried, 0);
  assert.deepEqual(report.gpt_error_reasons, { CODEX_TIMEOUT: 1 });
});
