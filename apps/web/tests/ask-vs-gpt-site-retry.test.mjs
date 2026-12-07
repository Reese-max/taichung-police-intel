import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("transient fetch error is retried once and can recover", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) throw new Error("socket hang up");
    return new Response(JSON.stringify({ parser: { kind: "rules" }, records: [{ id: 1 }], next_cursor: null }), { status: 200 });
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [5000]);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].reason, "parser_not_llm:rules");
  assert.equal(report.site_retried, 1);
  assert.deepEqual(report.site_error_reasons, {});
});

test("persistent network failure retries once then reports site_error", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    throw new Error("offline");
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 2);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].verdict, "loss");
  assert.equal(report.questions[0].reason, "site_error");
  assert.equal(report.questions[0].site.error, "FETCH_ERROR: offline");
  assert.deepEqual(report.site_error_reasons, { FETCH_ERROR: 1 });
  assert.equal(report.site_retried, 1);
});

test("HTTP errors are not retried but still counted", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-retry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response("{}", { status: 503 });
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log: () => {}, sleep, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.site_error_reasons, { HTTP_503: 1 });
  assert.equal(report.site_retried, 0);
});
