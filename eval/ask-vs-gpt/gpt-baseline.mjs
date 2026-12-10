import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { spawn } from "node:child_process";

export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CODEX_TIMEOUT_MS = 600000;

export async function readGptCache(file) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
  try {
    const cache = JSON.parse(text);
    if (cache === null || typeof cache !== "object" || Array.isArray(cache)) throw new Error();
    return cache;
  } catch {
    throw new Error("GPT_CACHE_INVALID: " + file);
  }
}

export async function writeGptCache(file, cache) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(cache, null, 2) + "\n", "utf8");
}

export function isCodexErrorText(text) {
  if (typeof text !== "string") return false;
  const t = text.trim();
  if (!t || t.length > 2000) return false;
  return /^ERROR\b/.test(t) || /model_not_found/i.test(t);
}

// The ChatGPT account intermittently refuses the configured model (2026-12-09: gpt-6.1-terra refused at 12:26, accepted at 15:17; gpt-6.1-luna always refused; 2026-12-10: gpt-6.1-sol always refused, gpt-6-sol accepted).
export const FALLBACK_MODEL = "gpt-6-sol";

export function isModelRefused(message) {
  return /model_not_found|not supported when using Codex/i.test(String(message));
}

export async function getGptAnswer(question, { cache, now = Date.now(), run = runCodex }) {
  const entry = Object.hasOwn(cache, question) ? cache[question] : undefined;
  const askedAt = Date.parse(entry?.asked_at);
  if (typeof entry?.answer === "string" && !isCodexErrorText(entry.answer) && Number.isFinite(askedAt) && now - askedAt < CACHE_TTL_MS) {
    return { answer: entry.answer, asked_at: entry.asked_at, cached: true };
  }
  const text = String(await run(question)).trim();
  if (!text) throw new Error("GPT_EMPTY_ANSWER");
  if (isCodexErrorText(text)) throw new Error("GPT_ERROR_TEXT: " + text.slice(0, 120));
  const asked_at = new Date(now).toISOString();
  Object.defineProperty(cache, question, { value: { answer: text, asked_at }, writable: true, enumerable: true, configurable: true });
  return { answer: text, asked_at, cached: false };
}

export function runCodex(question, { spawnImpl = spawn, platform = process.platform, timeoutMs = CODEX_TIMEOUT_MS, command = "codex", model } = {}) {
  return new Promise((resolve, reject) => {
    const windows = platform === "win32";
    if (windows && /["&|<>^%!\r\n]/.test(question)) {
      reject(new Error("GPT_QUESTION_UNSAFE_FOR_SHELL"));
      return;
    }
    const args = ["--search", "exec", ...(model ? ["-m", model] : []), "--skip-git-repo-check", "-s", "read-only", windows ? '"' + question + '"' : question];
    const options = { stdio: ["ignore", "pipe", "pipe"], windowsHide: true };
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
      reject(new Error("CODEX_TIMEOUT"));
    }), timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    child.on("error", (error) => finish(reject, new Error("CODEX_SPAWN_ERROR: " + error.message)));
    child.on("close", (code) => {
      if (code === 0) finish(resolve, stdout);
      else finish(reject, new Error("CODEX_EXIT_" + code + ": " + stderr.slice(-200).replace(/[\r\n]/g, " ")));
    });
  });
}
