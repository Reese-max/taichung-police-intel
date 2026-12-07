import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runJudgeCli, toWslPath } from "../../../eval/ask-vs-gpt/judge-runner.mjs";

function fakeAgySpawn({ prompt, stdout = "", stderr = "", code = 0 } = {}) {
  const calls = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, options });
    const match = /^Read the file (.+) and reply with only the JSON object it asks for\.$/.exec(args.at(-1));
    assert.ok(match, "last arg names the prompt file");
    let file = match[1];
    const mnt = /^\/mnt\/([a-z])\/(.*)$/.exec(file);
    if (mnt) file = mnt[1].toUpperCase() + ":/" + mnt[2];
    assert.ok(fs.existsSync(file), "prompt file exists");
    assert.equal(fs.readFileSync(file, "utf8"), prompt);
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => { child.emit("close", 143); };
    setImmediate(() => {
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", code);
    });
    return child;
  };
  return { spawnImpl, calls };
}

const model = "gemini-4-neon-low";
const prompt = "判定 A 或 B 較好";

test("agy on linux spawns agy with a file-based prompt and cleans up", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "judge-agy-"));
  try {
    const fake = fakeAgySpawn({ prompt, stdout: '{"verdict":"win"}' });
    const result = await runJudgeCli(prompt, { model, cli: "agy", tmpRoot, spawnImpl: fake.spawnImpl, platform: "linux" });
    assert.equal(result, '{"verdict":"win"}');
    assert.equal(fake.calls[0].command, "agy");
    assert.deepEqual(fake.calls[0].args.slice(0, 4), ["--model", "gemini-4-neon-low", "--mode", "plan"]);
    assert.equal(fs.readdirSync(tmpRoot).length, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("agy on win32 goes through wsl.exe without a shell or stdin", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "judge-agy-"));
  try {
    const fake = fakeAgySpawn({ prompt, stdout: '{"verdict":"win"}' });
    await runJudgeCli(prompt, { model, cli: "agy", tmpRoot, spawnImpl: fake.spawnImpl, platform: "win32" });
    const call = fake.calls[0];
    assert.equal(call.command, "wsl.exe");
    assert.deepEqual(call.args.slice(0, 6), ["-d", "Ubuntu", "-u", "root", "--", "/usr/local/bin/agy"]);
    assert.notEqual(call.options.shell, true);
    assert.equal(call.options.stdio[0], "ignore");
    assert.equal(fs.readdirSync(tmpRoot).length, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("toWslPath converts drive paths and leaves others alone", () => {
  assert.equal(toWslPath("C:\\Users\\A\\t\\prompt.txt"), "/mnt/c/Users/A/t/prompt.txt");
  assert.equal(toWslPath("/tmp/x"), "/tmp/x");
});

test("agy non-zero exit rejects and still removes the temp dir", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "judge-agy-"));
  try {
    const fake = fakeAgySpawn({ prompt, stderr: "boom", code: 3 });
    await assert.rejects(
      runJudgeCli(prompt, { model, cli: "agy", tmpRoot, spawnImpl: fake.spawnImpl, platform: "linux" }),
      /^Error: JUDGE_EXIT_3/);
    assert.equal(fs.readdirSync(tmpRoot).length, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("unknown cli rejects JUDGE_CLI_UNKNOWN", async () => {
  const fake = fakeAgySpawn({ prompt });
  await assert.rejects(
    runJudgeCli(prompt, { model, cli: "nope", spawnImpl: fake.spawnImpl }),
    /JUDGE_CLI_UNKNOWN: nope/);
  assert.equal(fake.calls.length, 0);
});

test("agy with a gpt model still rejects JUDGE_SAME_FAMILY", async () => {
  const fake = fakeAgySpawn({ prompt });
  await assert.rejects(
    runJudgeCli(prompt, { model: "gpt-5", cli: "agy", spawnImpl: fake.spawnImpl }),
    /JUDGE_SAME_FAMILY/);
  assert.equal(fake.calls.length, 0);
});
