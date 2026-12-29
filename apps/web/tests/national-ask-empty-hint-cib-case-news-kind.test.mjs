import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, CIB_CASE_NEWS_KIND_SUGGESTION, CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION, PRESS_RELEASE_KIND_SUGGESTION, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("CIB_CASE_NEWS_KIND_SUGGESTION text", () => {
  assert.equal(CIB_CASE_NEWS_KIND_SUGGESTION, "不限刑事局破案快訊，改查議會質詢、立法院與採購等全部紀錄");
});

test("emptyResultHintSentence suggests dropping the cib case news kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "cib_case_news" }, "刑事局最近有哪些破案快訊？"),
    { text: "可以改這樣問：" + CIB_CASE_NEWS_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence cib case news kind suggestion does not use the generic fallback or other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "cib_case_news" }, "刑事局最近有哪些破案快訊？");
  assert.ok(!text.includes("寫出轄區（例如臺中市）"));
  assert.ok(!text.includes(CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
});

test("emptyResultHintSentence appends the cib case news kind suggestion after the keyword suggestion", () => {
  const { text } = emptyResultHintSentence({ q: "詐騙", kind: "cib_case_news" }, "刑事局破獲哪些詐騙案？");
  assert.ok(text.startsWith("可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「詐騙」）；" + CIB_CASE_NEWS_KIND_SUGGESTION));
});

test("emptyResultHintSentence adds no cib case news kind suggestion without that kind", () => {
  const { text: noKind } = emptyResultHintSentence({ q: "酒駕" }, "酒駕");
  assert.ok(!noKind.includes(CIB_CASE_NEWS_KIND_SUGGESTION));
  const { text: pressRelease } = emptyResultHintSentence({ kind: "police_press_release" }, "警政署最近發布了哪些新聞稿？");
  assert.ok(!pressRelease.includes(CIB_CASE_NEWS_KIND_SUGGESTION));
});
