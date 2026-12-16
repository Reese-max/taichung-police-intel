import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyResultHintSentence,
  KHH_CATALOG_KEYWORD_SUGGESTION,
  KHH_CATALOG_KEYWORD_NOTE,
  EMPTY_COVERAGE_NOTE,
  UNCOVERED_LAW_NOTE,
} from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence Kaohsiung catalog-only keyword: basic case", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市", q: "詐騙" }, "");
  const expectedText =
    "可以改這樣問：" +
    KHH_CATALOG_KEYWORD_SUGGESTION +
    "；換較短的關鍵字或同義詞（原關鍵字「詐騙」）；拿掉轄區「高雄市」改查全國。" +
    KHH_CATALOG_KEYWORD_NOTE +
    EMPTY_COVERAGE_NOTE;
  assert.deepEqual(result, { text: expectedText, record_ids: [] });
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword: with councilor", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市", q: "詐騙" }, "", "王小明");
  assert.ok(result.text.startsWith("可以改這樣問：確認議員姓名「王小明」"));
  assert.ok(result.text.includes("；" + KHH_CATALOG_KEYWORD_SUGGESTION + "；換較短的關鍵字"));
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword: NOT triggered for other jurisdictions", () => {
  const result = emptyResultHintSentence({ jurisdiction: "臺中市", q: "詐騙" }, "");
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_NOTE));
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_SUGGESTION));
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword: NOT triggered without q", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市" }, "");
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_NOTE));
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_SUGGESTION));
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword: NOT triggered with whitespace-only q", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市", q: "   " }, "");
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_NOTE));
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_SUGGESTION));
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword: NOT triggered with kind set", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市", q: "詐騙", kind: "police_press_release" }, "");
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_NOTE));
  assert.ok(!result.text.includes(KHH_CATALOG_KEYWORD_SUGGESTION));
});

test("emptyResultHintSentence non-Kaohsiung output unchanged", () => {
  const result = emptyResultHintSentence({ jurisdiction: "臺中市", q: "詐騙" }, "");
  const expectedText =
    "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「詐騙」）；拿掉轄區「臺中市」改查全國。" +
    EMPTY_COVERAGE_NOTE;
  assert.deepEqual(result, { text: expectedText, record_ids: [] });
});

test("emptyResultHintSentence Kaohsiung catalog-only keyword with law keyword in question", () => {
  const result = emptyResultHintSentence({ jurisdiction: "高雄市", q: "罰則" }, "高雄市罰則");
  assert.ok(result.text.includes(KHH_CATALOG_KEYWORD_NOTE + UNCOVERED_LAW_NOTE));
  assert.ok(result.text.endsWith(EMPTY_COVERAGE_NOTE));
});
