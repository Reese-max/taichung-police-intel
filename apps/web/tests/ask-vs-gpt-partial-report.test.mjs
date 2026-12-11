import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("partial report is written after every question and finalized at the end", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-partial-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  let snapshot;
  const runGpt = async (prompt) => {
    if (prompt === "乙") snapshot = JSON.parse(await readFile(out, "utf8"));
    return "GPT:" + prompt;
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(snapshot.partial, true);
  assert.equal(snapshot.completed, 1);
  assert.equal(snapshot.total_questions, 2);
  assert.equal(snapshot.overall.n, 1);
  assert.equal(snapshot.questions.length, 1);
  assert.equal(snapshot.questions[0].id, "Q01");
  const final = JSON.parse(await readFile(out, "utf8"));
  assert.equal(final.partial, false);
  assert.equal(final.completed, 2);
  assert.equal(final.total_questions, 2);
  assert.equal(final.overall.n, 2);
  assert.equal(final.overall.loss, 2);
  await assert.rejects(access(out + ".tmp"));
});

test("empty questions file still writes a final report", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-partial-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, "");
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (q) => "GPT:" + q, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.partial, false);
  assert.equal(report.completed, 0);
  assert.equal(report.total_questions, 0);
});

test("partial report includes the preview summary for questions done so far", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-partial-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  let snapshot;
  const runGpt = async (prompt) => {
    if (prompt === "乙") snapshot = JSON.parse(await readFile(out, "utf8"));
    return "GPT:" + prompt;
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--preview-endpoint", "https://preview.example", "--judge-model", "none"], { fetchImpl, runGpt, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(snapshot.partial, true);
  assert.equal(snapshot.preview.overall.n, 1);
  const final = JSON.parse(await readFile(out, "utf8"));
  assert.equal(final.partial, false);
  assert.equal(final.preview.overall.n, 2);
});
