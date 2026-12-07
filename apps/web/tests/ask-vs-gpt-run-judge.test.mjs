import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, askSite, parseArgs } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("askSite keeps a trimmed copy of each record", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    parser: { kind: "llm" },
    records: [
      { id: 3, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/3", external_id: "A1", body: "全文" },
      null,
      "x",
    ],
    total: 1, total_capped: false, next_cursor: null,
  }), { status: 200 });
  const site = await askSite("q", { gatewayUrl: "https://gw.example", fetchImpl });
  assert.deepEqual(site.records, [
    { id: 3, jurisdiction: "臺中市", title: "監視器", event_date: "2026-11-01", official_url: "https://example.org/3", external_id: "A1", case_number: null },
  ]);
  assert.deepEqual(site.record_ids, [3]);
});

test("parseArgs accepts --judge-model", () => {
  assert.equal(parseArgs(["--questions", "q", "--out", "o", "--gpt-cache", "c", "--judge-model", "gemini-2.5-flash"]).judgeModel, "gemini-2.5-flash");
});

test("main scores rows via scoreQuestion when a judge model is set", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-judge-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n{"question":"今年乙","category":"a"}\n{"question":"今年丙","category":"b"}\n');
  const judgeCalls = [];
  const fetchImpl = async (url, options) => {
    const q = JSON.parse(options.body).question;
    if (q === "今年甲") {
      return new Response(JSON.stringify({
        parser: { kind: "llm" },
        records: [{ id: 1, title: "監視器", jurisdiction: "臺中市", event_date: "2026-11-01", official_url: "https://example.org/1" }],
        total: 1, total_capped: false, next_cursor: null,
      }), { status: 200 });
    }
    if (q === "今年乙") {
      return new Response(JSON.stringify({
        parser: { kind: "llm" },
        records: [{ id: 2, title: "假", jurisdiction: "臺中市", event_date: "2026-11-02", official_url: "http://bad" }],
        total: 1, total_capped: false, next_cursor: null,
      }), { status: 200 });
    }
    return new Response("{}", { status: 503 });
  };
  const judge = async (input, opts) => {
    judgeCalls.push({ input, opts });
    return { verdict: "win", reason: "ok" };
  };
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, evalToken: "t", log: () => {}, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"), judgeModel: "gemini-2.5-flash", judge,
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  const [row1, row2, row3] = report.questions;
  assert.equal(row1.verdict, "win");
  assert.equal(row1.reason, "ok");
  assert.equal(row1.judge_model, "gemini-2.5-flash");
  assert.equal(judgeCalls.length, 1);
  assert.equal(judgeCalls[0].input.gptAnswer, "GPT:今年甲");
  assert.equal(judgeCalls[0].input.site.records[0].id, 1);
  assert.equal(judgeCalls[0].opts.model, "gemini-2.5-flash");
  assert.equal(row2.verdict, "loss");
  assert.equal(row2.reason, "fabricated");
  assert.equal(row2.fabricated, true);
  assert.equal(row3.verdict, "loss");
  assert.equal(row3.reason, "site_error");
  assert.equal(report.judged, true);
  assert.equal(report.judge_model, "gemini-2.5-flash");
  assert.deepEqual(report.overall, { n: 3, win: 1, tie: 0, loss: 2, invalid: 0, fabricated: 1 });
  assert.deepEqual(report.byCategory.a, { n: 2, win: 1, tie: 0, loss: 1, invalid: 0 });
  assert.deepEqual(report.byCategory.b, { n: 1, win: 0, tie: 0, loss: 1, invalid: 0 });
});

test("main keeps not_judged behaviour when no judge model is set", async (t) => {
  const savedEnv = process.env.ASK_EVAL_JUDGE_MODEL;
  delete process.env.ASK_EVAL_JUDGE_MODEL;
  t.after(() => {
    if (savedEnv === undefined) delete process.env.ASK_EVAL_JUDGE_MODEL;
    else process.env.ASK_EVAL_JUDGE_MODEL = savedEnv;
  });
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-nojudge-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const questions = path.join(dir, "questions.jsonl"), out = path.join(dir, "report.json"), cache = path.join(dir, "cache.json");
  await writeFile(questions, '{"question":"今年甲","category":"a"}\n');
  const fetchImpl = async () => new Response(JSON.stringify({
    parser: { kind: "llm" },
    records: [{ id: 1, official_url: "https://example.org/1" }],
    total: 1, total_capped: false, next_cursor: null,
  }), { status: 200 });
  let judgeCalled = false;
  const code = await main(["--questions", questions, "--out", out, "--gpt-cache", cache], {
    fetchImpl, evalToken: "t", log: () => {}, runGpt: async (q) => "GPT:" + q,
    now: () => new Date("2026-12-07T00:00:00Z"),
    judge: async () => { judgeCalled = true; return { verdict: "win", reason: "ok" }; },
  });
  assert.equal(code, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.judged, false);
  assert.equal(report.judge_model, null);
  assert.equal(judgeCalled, false);
  assert.equal(report.questions[0].reason, "not_judged");
  assert.equal(report.questions[0].verdict, "invalid");
});
