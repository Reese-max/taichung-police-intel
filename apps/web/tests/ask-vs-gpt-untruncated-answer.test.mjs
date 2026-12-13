import assert from "node:assert/strict";
import test from "node:test";

const { SITE_SENTENCE_LIMIT, SITE_OUTCOME_LIMIT, trimAnswer, askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));
const { siteRecordLines } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

test("site answer and outcome limits are exported", () => {
  assert.equal(SITE_SENTENCE_LIMIT, 1200);
  assert.equal(SITE_OUTCOME_LIMIT, 120);
});

test("trimAnswer keeps sentences up to 1200 code points", () => {
  const trimmed = trimAnswer({ sentences: [{ text: "答".repeat(700), record_ids: [1] }] });
  assert.equal(trimmed.sentences[0].text, "答".repeat(700));
});

test("trimAnswer cuts a 1300-char sentence to exactly 1200 chars", () => {
  const trimmed = trimAnswer({ sentences: [{ text: "答".repeat(1300), record_ids: [] }] });
  assert.equal(trimmed.sentences[0].text, "答".repeat(1200));
});

test("askSite keeps 120-char outcomes and drops personal fields", async () => {
  const body = {
    parser: { kind: "llm" },
    records: [{ id: 1, title: "t", kind: "council_qa", outcome: " " + "答".repeat(130) + " ", proposer: "王小明" }],
  };
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => body });
  const site = await askSite("q", { gatewayUrl: "https://example.org", fetchImpl });
  assert.equal(site.records[0].outcome, "答".repeat(120));
  assert.ok(!("proposer" in site.records[0]));
});

test("siteRecordLines prints outcome up to 120 chars", () => {
  const [line] = siteRecordLines([{ id: 1, kind: "council_qa", outcome: "答".repeat(130) }]);
  assert.ok(line.includes("答".repeat(120)));
  assert.ok(!line.includes("答".repeat(121)));
});
