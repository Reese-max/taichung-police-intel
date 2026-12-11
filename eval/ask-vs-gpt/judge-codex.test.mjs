import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runJudgeCli } from "./judge-runner.mjs";
import { assertCrossFamilyJudge, parseJudgeVerdict } from "./judge.mjs";
import { main } from "./run.mjs";

const prompt = "問題：今年甲\n【評分標準】...";

function fakeSpawn({ stdout = "", stderr = "", code = 0, writeLastMessage } = {}) {
  const calls = [];
  const written = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { end(data) { written.push(data); } };
    child.kill = () => { child.emit("close", 143); };
    setImmediate(() => {
      if (writeLastMessage !== undefined) {
        const oIndex = args.indexOf("-o");
        assert.ok(oIndex >= 0, "-o flag present");
        fs.writeFileSync(args[oIndex + 1], writeLastMessage, "utf8");
      }
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", code);
    });
    return child;
  };
  return { spawnImpl, calls, written };
}

function withSameFamilyEnv(t, value) {
  const saved = process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE;
  if (value === undefined) delete process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE;
  else process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE = value;
  t.after(() => {
    if (saved === undefined) delete process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE;
    else process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE = saved;
  });
}

function okFetch() {
  return async () => new Response(JSON.stringify({
    parser: { kind: "llm" },
    records: [{ id: 1, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/1" }],
    total: 1, total_capped: false, next_cursor: null,
  }), { status: 200 });
}

async function setupRun(t, questionCount = 1) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "judge-codex-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  const lines = Array.from({ length: questionCount }, (_, i) => `{"question":"今年題${i}","category":"a"}`);
  await writeFile(questions, lines.join("\n") + "\n");
  const logged = [];
  return { questions, out, cache, logged, log: (...a) => logged.push(a[0]) };
}

test("codex judge spawns codex exec, reads stdin prompt, and returns a parsed verdict", async (t) => {
  withSameFamilyEnv(t, "1");
  const fake = fakeSpawn({ stdout: 'noise\n{"verdict":"win","reason":"本站有官方連結","correct":"site","complete":"tie","cited":"site","fresh":"tie"}' });
  const text = await runJudgeCli(prompt, { model: "gpt-6-sol", cli: "codex", spawnImpl: fake.spawnImpl, platform: "linux" });
  assert.equal(fake.calls[0].command, "codex");
  const args = fake.calls[0].args;
  assert.equal(args[0], "exec");
  assert.equal(args[args.indexOf("-m") + 1], "gpt-6-sol");
  assert.ok(args.includes("--skip-git-repo-check"));
  assert.equal(args[args.indexOf("-s") + 1], "read-only");
  assert.equal(fake.calls[0].options.stdio[0], "pipe");
  assert.deepEqual(fake.written, [prompt]);
  const verdict = parseJudgeVerdict(text, { fabricated: false });
  assert.equal(verdict.verdict, "win");
  assert.equal(verdict.criteria.cited, "site");
});

test("codex judge prefers --output-last-message content over stdout noise", async (t) => {
  withSameFamilyEnv(t, "1");
  const fake = fakeSpawn({ stdout: "session logs", writeLastMessage: '{"verdict":"loss","reason":"幻造連結"}' });
  const text = await runJudgeCli(prompt, { model: "gpt-6-sol", cli: "codex", spawnImpl: fake.spawnImpl, platform: "linux" });
  assert.equal(text, '{"verdict":"loss","reason":"幻造連結"}');
  assert.equal(parseJudgeVerdict(text, { fabricated: false }).verdict, "loss");
});

test("gpt-family judge is rejected without the env var and accepted only when it is exactly 1", async (t) => {
  withSameFamilyEnv(t, undefined);
  const fake = fakeSpawn({ stdout: '{"verdict":"win"}' });
  assert.throws(() => assertCrossFamilyJudge("gpt-6-sol"), /JUDGE_SAME_FAMILY/);
  await assert.rejects(
    runJudgeCli(prompt, { model: "gpt-6-sol", cli: "codex", spawnImpl: fake.spawnImpl, platform: "linux" }),
    /JUDGE_SAME_FAMILY/);
  assert.equal(fake.calls.length, 0);
  process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE = "true";
  await assert.rejects(
    runJudgeCli(prompt, { model: "gpt-6-sol", cli: "codex", spawnImpl: fake.spawnImpl, platform: "linux" }),
    /JUDGE_SAME_FAMILY/);
  process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE = "1";
  assert.equal(assertCrossFamilyJudge("gpt-6-sol"), true);
  await runJudgeCli(prompt, { model: "gpt-6-sol", cli: "codex", spawnImpl: fake.spawnImpl, platform: "linux" });
  assert.equal(fake.calls.length, 1);
});

test("report marks a same-family judge and the summary line warns about GPT bias", async (t) => {
  withSameFamilyEnv(t, "1");
  const { questions, out, cache, logged, log } = await setupRun(t);
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl: okFetch(), log, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"),
    judgeModel: "gpt-6-sol",
    judge: async () => ({ verdict: "tie", reason: "相當" }),
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.judge.model, "gpt-6-sol");
  assert.equal(report.judge.same_family_as_baseline, true);
  const line = logged.find((l) => typeof l === "string" && l.startsWith("ask-vs-gpt summary:"));
  assert.ok(line.includes("裁判與 GPT 對照組同家族，分數偏向 GPT 的風險較高，不與 Gemini 裁判的輪次直接比較"));
});

test("cross-family judge report does not claim same-family risk", async (t) => {
  withSameFamilyEnv(t, "1");
  const { questions, out, cache, logged, log } = await setupRun(t);
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl: okFetch(), log, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"),
    judgeModel: "gemini-2.5-flash",
    judge: async () => ({ verdict: "win", reason: "ok" }),
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.judge.model, "gemini-2.5-flash");
  assert.equal(report.judge.same_family_as_baseline, false);
  const line = logged.find((l) => typeof l === "string" && l.startsWith("ask-vs-gpt summary:"));
  assert.ok(!line.includes("同家族"));
});

test("three consecutive judge quota failures stop the run with a non-zero exit", async (t) => {
  withSameFamilyEnv(t, "1");
  const { questions, out, cache, logged, log } = await setupRun(t, 5);
  let judgeCalls = 0;
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl: okFetch(), log, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"),
    judgeModel: "gpt-6-sol",
    judge: async () => { judgeCalls++; throw new Error("JUDGE_SPAWN_ERROR: 429 RESOURCE_EXHAUSTED quota exhausted"); },
  });
  assert.notEqual(code, 0);
  assert.equal(judgeCalls, 3);
  const abort = logged.find((l) => typeof l === "string" && l.includes("aborted"));
  assert.ok(abort && abort.includes("429"), "abort message names the error");
  assert.ok(logged.every((l) => typeof l !== "string" || !l.startsWith("ask-vs-gpt summary:")));
});
