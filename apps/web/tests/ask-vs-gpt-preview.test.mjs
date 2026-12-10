import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

delete process.env.ASK_EVAL_PREVIEW_URL;

const { main, parseArgs } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("parseArgs supports --endpoint alias and --preview-endpoint", () => {
  const required = ["--questions", "q.jsonl", "--out", "o.json", "--gpt-cache", "c.json"];
  assert.equal(parseArgs([...required, "--endpoint", "https://a.example"]).gatewayUrl, "https://a.example");
  assert.equal(parseArgs([...required, "--preview-endpoint", "https://p.example"]).previewUrl, "https://p.example");
  assert.equal(parseArgs(required).previewUrl, undefined);
});

test("main scores production and preview endpoints in one run", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const logged = [];
  const log = (...args) => { logged.push(args[0]); };
  const fetches = new Map();
  const fetchImpl = async (url) => {
    const host = new URL(url).host;
    fetches.set(host, (fetches.get(host) ?? 0) + 1);
    const answer = host === "preview.example"
      ? { kind: "llm", sentences: [{ text: "x", record_ids: [1] }] }
      : { kind: "template", sentences: [] };
    return new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer }), { status: 200 });
  };
  let gptCalls = 0;
  const runGpt = async (x) => { gptCalls++; return "GPT:" + x; };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--preview-endpoint", "https://preview.example", "--judge-model", "none"], { fetchImpl, runGpt, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  assert.equal(fetches.get("gw.example"), 2);
  assert.equal(fetches.get("preview.example"), 2);
  assert.equal(gptCalls, 2);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.deepEqual(report.overall, { n: 2, win: 0, tie: 0, loss: 0, invalid: 2, fabricated: 0 });
  assert.equal(report.overall_by_answer_kind.template.n, 2);
  assert.equal(report.preview.gateway_url, "https://preview.example");
  assert.deepEqual(report.preview.overall, { n: 2, win: 0, tie: 0, loss: 0, invalid: 2, fabricated: 0 });
  assert.equal(report.preview.overall_by_answer_kind.llm.n, 2);
  assert.equal(report.questions[0].preview.site.answer_kind, "llm");
  assert.equal(logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt summary:")).length, 1);
  const previewSummaries = logged.filter((line) => typeof line === "string" && line.startsWith("ask-vs-gpt preview summary:"));
  assert.equal(previewSummaries.length, 1);
  assert.ok(previewSummaries[0].includes("answers llm=2 template=0"));
});

test("main reports preview losses without touching production results", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n{"id":"Q02","question":"乙","category":"recent"}\n');
  const log = () => {};
  const fetchImpl = async (url) => {
    if (new URL(url).host === "preview.example") return new Response("{}", { status: 503 });
    return new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer: { kind: "template", sentences: [] } }), { status: 200 });
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--preview-endpoint", "https://preview.example", "--judge-model", "none"], { fetchImpl, runGpt: async (x) => "GPT:" + x, log, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.preview.overall.loss, 2);
  assert.equal(report.questions[0].preview.reason, "site_error");
  assert.deepEqual(report.overall, { n: 2, win: 0, tie: 0, loss: 0, invalid: 2, fabricated: 0 });
});

test("main without --preview-endpoint leaves preview out entirely", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q01","question":"甲","category":"recent"}\n');
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return new Response(JSON.stringify({ records: [{ id: 1, official_url: "https://a.example/1" }], answer: { kind: "template", sentences: [] } }), { status: 200 });
  };
  const rc = await main(["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"], { fetchImpl, runGpt: async (x) => "GPT:" + x, log: () => {}, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") });
  assert.equal(rc, 0);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(Object.hasOwn(report, "preview"), false);
  assert.equal(Object.hasOwn(report.questions[0], "preview"), false);
  assert.ok(urls.length > 0 && urls.every((url) => url.startsWith("https://gw.example")));
});
