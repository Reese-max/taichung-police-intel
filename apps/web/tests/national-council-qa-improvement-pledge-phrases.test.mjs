import assert from "node:assert/strict";
import test from "node:test";

import { IMPROVEMENT_PLEDGE_PHRASES, councilQaImprovementPledgeSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const ORIGINAL_PHRASES = ["會加強", "將加強", "持續加強", "會改善", "將改善", "儘速改善", "會改進", "將改進", "會強化", "將強化", "持續強化", "會增設", "將增設"];

const NEW_PHRASES = ["會再加強", "將再加強", "會再改善", "將再改善", "會再強化", "將再強化", "持續改善", "積極改善"];

test("IMPROVEMENT_PLEDGE_PHRASES keeps the original 13 phrases in order and stays frozen", () => {
  assert.deepEqual(IMPROVEMENT_PLEDGE_PHRASES.slice(0, 13), ORIGINAL_PHRASES);
  assert.equal(IMPROVEMENT_PLEDGE_PHRASES.length, 21);
  assert.ok(Object.isFrozen(IMPROVEMENT_PLEDGE_PHRASES));
});

test("councilQaImprovementPledgeSentence recognises each new pledge phrase", () => {
  for (const phrase of NEW_PHRASES) {
    const result = councilQaImprovementPledgeSentence([
      { id: 1, kind: "council_qa", outcome: "本局" + phrase + "相關作為。", event_date: "2026-10-01" },
    ]);
    assert.notEqual(result, null, `expected a pledge sentence for ${phrase}`);
    assert.deepEqual(result.record_ids, [1]);
    assert.ok(result.text.includes(`（承諾用語：${phrase}）`), `expected 承諾用語 to list ${phrase}: ${result.text}`);
  }
});

test("councilQaImprovementPledgeSentence lists matched phrases in array order", () => {
  const result = councilQaImprovementPledgeSentence([
    { id: 2, kind: "council_qa", outcome: "本局會持續改善，並將再強化宣導。", event_date: "2026-11-01" },
  ]);
  assert.notEqual(result, null);
  assert.ok(result.text.includes("（承諾用語：將再強化、持續改善）"), result.text);
});

test("councilQaImprovementPledgeSentence matches phrases split by whitespace", () => {
  const result = councilQaImprovementPledgeSentence([
    { id: 1, kind: "council_qa", outcome: "本局會再 加強巡邏。", event_date: "2026-10-01" },
  ]);
  assert.notEqual(result, null);
  assert.ok(result.text.includes("（承諾用語：會再加強）"), result.text);
});

test("councilQaImprovementPledgeSentence still returns null for non-pledge outcomes", () => {
  assert.equal(councilQaImprovementPledgeSentence([
    { id: 3, kind: "council_qa", outcome: "已完成改善工程。", event_date: "2026-01-01" },
  ]), null);
  assert.equal(councilQaImprovementPledgeSentence([
    { id: 4, kind: "bill", outcome: "會再加強", event_date: "2026-01-01" },
  ]), null);
});
