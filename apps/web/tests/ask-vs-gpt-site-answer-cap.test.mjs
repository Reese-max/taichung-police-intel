import assert from "node:assert/strict";
import test from "node:test";

const { trimAnswer, askSite, MAX_SITE_ANSWER_SENTENCES } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

test("MAX_SITE_ANSWER_SENTENCES is 12", () => {
  assert.equal(MAX_SITE_ANSWER_SENTENCES, 12);
});

test("trimAnswer caps at twelve sentences in original order", () => {
  const many = { as_of: "2026-12-10", sentences: Array.from({ length: 15 }, (_, i) => ({ text: `句${i + 1}`, record_ids: [i + 1] })) };
  const trimmed = trimAnswer(many);
  assert.equal(trimmed.sentences.length, 12);
  assert.equal(trimmed.sentences[0].text, "句1");
  assert.equal(trimmed.sentences[11].text, "句12");
});

test("trimAnswer keeps all sentences below the cap", () => {
  const seven = { as_of: "2026-12-10", sentences: Array.from({ length: 7 }, (_, i) => ({ text: `句${i + 1}`, record_ids: [] })) };
  assert.equal(trimAnswer(seven).sentences.length, 7);
});

test("trimAnswer drops blank and invalid entries before the cap", () => {
  const valid = Array.from({ length: 12 }, (_, i) => ({ text: `句${i + 1}`, record_ids: [] }));
  const mixed = [null, valid[0], null, { text: "  " }, ...valid.slice(1, 6), null, { text: "  " }, ...valid.slice(6, 10), { text: "  " }, ...valid.slice(10)];
  const trimmed = trimAnswer({ as_of: "2026-12-10", sentences: mixed });
  assert.equal(trimmed.sentences.length, 12);
  assert.equal(trimmed.sentences[0].text, "句1");
  assert.equal(trimmed.sentences[11].text, "句12");
});

test("askSite keeps site answers above the old five-sentence cap", async () => {
  const body = {
    records: [{ id: 1 }],
    answer: { as_of: "2026-12-10", sentences: Array.from({ length: 8 }, (_, i) => ({ text: `句${i + 1}`, record_ids: [1] })) },
  };
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => body });
  const site = await askSite("q", { gatewayUrl: "https://example.org", fetchImpl });
  assert.equal(site.answer.sentences.length, 8);
});
