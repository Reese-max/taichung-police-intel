import assert from "node:assert/strict";
import test from "node:test";

const { checkGptLinks } = await import(new URL("../../../eval/ask-vs-gpt/mechanical.mjs", import.meta.url));
const { scoreQuestion } = await import(new URL("../../../eval/ask-vs-gpt/score.mjs", import.meta.url));
const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const now = new Date("2026-12-07T04:00:00Z");
const judgeModel = "gemini-2.5-pro";
const question = "高雄市議會最近對詐騙有什麼提案？";
const goodRecord = { id: 7, jurisdiction: "高雄市", case_number: "A1", event_date: "2026-11-01", title: "詐騙防制", official_url: "https://example.gov.tw/a" };
const site = { ok: true, total: 1, total_capped: false, records: [goodRecord] };

test("checkGptLinks returns null without calling fetch when the answer has no links", async () => {
  let calls = 0;
  const result = await checkGptLinks("沒有連結", { fetchImpl: async () => { calls += 1; return new Response("x"); } });
  assert.equal(result, null);
  assert.equal(calls, 0);
});

test("checkGptLinks classifies ok, broken, and unknown urls", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith("/ok")) return new Response("x", { status: 200 });
    if (url.endsWith("/missing")) return new Response("x", { status: 404 });
    if (url.endsWith("/forbidden")) return new Response("x", { status: 403 });
    throw new TypeError("fetch failed");
  };
  const answer = "見 https://a.gov.tw/ok 與 https://b.gov.tw/missing，另 https://c.gov.tw/err。 以及 https://d.gov.tw/forbidden 再加 https://a.gov.tw/ok";
  const result = await checkGptLinks(answer, { fetchImpl });
  assert.deepEqual(result, { total: 4, ok: 1, broken: 2, unknown: 1, broken_urls: ["https://b.gov.tw/missing", "https://c.gov.tw/err"] });
  assert.equal(calls.length, 4);
});

test("checkGptLinks counts TimeoutError as unknown", async () => {
  const error = new Error("timed out");
  error.name = "TimeoutError";
  const result = await checkGptLinks("見 https://a.gov.tw/x", { fetchImpl: async () => { throw error; } });
  assert.deepEqual(result, { total: 1, ok: 0, broken: 0, unknown: 1, broken_urls: [] });
});

test("checkGptLinks counts localhost and IP literals as unknown without fetching", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return new Response("x", { status: 200 }); };
  const result = await checkGptLinks("見 http://localhost/x 與 https://127.0.0.1/x", { fetchImpl });
  assert.deepEqual(result, { total: 2, ok: 0, broken: 0, unknown: 2, broken_urls: [] });
  assert.equal(calls, 0);
});

test("checkGptLinks checks at most the first 10 urls", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return new Response("x", { status: 200 }); };
  const answer = Array.from({ length: 12 }, (_, i) => `https://a${i}.gov.tw/x`).join(" ");
  const result = await checkGptLinks(answer, { fetchImpl });
  assert.equal(result.total, 10);
  assert.equal(calls, 10);
});

test("scoreQuestion attaches gpt_links to mechanical and the judge input", async () => {
  const calls = [];
  const judge = (...args) => { calls.push(args); return { verdict: "loss", reason: "r" }; };
  const linkFetch = async () => new Response("x", { status: 404 });
  const result = await scoreQuestion({ question, site, gpt: { ok: true, answer: "見 https://b.gov.tw/missing" } }, { now, judgeModel, judge, linkFetch });
  assert.equal(result.mechanical.gpt_links.broken, 1);
  assert.equal(calls[0][0].mechanical.gpt_links.total, 1);
});

test("scoreQuestion leaves mechanical untouched when the gpt answer has no links", async () => {
  const judge = () => ({ verdict: "loss", reason: "r" });
  const linkFetch = async () => new Response("x", { status: 200 });
  const result = await scoreQuestion({ question, site, gpt: { ok: true, answer: "沒有連結" } }, { now, judgeModel, judge, linkFetch });
  assert.equal("gpt_links" in result.mechanical, false);
});

test("buildJudgePrompt shows the gpt link check result only when present", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "g", mechanical: { fabricated: false, gpt_links: { total: 3, ok: 1, broken: 1, unknown: 1, broken_urls: [] } } });
  assert.ok(prompt.includes("GPT 引用連結檢查：共 3 個，可開啟 1 個，打不開 1 個，無法確認 1 個"));
  assert.ok(prompt.includes("GPT 回答中打不開的連結視為無法查證的引用。"));
  const without = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "g", mechanical: { fabricated: false } });
  assert.ok(!without.includes("GPT 引用連結檢查"));
});
