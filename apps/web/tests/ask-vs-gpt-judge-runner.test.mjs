import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { JUDGE_INSTRUCTION, judgeQuestion, runJudgeCli } from "../../../eval/ask-vs-gpt/judge-runner.mjs";

function fakeSpawn({ stdout = "", stderr = "", code = 0, error, hang = false } = {}) {
  const calls = [];
  const written = [];
  let killed = false;
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { end(data, enc) { written.push(data); assert.equal(enc, "utf8"); } };
    child.kill = () => { killed = true; child.emit("close", 0); };
    if (!hang) setImmediate(() => {
      if (error) return child.emit("error", error);
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", code);
    });
    return child;
  };
  return { spawnImpl, calls, written, wasKilled: () => killed };
}

const model = "gemini-2.5-pro";
const prompt = '第一行\n"引號"';
const input = {
  question: "高雄市議會最近對詐騙有什麼提案？",
  site: { total: 1, records: [{ id: 7, jurisdiction: "高雄市", case_number: "A1", event_date: "2026-11-01", title: "詐騙防制", official_url: "https://example.gov.tw/a" }] },
  gptAnswer: "GPT 答案",
  mechanical: { fabricated: false, date_check: "pass" },
};

test("Linux passes the prompt only through stdin", async () => {
  const fake = fakeSpawn({ stdout: "回答" });
  assert.equal(await runJudgeCli(prompt, { model, spawnImpl: fake.spawnImpl, platform: "linux" }), "回答");
  assert.equal(fake.calls[0].command, "gemini");
  assert.deepEqual(fake.calls[0].args, ["-m", model, "-p", JUDGE_INSTRUCTION]);
  assert.ok(!fake.calls[0].options.shell);
  assert.equal(fake.calls[0].options.stdio[0], "pipe");
  assert.deepEqual(fake.written, [prompt]);
});

test("Windows quotes the instruction and keeps the prompt on stdin", async () => {
  const fake = fakeSpawn();
  await runJudgeCli(prompt, { model, spawnImpl: fake.spawnImpl, platform: "win32" });
  assert.equal(fake.calls[0].options.shell, true);
  assert.equal(fake.calls[0].args.at(-1), '"' + JUDGE_INSTRUCTION + '"');
  assert.ok(fake.calls[0].args.every((arg) => !arg.includes("第一行")));
  assert.deepEqual(fake.written, [prompt]);
});

test("invalid inputs reject before spawning", async () => {
  const fake = fakeSpawn();
  await assert.rejects(runJudgeCli(prompt, { model: "gpt-4o", spawnImpl: fake.spawnImpl }), /^Error: JUDGE_SAME_FAMILY/);
  await assert.rejects(runJudgeCli(prompt, { model: "gemini pro", spawnImpl: fake.spawnImpl }), { message: "JUDGE_MODEL_UNSAFE" });
  await assert.rejects(runJudgeCli("", { model, spawnImpl: fake.spawnImpl }), { message: "JUDGE_PROMPT_EMPTY" });
  assert.equal(fake.calls.length, 0);
});

test("runner handles exit, spawn error, and timeout", async () => {
  const failed = fakeSpawn({ stderr: "boom", code: 1 });
  await assert.rejects(runJudgeCli(prompt, { model, spawnImpl: failed.spawnImpl }), /JUDGE_EXIT_1:.*boom/);
  const missing = fakeSpawn({ error: new Error("missing") });
  await assert.rejects(runJudgeCli(prompt, { model, spawnImpl: missing.spawnImpl }), { message: "JUDGE_SPAWN_ERROR: missing" });
  const hanging = fakeSpawn({ hang: true });
  await assert.rejects(runJudgeCli(prompt, { model, spawnImpl: hanging.spawnImpl, timeoutMs: 1 }), { message: "JUDGE_TIMEOUT" });
  assert.equal(hanging.wasKilled(), true);
});

test("judgeQuestion builds a prompt and parses the verdict", async () => {
  const calls = [];
  const run = (...args) => { calls.push(args); return '先說明 {"verdict":"WIN","reason":"完整"}'; };
  assert.deepEqual(await judgeQuestion(input, { model, run }), { verdict: "win", reason: "完整", overridden: null, judge_model: model });
  assert.equal(calls.length, 1);
  assert.ok(calls[0][0].includes("問題：高雄市議會最近對詐騙有什麼提案？"));
  assert.ok(calls[0][0].includes("[7]"));
  assert.deepEqual(calls[0][1], { model });
  assert.deepEqual(await judgeQuestion({ ...input, mechanical: { fabricated: true } }, { model, run }),
    { verdict: "loss", reason: "完整", overridden: "fabricated", judge_model: model });
});

test("judgeQuestion rejects same-family models and unparseable responses", async () => {
  let called = false;
  const run = () => { called = true; return "no json"; };
  await assert.rejects(judgeQuestion(input, { model: "MiniMax-M2.7", run }), /^Error: JUDGE_SAME_FAMILY/);
  assert.equal(called, false);
  await assert.rejects(judgeQuestion(input, { model, run }), { message: "JUDGE_UNPARSEABLE" });
});
