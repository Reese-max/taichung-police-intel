import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const { main, readQuestions, gptPrompt, askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("readQuestions trims and keeps a valid history", () => {
  assert.deepEqual(readQuestions('{"id":"Q31","question":"那高雄呢？","category":"followup","history":[" 臺中市詐騙質詢 "]}'), [
    { id: "Q31", question: "那高雄呢？", category: "followup", history: ["臺中市詐騙質詢"] },
  ]);
});

test("readQuestions adds no history key when the row has none", () => {
  const row = readQuestions('{"id":"Q01","question":"甲","category":"recent"}')[0];
  assert.equal(Object.hasOwn(row, "history"), false);
  assert.deepEqual(row, { id: "Q01", question: "甲", category: "recent" });
});

test("readQuestions rejects invalid history", () => {
  for (const history of ["[]", '["a","b","c","d"]', '["  "]', '"x"', "[1]", '["a\\nb"]']) {
    assert.throws(
      () => readQuestions(`{"id":"Q01","question":"甲","category":"recent","history":${history}}`),
      /QUESTIONS_INVALID line 1/,
    );
  }
});

test("gptPrompt prepends prior questions on a single line", () => {
  assert.equal(gptPrompt("那高雄呢？", ["臺中市詐騙質詢"]), "先前的問題：臺中市詐騙質詢。目前的問題：那高雄呢？");
  assert.equal(gptPrompt("丙", ["甲", "乙"]), "先前的問題：甲；乙。目前的問題：丙");
  assert.equal(gptPrompt("甲", undefined), "甲");
  assert.equal(gptPrompt("甲", []), "甲");
});

test("askSite posts history entries when provided", async () => {
  const bodies = [];
  const fetchImpl = async (url, options) => { bodies.push(JSON.parse(options.body)); return new Response('{"records":[]}', { status: 200 }); };
  const result = await askSite("那高雄呢？", { gatewayUrl: "https://gw.example", fetchImpl, history: ["臺中市詐騙質詢"] });
  assert.equal(result.ok, true);
  assert.deepEqual(bodies[0], { question: "那高雄呢？", history: [{ question: "臺中市詐騙質詢" }] });
});

test("askSite posts only the question without history", async () => {
  const bodies = [];
  const fetchImpl = async (url, options) => { bodies.push(JSON.parse(options.body)); return new Response('{"records":[]}', { status: 200 }); };
  const result = await askSite("那高雄呢？", { gatewayUrl: "https://gw.example", fetchImpl });
  assert.equal(result.ok, true);
  assert.deepEqual(bodies[0], { question: "那高雄呢？" });
});

test("main sends history to the gateway and the composed prompt to GPT", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "askgpt-history-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const q = path.join(dir, "questions.jsonl"), out = path.join(dir, "out", "report.json"), cache = path.join(dir, "cache", "gpt.json");
  await writeFile(q, '{"id":"Q31","question":"那高雄呢？","category":"followup","history":[" 臺中市詐騙質詢 "]}\n');
  const bodies = [];
  const fetchImpl = async (url, options) => { bodies.push(JSON.parse(options.body)); return new Response('{"records":[]}', { status: 200 }); };
  const gptCalls = [];
  const rc = await main(
    ["--questions", q, "--out", out, "--gpt-cache", cache, "--gateway-url", "https://gw.example", "--judge-model", "none"],
    { fetchImpl, runGpt: async (prompt) => { gptCalls.push(prompt); return "GPT: answer"; }, log: () => {}, sleep: async () => {}, now: () => new Date("2026-12-11T00:00:00Z") },
  );
  assert.equal(rc, 0);
  assert.deepEqual(bodies[0], { question: "那高雄呢？", history: [{ question: "臺中市詐騙質詢" }] });
  assert.deepEqual(gptCalls, ["先前的問題：臺中市詐騙質詢。目前的問題：那高雄呢？"]);
  const report = JSON.parse(await readFile(out, "utf8"));
  assert.equal(report.questions[0].question, "那高雄呢？");
  assert.deepEqual(report.questions[0].history, ["臺中市詐騙質詢"]);
});
