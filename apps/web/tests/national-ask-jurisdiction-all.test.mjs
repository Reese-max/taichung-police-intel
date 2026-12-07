import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, MAX_DISTRIBUTION_JURISDICTIONS } from "../../../workers/query-gateway/src/national-answer.js";

test("MAX_DISTRIBUTION_JURISDICTIONS is 12", () => {
  assert.equal(MAX_DISTRIBUTION_JURISDICTIONS, 12);
});

test("buildAskAnswer lists every hit jurisdiction when there are at most twelve", () => {
  const jurisdiction_counts = ["A", "B", "C", "D", "E", "F", "G", "H"]
    .map((name, index) => ({ jurisdiction: name, count: 8 - index }));
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "A" },
    { id: 2, jurisdiction: "H" },
    { id: 3, jurisdiction: "Z" },
  ], {
    filters: { q: "監視器" },
    jurisdiction_counts,
  });
  assert.equal(answer.sentences[1].text,
    "查詢條件：關鍵字「監視器」、轄區不限；全部命中的轄區分布：A 8 筆、B 7 筆、C 6 筆、D 5 筆、E 4 筆、F 3 筆、G 2 筆、H 1 筆。");
  assert.deepEqual(answer.sentences[1].record_ids, [1, 2]);
});

test("buildAskAnswer still caps the distribution at twelve jurisdictions", () => {
  const jurisdiction_counts = Array.from({ length: 14 }, (_, index) => ({ jurisdiction: `J${index + 1}`, count: 14 - index }));
  const answer = buildAskAnswer([{ id: 1, jurisdiction: "J13" }], { jurisdiction_counts });
  assert.ok(answer.sentences[1].text.includes("J12 3 筆"));
  assert.ok(!answer.sentences[1].text.includes("J13 2 筆"));
  assert.ok(answer.sentences[1].text.endsWith("等 14 個轄區。"));
  assert.deepEqual(answer.sentences[1].record_ids, []);
});
