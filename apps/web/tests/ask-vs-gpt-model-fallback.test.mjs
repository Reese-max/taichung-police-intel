import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));
const { runCodex, FALLBACK_MODEL } = await import(new URL("../../../eval/ask-vs-gpt/gpt-baseline.mjs", import.meta.url));

test("runCodex passes -m only when a model is given", async () => {
  const calls = [];
  const spawnImpl = (cmd, args) => {
    calls.push(args);
    const child = new EventEmitter();
    child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => {};
    setImmediate(() => { child.stdout.emit("data", Buffer.from("ok")); child.emit("close", 0); });
    return child;
  };
  await runCodex("q", { spawnImpl, platform: "linux" });
  await runCodex("q", { spawnImpl, platform: "linux", model: "gpt-x" });
  assert.equal(calls[0].includes("-m"), false);
  assert.deepEqual(calls[1].slice(0, 4), ["--search", "exec", "-m", "gpt-x"]);
});

test("main retries a refused model once with the fallback model and marks the row", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-fallback-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "q.jsonl"), out = path.join(dir, "r.json"), cache = path.join(dir, "c.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n{"question":"今年乙","category":"a"}\n');
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [], total: 0, total_capped: false, next_cursor: null }), { status: 200 });
  const calls = [];
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {}, sleep: async () => {}, judgeModel: "gemini-2.5-flash",
    judge: async () => ({ verdict: "win", reason: "ok" }),
    now: () => new Date("2026-12-09T00:00:00Z"),
    runGpt: async (q, opts) => {
      calls.push([q, opts?.model]);
      if (q === "今年甲" && !opts?.model) throw new Error("CODEX_EXIT_1: The 'gpt-6.1-terra' model is not supported when using Codex with a ChatGPT account.");
      return "GPT:" + q;
    },
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(calls, [["今年甲", undefined], ["今年甲", FALLBACK_MODEL], ["今年乙", undefined]]);
  assert.equal(FALLBACK_MODEL, "gpt-6-sol");
  assert.equal(report.questions[0].gpt.ok, true);
  assert.equal(report.questions[0].gpt.fallback_model, "gpt-6-sol");
  assert.equal(report.questions[0].gpt.primary_error, "CODEX_EXIT_1: The 'gpt-6.1-terra' model is not supported when using Codex with a ChatGPT account.");
  assert.equal(report.questions[1].gpt.fallback_model, undefined);
  assert.equal(report.questions[1].gpt.primary_error, undefined);
  assert.equal(report.gpt_answered, 2);
  const cached = JSON.parse(await readFile(cache, "utf8"));
  assert.equal(Object.hasOwn(cached, "今年甲"), false);
  assert.equal(Object.hasOwn(cached, "今年乙"), true);
});

test("main retries any CODEX_EXIT failure once with the fallback model", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-fallback-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "q.jsonl"), out = path.join(dir, "r.json"), cache = path.join(dir, "c.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n');
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [], total: 0, total_capped: false, next_cursor: null }), { status: 200 });
  const calls = [];
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {}, sleep: async () => {}, judgeModel: "gemini-2.5-flash",
    judge: async () => ({ verdict: "win", reason: "ok" }),
    now: () => new Date("2026-12-10T00:00:00Z"),
    runGpt: async (q, opts) => {
      calls.push([q, opts?.model]);
      if (!opts?.model) throw new Error("CODEX_EXIT_1: boom");
      return "GPT:" + q;
    },
  });
  assert.equal(code, 0);
  assert.deepEqual(calls, [["今年甲", undefined], ["今年甲", "gpt-6-sol"]]);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].gpt.ok, true);
  assert.equal(report.questions[0].gpt.fallback_model, "gpt-6-sol");
  assert.equal(report.questions[0].gpt.primary_error, "CODEX_EXIT_1: boom");
  assert.equal(report.gpt_retried, 1);
  assert.equal(report.gpt_answered, 1);
});

test("main keeps both errors when the default and the fallback model both fail", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-fallback-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "q.jsonl"), out = path.join(dir, "r.json"), cache = path.join(dir, "c.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n');
  const fetchImpl = async () => new Response(JSON.stringify({ parser: { kind: "llm" }, records: [], total: 0, total_capped: false, next_cursor: null }), { status: 200 });
  const calls = [];
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {}, sleep: async () => {}, judgeModel: "gemini-2.5-flash",
    judge: async () => ({ verdict: "win", reason: "ok" }),
    now: () => new Date("2026-12-10T00:00:00Z"),
    runGpt: async (q, opts) => {
      calls.push([q, opts?.model]);
      if (!opts?.model) throw new Error("CODEX_EXIT_1: primary blew up");
      throw new Error("CODEX_EXIT_1: fallback blew up");
    },
  });
  assert.equal(code, 0);
  assert.deepEqual(calls, [["今年甲", undefined], ["今年甲", "gpt-6-sol"]]);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].verdict, "invalid");
  assert.equal(report.questions[0].reason, "gpt_unavailable");
  assert.equal(report.questions[0].gpt.ok, false);
  assert.equal(report.questions[0].gpt.error, "CODEX_EXIT_1: fallback blew up");
  assert.equal(report.questions[0].gpt.primary_error, "CODEX_EXIT_1: primary blew up");
  assert.equal(report.questions[0].gpt.fallback_model, "gpt-6-sol");
  assert.equal(report.gpt_retried, 1);
  assert.equal(report.gpt_answered, 0);
});
