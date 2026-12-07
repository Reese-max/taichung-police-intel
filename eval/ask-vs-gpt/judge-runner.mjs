import { spawn } from "node:child_process";
import { assertCrossFamilyJudge, buildJudgePrompt, parseJudgeVerdict } from "./judge.mjs";

export const JUDGE_INSTRUCTION = "Evaluate the input above and reply with only the JSON object it asks for.";

export function runJudgeCli(prompt, { model, command = "gemini", spawnImpl = spawn, platform = process.platform, timeoutMs = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    assertCrossFamilyJudge(model);
    if (!/^[A-Za-z0-9._:\/-]+$/.test(model)) throw new Error("JUDGE_MODEL_UNSAFE");
    if (typeof prompt !== "string" || !prompt) throw new Error("JUDGE_PROMPT_EMPTY");

    const windows = platform === "win32";
    const args = ["-m", model, "-p", windows ? '"' + JUDGE_INSTRUCTION + '"' : JUDGE_INSTRUCTION];
    const options = { stdio: ["pipe", "pipe", "pipe"], windowsHide: true };
    if (windows) options.shell = true;
    const child = spawnImpl(command, args, options);
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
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
    child.stdin.end(prompt, "utf8");
  });
}

export async function judgeQuestion({ question, site, gptAnswer, mechanical }, { model, run = runJudgeCli } = {}) {
  assertCrossFamilyJudge(model);
  const prompt = buildJudgePrompt({ question, site, gptAnswer, mechanical });
  const text = await run(prompt, { model });
  const verdict = parseJudgeVerdict(text, mechanical);
  return { ...verdict, judge_model: model };
}
