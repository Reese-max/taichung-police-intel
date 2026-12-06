import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CACHE_TTL_MS, getGptAnswer, readGptCache, runCodex, writeGptCache } from "../../../eval/ask-vs-gpt/gpt-baseline.mjs";

const now = Date.parse("2026-12-07T00:00:00Z");
const question = "高雄市議會最近對詐騙有什麼提案？";

function fakeSpawn({ stdout = "", stderr = "", code = 0 } = {}) {
  const calls = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => {
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", code);
    });
    return child;
  };
  return { spawnImpl, calls };
}

test("fresh answer is returned from cache", async () => {
  const cache = { 題目: { answer: "舊答案", asked_at: "2026-12-06T00:00:00Z" } };
  assert.deepEqual(await getGptAnswer("題目", { cache, now, run: () => { throw new Error("should not run"); } }),
    { answer: "舊答案", asked_at: "2026-12-06T00:00:00Z", cached: true });
});

test("stale answer is refreshed", async () => {
  const cache = { 題目: { answer: "舊答案", asked_at: "2026-11-29T00:00:00Z" } };
  const calls = [];
  const result = await getGptAnswer("題目", { cache, now, run: (q) => { calls.push(q); return "  新答案\n"; } });
  assert.deepEqual(calls, ["題目"]);
  assert.deepEqual(result, { answer: "新答案", asked_at: "2026-12-07T00:00:00.000Z", cached: false });
  assert.deepEqual(cache.題目, { answer: "新答案", asked_at: "2026-12-07T00:00:00.000Z" });
});

test("empty answer and runner errors leave cache unchanged", async () => {
  const cache = {};
  await assert.rejects(getGptAnswer("題目", { cache, now, run: () => "   " }), { message: "GPT_EMPTY_ANSWER" });
  const error = new Error("runner failed");
  await assert.rejects(getGptAnswer("題目", { cache, now, run: () => { throw error; } }), (actual) => actual === error);
  assert.deepEqual(cache, {});
});

test("cache files round-trip and invalid JSON values are rejected", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gptbase-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sub", "cache.json");
  assert.deepEqual(await readGptCache(file), {});
  const cache = { 題目: { answer: "答案", asked_at: "2026-12-07T00:00:00Z" } };
  await writeGptCache(file, cache);
  assert.deepEqual(await readGptCache(file), cache);
  await fs.writeFile(file, "[1]", "utf8");
  await assert.rejects(readGptCache(file), /^(Error: )?GPT_CACHE_INVALID/);
});

test("non-Windows runner passes the question without a shell", async () => {
  const { spawnImpl, calls } = fakeSpawn({ stdout: "答案" });
  assert.equal(await runCodex(question, { spawnImpl, platform: "linux" }), "答案");
  assert.equal(calls[0].command, "codex");
  assert.deepEqual(calls[0].args, ["--search", "exec", "--skip-git-repo-check", "-s", "read-only", question]);
  assert.equal(calls[0].options.stdio[0], "ignore");
  assert.ok(!calls[0].options.shell);
});

test("Windows runner quotes safe questions and rejects unsafe ones", async () => {
  const { spawnImpl, calls } = fakeSpawn({ stdout: "答案" });
  assert.equal(await runCodex(question, { spawnImpl, platform: "win32" }), "答案");
  assert.equal(calls[0].options.shell, true);
  assert.equal(calls[0].args.at(-1), '"' + question + '"');
  await assert.rejects(runCodex("a & b", { spawnImpl, platform: "win32" }), { message: "GPT_QUESTION_UNSAFE_FOR_SHELL" });
  assert.equal(calls.length, 1);
});

test("nonzero codex exit reports stderr", async () => {
  const { spawnImpl } = fakeSpawn({ stderr: "boom", code: 1 });
  await assert.rejects(runCodex(question, { spawnImpl, platform: "linux" }), /CODEX_EXIT_1:.*boom/);
});

test("TTL boundary and question keys are exact", async () => {
  const cache = {};
  const run = () => "答案";
  await getGptAnswer("__proto__", { cache, now, run });
  assert.equal((await getGptAnswer("__proto__", { cache, now: now + CACHE_TTL_MS - 1, run })).cached, true);
  assert.equal((await getGptAnswer("__proto__", { cache, now: now + CACHE_TTL_MS, run })).cached, false);
});

test("runner handles spawn errors and timeout once", async () => {
  const spawnError = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => child.emit("error", new Error("missing")));
    return child;
  };
  await assert.rejects(runCodex(question, { spawnImpl: spawnError, platform: "linux" }), { message: "CODEX_SPAWN_ERROR: missing" });
  let killed = false;
  const hanging = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => { killed = true; child.emit("close", 0); };
    return child;
  };
  await assert.rejects(runCodex(question, { spawnImpl: hanging, platform: "linux", timeoutMs: 1 }), { message: "CODEX_TIMEOUT" });
  assert.equal(killed, true);
});
