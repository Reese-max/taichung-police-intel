import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runJudgeCli } from "./judge-runner.mjs";

const MODEL = "gemini-2.5-flash";
const realRmSync = fs.rmSync;

function epermError() {
  const error = new Error("operation not permitted, rmdir");
  error.code = "EPERM";
  return error;
}

function withBrokenRmSync(t) {
  const original = fs.rmSync;
  let calls = 0;
  fs.rmSync = () => { calls++; throw epermError(); };
  t.after(() => { fs.rmSync = original; });
  return () => calls;
}

function tmpRootFor(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "judge-cleanup-test-"));
  t.after(() => realRmSync(root, { recursive: true, force: true }));
  return root;
}

function fakeChild({ close, stdout = "", stderr = "" } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = { end() {} };
  child.kill = () => {};
  if (close !== undefined) {
    setImmediate(() => {
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", close);
    });
  }
  return child;
}

test("EPERM during temp-dir cleanup after a timeout still rejects with JUDGE_TIMEOUT", async (t) => {
  const rmCalls = withBrokenRmSync(t);
  const tmpRoot = tmpRootFor(t);
  await assert.rejects(
    runJudgeCli("prompt", {
      model: MODEL, cli: "agy", tmpRoot,
      spawnImpl: () => fakeChild(),
      platform: "linux", timeoutMs: 20,
    }),
    /JUDGE_TIMEOUT/);
  assert.ok(rmCalls() > 0, "cleanup attempted rmSync");
});

test("EPERM during temp-dir cleanup after a normal exit still resolves the verdict", async (t) => {
  const rmCalls = withBrokenRmSync(t);
  const tmpRoot = tmpRootFor(t);
  const verdictJson = '{"verdict":"win","reason":"本站有官方連結"}';
  const text = await runJudgeCli("prompt", {
    model: MODEL, cli: "codex", tmpRoot,
    spawnImpl: () => fakeChild({ close: 0, stdout: verdictJson }),
    platform: "linux", timeoutMs: 5000,
  });
  assert.equal(text, verdictJson);
  assert.ok(rmCalls() > 0, "cleanup attempted rmSync");
});

test("EPERM during temp-dir cleanup after a spawn failure still rejects with the spawn error", async (t) => {
  const rmCalls = withBrokenRmSync(t);
  const tmpRoot = tmpRootFor(t);
  await assert.rejects(
    runJudgeCli("prompt", {
      model: MODEL, cli: "agy", tmpRoot,
      spawnImpl: () => { throw new Error("spawn blew up"); },
      platform: "linux",
    }),
    /spawn blew up/);
  assert.ok(rmCalls() > 0, "cleanup attempted rmSync");
});
