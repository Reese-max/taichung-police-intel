import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION, LAW_ORDER_KIND_SUGGESTION, LAW_DRAFT_KIND_SUGGESTION, DATASET_KIND_SUGGESTION, PRESS_RELEASE_KIND_SUGGESTION, STATS_BULLETIN_KIND_SUGGESTION, FRAUD_STATISTIC_KIND_SUGGESTION, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION text", () => {
  assert.equal(CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION, "不限憲法法庭判決，改查議會質詢、立法院與採購等全部紀錄");
});

test("emptyResultHintSentence suggests dropping the constitutional judgment kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "constitutional_judgment" }, "憲法法庭最近有哪些判決？"),
    { text: "可以改這樣問：" + CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence constitutional judgment kind suggestion does not use the generic fallback or other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "constitutional_judgment" }, "憲法法庭最近有哪些判決？");
  assert.ok(!text.includes("寫出轄區（例如臺中市）"));
  assert.ok(!text.includes(LAW_ORDER_KIND_SUGGESTION));
  assert.ok(!text.includes(LAW_DRAFT_KIND_SUGGESTION));
  assert.ok(!text.includes(DATASET_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!text.includes(STATS_BULLETIN_KIND_SUGGESTION));
  assert.ok(!text.includes(FRAUD_STATISTIC_KIND_SUGGESTION));
});

test("emptyResultHintSentence appends the constitutional judgment kind suggestion after the keyword suggestion", () => {
  const { text } = emptyResultHintSentence({ q: "集會遊行", kind: "constitutional_judgment" }, "憲法法庭有關集會遊行的判決");
  assert.ok(text.startsWith("可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「集會遊行」）；" + CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION));
});

test("emptyResultHintSentence adds no constitutional judgment kind suggestion without that kind", () => {
  const { text: noKind } = emptyResultHintSentence({ q: "酒駕" }, "酒駕");
  assert.ok(!noKind.includes(CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION));
  const { text: lawOrder } = emptyResultHintSentence({ kind: "police_law_order" }, "警政署最近發布了哪些法規命令？");
  assert.ok(!lawOrder.includes(CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION));
});
