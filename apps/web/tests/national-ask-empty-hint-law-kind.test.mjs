import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, LAW_ORDER_KIND_SUGGESTION, LAW_DRAFT_KIND_SUGGESTION, LAW_ORDER_SUGGESTION, DATASET_KIND_SUGGESTION, PRESS_RELEASE_KIND_SUGGESTION, STATS_BULLETIN_KIND_SUGGESTION, FRAUD_STATISTIC_KIND_SUGGESTION, UNCOVERED_LAW_NOTE, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence suggests dropping the law order kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "police_law_order" }, "警政署最近發布了哪些法規命令？"),
    { text: "可以改這樣問：" + LAW_ORDER_KIND_SUGGESTION + "。" + UNCOVERED_LAW_NOTE + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence suggests dropping the law draft kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "police_law_draft" }, "警政署最近有哪些法規草案預告？"),
    { text: "可以改這樣問：" + LAW_DRAFT_KIND_SUGGESTION + "。" + UNCOVERED_LAW_NOTE + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence appends the law order kind suggestion after the keyword suggestion", () => {
  const { text } = emptyResultHintSentence({ q: "槍砲", kind: "police_law_order" }, "槍砲法規命令");
  assert.ok(text.startsWith("可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「槍砲」）；" + LAW_ORDER_KIND_SUGGESTION));
});

test("emptyResultHintSentence law order kind suggestion does not mention other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "police_law_order" }, "警政署最近發布了哪些法規命令？");
  assert.ok(!text.includes(LAW_DRAFT_KIND_SUGGESTION));
  assert.ok(!text.includes(LAW_ORDER_SUGGESTION));
  assert.ok(!text.includes(DATASET_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!text.includes(STATS_BULLETIN_KIND_SUGGESTION));
  assert.ok(!text.includes(FRAUD_STATISTIC_KIND_SUGGESTION));
});

test("emptyResultHintSentence law draft kind suggestion does not mention other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "police_law_draft" }, "警政署最近有哪些法規草案預告？");
  assert.ok(!text.includes(LAW_ORDER_KIND_SUGGESTION));
  assert.ok(!text.includes(LAW_ORDER_SUGGESTION));
});

test("emptyResultHintSentence adds no law kind suggestion without those kinds", () => {
  const { text } = emptyResultHintSentence({ q: "酒駕" }, "酒駕");
  assert.ok(!text.includes(LAW_ORDER_KIND_SUGGESTION));
  assert.ok(!text.includes(LAW_DRAFT_KIND_SUGGESTION));
});
