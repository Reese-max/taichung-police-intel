import assert from "node:assert/strict";
import test from "node:test";

const { trimAnswer, askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));
const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

test("trimAnswer rejects non-answer values", () => {
  assert.equal(trimAnswer(null), null);
  assert.equal(trimAnswer([]), null);
  assert.equal(trimAnswer({}), null);
  assert.equal(trimAnswer({ sentences: "x" }), null);
});

test("trimAnswer keeps valid sentences and cleans fields", () => {
  assert.deepEqual(
    trimAnswer({ as_of: "2026-12-06", sentences: [{ text: "共找到 3 筆", record_ids: [1, 2, "x", 3.5] }, null, { text: "  " }, { text: "y".repeat(400) }] }),
    { as_of: "2026-12-06", sentences: [{ text: "共找到 3 筆", record_ids: [1, 2] }, { text: "y".repeat(300), record_ids: [] }] },
  );
});

test("trimAnswer validates as_of and caps at twelve sentences", () => {
  assert.deepEqual(trimAnswer({ as_of: "2026/12/06", sentences: [] }), { as_of: null, sentences: [] });
  const many = { as_of: "2026-12-06", sentences: Array.from({ length: 14 }, (_, i) => ({ text: `句${i + 1}`, record_ids: [] })) };
  assert.equal(trimAnswer(many).sentences.length, 12);
});

test("askSite keeps the site answer", async () => {
  const body = { parser: { kind: "llm" }, records: [{ id: 1, official_url: "https://example.org/1" }], answer: { as_of: "2026-12-06", sentences: [{ text: "共找到 1 筆", record_ids: [1] }] } };
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => body });
  const site = await askSite("q", { gatewayUrl: "https://example.org", fetchImpl });
  assert.deepEqual(site.answer, { as_of: "2026-12-06", sentences: [{ text: "共找到 1 筆", record_ids: [1] }] });
  const noAnswer = await askSite("q", { gatewayUrl: "https://example.org", fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ parser: { kind: "llm" }, records: [] }) }) });
  assert.equal(noAnswer.answer, null);
});

test("judge prompt shows the site summary to the judge", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [], answer: { as_of: "2026-12-06", sentences: [{ text: "共找到 1 筆", record_ids: [1, 2] }, { text: "查不到", record_ids: [] }] } } });
  assert.ok(prompt.includes("【本站摘要】"));
  assert.ok(prompt.includes("- 共找到 1 筆（紀錄 1,2）"));
  assert.ok(prompt.includes("- 查不到（紀錄 -）"));
  assert.ok(prompt.includes("資料截至：2026-12-06"));
  assert.ok(prompt.includes("本站摘要每句綁定的紀錄 id 視為引用"));
  assert.ok(prompt.indexOf("【本站摘要】") < prompt.indexOf("機械檢查："));
});

test("judge prompt handles missing or partial summary", () => {
  assert.ok(buildJudgePrompt({ question: "q", site: { records: [] } }).includes("(本站無摘要)"));
  assert.ok(buildJudgePrompt({ question: "q", site: { records: [], answer: { as_of: null, sentences: [{ text: "a", record_ids: [] }] } } }).includes("資料截至：-"));
});
