import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("main records parser fallback reason and counts invalid reasons", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-fallback-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"甲","category":"a"}\n{"question":"乙","category":"a"}\n{"question":"丙","category":"a"}\n{"question":"丁","category":"a"}\n');
  const record = { id: 1, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/1" };
  const parsers = {
    "甲": { kind: "rules", fallback_reason: "MODEL_NO_RESULTS" },
    "乙": { kind: "rules", fallback_reason: "DAILY_BUDGET_EXCEEDED" },
    "丙": { kind: "llm", model: "MiniMax-M2.7" },
    "丁": { kind: "rules", fallback_reason: "bad reason!" },
  };
  const fetchImpl = async (url, options) => {
    const q = JSON.parse(options.body).question;
    return new Response(JSON.stringify({
      parser: parsers[q],
      records: [record],
      total: 1, total_capped: false, next_cursor: null,
    }), { status: 200 });
  };
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, log: () => {},
    runGpt: async (q) => "GPT:" + q,
    judgeModel: "gemini-2.5-flash",
    judge: async () => ({ verdict: "win", reason: "ok" }),
    now: () => new Date("2026-12-07T00:00:00Z"),
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.questions.map(r => r.reason), ["parser_not_llm:rules:MODEL_NO_RESULTS", "parser_not_llm:rules:DAILY_BUDGET_EXCEEDED", "ok", "parser_not_llm:rules"]);
  assert.equal(report.questions[0].site.parser_fallback_reason, "MODEL_NO_RESULTS");
  assert.equal(report.questions[2].site.parser_fallback_reason, null);
  assert.equal(report.questions[3].site.parser_fallback_reason, null);
  assert.deepEqual(report.invalid_reasons, { "parser_not_llm:rules:MODEL_NO_RESULTS": 1, "parser_not_llm:rules:DAILY_BUDGET_EXCEEDED": 1, "parser_not_llm:rules": 1 });
});
