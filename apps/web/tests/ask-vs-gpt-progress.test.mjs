import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("progress lines are emitted per question with site error status and elapsed seconds", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-progress-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  const times = [1000, 4000, 9000];
  const clock = () => times.shift();
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z"), clock });
  assert.equal(rc, 0);
  const progress = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt progress:"));
  assert.deepEqual(progress, [
    "ask-vs-gpt progress: 1/2 id=Q01 site=HTTP_503 gpt=ok verdict=loss reason=site_error elapsed_s=3",
    "ask-vs-gpt progress: 2/2 id=Q02 site=HTTP_503 gpt=ok verdict=loss reason=site_error elapsed_s=8",
  ]);
  const summaryIndex = logged.findIndex((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:"));
  assert.ok(summaryIndex >= 0);
  for (const line of progress) assert.ok(logged.indexOf(line) < summaryIndex);
});

test("progress line reports gpt=cached on a second run sharing the same cache", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-progress-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const fetchImpl = async () => new Response('{"parser":{"kind":"rules"},"records":[{"id":1}],"next_cursor":null}', { status: 200 });
  const run = async () => {
    const logged = [];
    const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log: (...args) => { logged.push(args[0]); }, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
    assert.equal(rc, 0);
    return logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt progress:"));
  };
  const first = await run();
  assert.match(first[0], /^ask-vs-gpt progress: 1\/1 id=Q01 site=ok gpt=ok verdict=invalid reason=not_judged elapsed_s=\d+$/);
  const second = await run();
  assert.ok(second[0].includes("gpt=cached"));
});

test("empty questions file logs no progress lines", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-progress-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, "");
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt progress:")).length, 0);
});
