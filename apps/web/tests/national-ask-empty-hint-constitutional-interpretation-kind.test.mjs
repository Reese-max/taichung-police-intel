import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION, CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION, LAW_ORDER_KIND_SUGGESTION, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION text", () => {
  assert.equal(CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION, "不限大法官解釋，改查議會質詢、立法院與採購等全部紀錄");
});

test("emptyResultHintSentence suggests dropping the constitutional interpretation kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "constitutional_interpretation" }, "大法官最近有哪些解釋？"),
    { text: "可以改這樣問：" + CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence constitutional interpretation kind suggestion does not use the generic fallback or other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "constitutional_interpretation" }, "大法官最近有哪些解釋？");
  assert.ok(!text.includes("寫出轄區（例如臺中市）"));
  assert.ok(!text.includes(CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION));
  assert.ok(!text.includes(LAW_ORDER_KIND_SUGGESTION));
});

test("emptyResultHintSentence appends the constitutional interpretation kind suggestion after the keyword suggestion", () => {
  const { text } = emptyResultHintSentence({ q: "集會遊行", kind: "constitutional_interpretation" }, "大法官對集會遊行的解釋");
  assert.ok(text.startsWith("可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「集會遊行」）；" + CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION));
});

test("emptyResultHintSentence adds no constitutional interpretation kind suggestion without that kind", () => {
  const { text: noKind } = emptyResultHintSentence({ q: "酒駕" }, "酒駕");
  assert.ok(!noKind.includes(CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION));
  const { text: judgment } = emptyResultHintSentence({ kind: "constitutional_judgment" }, "憲法法庭最近有哪些判決？");
  assert.ok(!judgment.includes(CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION));
});
