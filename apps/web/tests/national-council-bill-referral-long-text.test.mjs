import assert from "node:assert/strict";
import test from "node:test";

import { councilBillReferralSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const TITLE = "建請增設路口監視器" + "以維護治安".repeat(14);
const OUTCOME = "照案通過；送市府研究辦理，" + "並請警察局評估".repeat(11);

test("councilBillReferralSentence quotes titles and outcomes up to 120 chars without ellipsis", () => {
  const result = councilBillReferralSentence([
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: TITLE, outcome: OUTCOME },
  ]);
  assert.notEqual(result, null);
  assert.ok(result.text.includes(`臺中市「${TITLE}」`));
  assert.ok(result.text.includes(`結果 ${OUTCOME}`));
  assert.ok(!result.text.includes("…"));
});

test("councilBillReferralSentence clips titles and outcomes beyond 120 chars", () => {
  const outcome = "送市府研究辦理" + "乙".repeat(130);
  const result = councilBillReferralSentence([
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲".repeat(130), outcome },
  ]);
  assert.notEqual(result, null);
  assert.ok(result.text.includes(`「${"甲".repeat(120)}…」`));
  assert.ok(result.text.includes(`結果 ${Array.from(outcome).slice(0, 120).join("")}…`));
});

test("councilBillReferralSentence quotes up to 120 chars in the latest-session branch", () => {
  const result = councilBillReferralSentence([
    { id: 2, kind: "bill", jurisdiction: "臺中市", title: TITLE, case_number: "第4屆 第8次 定期會 第99號", outcome: OUTCOME },
  ], { latestSession: true });
  assert.notEqual(result, null);
  assert.ok(result.text.includes(`「${TITLE}」`));
  assert.ok(result.text.includes(`結果 ${OUTCOME}`));
});
