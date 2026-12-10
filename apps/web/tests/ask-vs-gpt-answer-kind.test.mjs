import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("askSite reports answer.kind and answer.fallback_reason", async () => {
  const ok = await askSite("甲", {
    gatewayUrl: "https://gw.example",
    fetchImpl: async () => new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer: { kind: "llm", sentences: [{ text: "x", record_ids: [1] }] } }), { status: 200 }),
  });
  assert.equal(ok.answer_kind, "llm");
  assert.equal(ok.answer_fallback_reason, null);

  const templated = await askSite("甲", {
    gatewayUrl: "https://gw.example",
    fetchImpl: async () => new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer: { kind: "template", fallback_reason: "MODEL_TIMEOUT", sentences: [] } }), { status: 200 }),
  });
  assert.equal(templated.answer_kind, "template");
  assert.equal(templated.answer_fallback_reason, "MODEL_TIMEOUT");

  const noAnswer = await askSite("甲", {
    gatewayUrl: "https://gw.example",
    fetchImpl: async () => new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }] }), { status: 200 }),
  });
  assert.equal(noAnswer.answer_kind, null);
  assert.equal(noAnswer.answer_fallback_reason, null);

  const weird = await askSite("甲", {
    gatewayUrl: "https://gw.example",
    fetchImpl: async () => new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer: { kind: "weird", fallback_reason: "bad reason!" } }), { status: 200 }),
  });
  assert.equal(weird.answer_kind, null);
  assert.equal(weird.answer_fallback_reason, null);
});

test("main splits overall_by_answer_kind for llm and template answers", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-kind-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async (url, options) => {
    const { question } = JSON.parse(options.body);
    const answer = question === "甲"
      ? { kind: "llm", sentences: [{ text: "x", record_ids: [1] }] }
      : { kind: "template", fallback_reason: "DISABLED", sentences: [] };
    return new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer }), { status: 200 });
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (x) => "GPT:" + x, log, sleep: async () => {}, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.overall_by_answer_kind, { llm: { n: 1, win: 0, tie: 0, loss: 0, invalid: 1 }, template: { n: 1, win: 0, tie: 0, loss: 0, invalid: 1 } });
  assert.equal(report.questions[0].site.answer_kind, "llm");
  const summaries = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:"));
  assert.equal(summaries.length, 1);
  assert.ok(summaries[0].includes("answers llm=1 template=1"));
});

test("main skips site errors in overall_by_answer_kind", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-kind-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetchImpl = async () => new Response("{}", { status: 503 });
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (x) => "GPT:" + x, log, sleep: async () => {}, now: () => new Date("2026-12-07T00:00:00Z") });
  assert.equal(rc, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.overall_by_answer_kind, { llm: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 }, template: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 } });
  const summaries = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:"));
  assert.equal(summaries.length, 1);
  assert.ok(summaries[0].includes("answers llm=0 template=0"));
});
