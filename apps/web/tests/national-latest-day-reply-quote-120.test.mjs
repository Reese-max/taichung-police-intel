import assert from "node:assert/strict";
import test from "node:test";

import { councilQaLatestDaySentence, councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";

test("councilQaLatestDaySentence quotes the police reply up to 120 chars with an ellipsis", () => {
  const result = councilQaLatestDaySentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：路口監視器", outcome: "字".repeat(130) },
  ]);
  assert.ok(result.text.includes(`答「${"字".repeat(120)}…」`));
  assert.ok(!result.text.includes("字".repeat(121)));
});

test("councilQaLatestDaySentence keeps a reply of 100 chars whole without an ellipsis", () => {
  const result = councilQaLatestDaySentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：路口監視器", outcome: "答".repeat(100) },
  ]);
  assert.ok(result.text.includes(`「${"答".repeat(100)}」`));
});

test("councilQaLatestDaySentence still clips the question title at 40 chars", () => {
  const result = councilQaLatestDaySentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：" + "題".repeat(50), outcome: "簡短答復" },
  ]);
  assert.ok(result.text.includes(`問「${"題".repeat(40)}…」`));
});

test("councilQaLatestDayFollowupSentence quotes the pledged reply up to 120 chars", () => {
  const result = councilQaLatestDayFollowupSentence([
    { id: 2, kind: "council_qa", proposer: "李大華", event_date: "2026-04-01", title: "李大華議員問警察局：警力", outcome: "會後提供" + "字".repeat(130) },
  ]);
  assert.ok(result.text.includes(`答「會後提供${"字".repeat(116)}…」`));
  assert.ok(result.text.includes("承諾用語：會後提供"));
  assert.ok(!result.text.includes("字".repeat(117)));
});
