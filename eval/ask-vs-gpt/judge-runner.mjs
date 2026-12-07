import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertCrossFamilyJudge, buildJudgePrompt, parseJudgeVerdict } from "./judge.mjs";

export const JUDGE_INSTRUCTION = "Evaluate the input above and reply with only the JSON object it asks for.";

export function toWslPath(winPath) {
  if (!/^[A-Za-z]:/.test(winPath)) return winPath;
  const rest = winPath.slice(2).replace(/\\/g, "/").replace(/^\/+/, "");
  return "/mnt/" + winPath[0].toLowerCase() + "/" + rest;
}

export function runJudgeCli(prompt, { model, command = "gemini", cli = process.env.ASK_EVAL_JUDGE_CLI || "gemini", tmpRoot = undefined, spawnImpl = spawn, platform = process.platform, timeoutMs = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    assertCrossFamilyJudge(model);
    if (!/^[A-Za-z0-9._:\/-]+$/.test(model)) throw new Error("JUDGE_MODEL_UNSAFE");
    if (typeof prompt !== "string" || !prompt) throw new Error("JUDGE_PROMPT_EMPTY");

    const windows = platform === "win32";
    let dir;
    let child;
    if (cli === "agy") {
      try {
        dir = fs.mkdtempSync(path.join(tmpRoot ?? fs.realpathSync.native(os.tmpdir()), "ask-judge-"));
        const file = path.join(dir, "prompt.txt");
        fs.writeFileSync(file, prompt, "utf8");
        const agyArgs = ["--model", model, "--mode", "plan",
          "--add-dir", windows ? toWslPath(dir) : dir,
          "-p", "Read the file " + (windows ? toWslPath(file) : file) + " and reply with only the JSON object it asks for."];
        child = spawnImpl(windows ? "wsl.exe" : "agy",
          windows ? ["-d", "Ubuntu", "-u", "root", "--", "/usr/local/bin/agy", ...agyArgs] : agyArgs,
          { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      } catch (error) {
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
        throw error;
      }
    } else if (cli === "gemini") {
      const args = ["-m", model, "-p", windows ? '"' + JUDGE_INSTRUCTION + '"' : JUDGE_INSTRUCTION];
      const options = { stdio: ["pipe", "pipe", "pipe"], windowsHide: true };
      if (windows) options.shell = true;
      child = spawnImpl(command, args, options);
    } else {
      throw new Error("JUDGE_CLI_UNKNOWN: " + cli);
    }
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
      callback(value);
    };
    const timer = setTimeout(() => finish(() => {
      child.kill();
      reject(new Error("JUDGE_TIMEOUT"));
    }), timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    child.on("error", (error) => finish(reject, new Error("JUDGE_SPAWN_ERROR: " + error.message)));
    child.on("close", (code) => {
      if (code === 0) finish(resolve, stdout);
      else finish(reject, new Error("JUDGE_EXIT_" + code + ": " + stderr.slice(-200).replace(/[\r\n]/g, " ")));
    });
    if (cli === "gemini") child.stdin.end(prompt, "utf8");
  });
}

export async function judgeQuestion({ question, site, gptAnswer, mechanical, today, dateWindow }, { model, run = runJudgeCli } = {}) {
  assertCrossFamilyJudge(model);
  const prompt = buildJudgePrompt({ question, site, gptAnswer, mechanical, today, dateWindow });
  const text = await run(prompt, { model });
  const verdict = parseJudgeVerdict(text, mechanical);
  return { ...verdict, judge_model: model };
}
