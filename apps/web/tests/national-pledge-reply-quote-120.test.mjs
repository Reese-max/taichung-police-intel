import assert from "node:assert/strict";
import test from "node:test";

import { councilQaFollowupReaskSentence, councilQaUnclearReplySentence, councilQaImprovementPledgeSentence } from "../../../workers/query-gateway/src/national-forecast.js";

test("reask sentence quotes the police reply up to 120 chars", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：路口監視器故障", outcome: "將於會後提供" + "字".repeat(130) },
    { id: 2, kind: "council_qa", proposer: "王明哲", event_date: "2026-05-20", title: "王明哲議員問警察局：監視器修好了嗎", outcome: "已修復" },
  ];
  const { text } = councilQaFollowupReaskSentence(records);
  assert.ok(text.includes("獲答「將於會後提供" + "字".repeat(114) + "…」"));
  assert.ok(!text.includes("字".repeat(115)));
});

test("unclear-reply sentence quotes the police reply up to 120 chars", () => {
  const { text } = councilQaUnclearReplySentence([
    { id: 3, kind: "council_qa", proposer: "李大華", event_date: "2026-04-01", title: "李大華議員問警察局：警力", outcome: "將研議" + "字".repeat(130) },
  ]);
  assert.ok(text.includes("答「將研議" + "字".repeat(117) + "…」"));
  assert.ok(!text.includes("字".repeat(118)));
});

test("improvement-pledge sentence quotes the police reply up to 120 chars", () => {
  const { text } = councilQaImprovementPledgeSentence([
    { id: 4, kind: "council_qa", proposer: "陳小美", event_date: "2026-04-02", title: "陳小美議員問警察局：酒駕", outcome: "將加強" + "字".repeat(130) },
  ]);
  assert.ok(text.includes("答「將加強" + "字".repeat(117) + "…」"));
  assert.ok(!text.includes("字".repeat(118)));
});

test("improvement-pledge sentence does not add an ellipsis to replies within 120 chars", () => {
  const { text } = councilQaImprovementPledgeSentence([
    { id: 4, kind: "council_qa", proposer: "陳小美", event_date: "2026-04-02", title: "陳小美議員問警察局：酒駕", outcome: "將加強" + "答".repeat(97) },
  ]);
  assert.ok(text.includes("「將加強" + "答".repeat(97) + "」"));
});

test("unclear-reply sentence still clips the question title at 40 chars", () => {
  const { text } = councilQaUnclearReplySentence([
    { id: 3, kind: "council_qa", proposer: "李大華", event_date: "2026-04-01", title: "李大華議員問警察局：" + "題".repeat(50), outcome: "將研議" + "字".repeat(130) },
  ]);
  assert.ok(text.includes("問「" + "題".repeat(40) + "…」"));
});
