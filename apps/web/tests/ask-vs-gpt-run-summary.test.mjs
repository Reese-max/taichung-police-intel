import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("summary line counts losses and site error reasons", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-summary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log, sleep: async () => {}, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  const summaries = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:"));
  assert.equal(summaries.length, 1);
  const line = summaries[0];
  assert.ok(line.includes("n=2"));
  assert.ok(line.includes("loss=2"));
  assert.ok(line.includes("invalid=0"));
  assert.ok(line.includes("losses site_error=2"));
  assert.ok(line.includes("site_errors HTTP_503=2"));
  assert.ok(line.includes("invalid none"));
});

test("summary line counts invalid reasons when parser is not llm", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-summary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response('{"parser":{"kind":"rules","fallback_reason":"MODEL_TIMEOUT"},"records":[{"id":1}],"next_cursor":null}', { status: 200 });
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log, sleep: async () => {}, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  const summaries = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:"));
  assert.equal(summaries.length, 1);
  const line = summaries[0];
  assert.ok(line.includes("invalid=1"));
  assert.ok(line.includes("counted=false"));
  assert.ok(line.includes("site_errors none"));
  assert.ok(line.includes("invalid parser_not_llm:rules:MODEL_TIMEOUT=1"));
});

test("missing --out returns 2 and logs no summary line", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-summary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const rc = await main(["--questions", q, "--gpt-cache", cache], { log });
  assert.equal(rc, 2);
  assert.equal(logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:")).length, 0);
});
