import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, FRAUD_STATISTIC_KIND_SUGGESTION, DATASET_KIND_SUGGESTION, PRESS_RELEASE_KIND_SUGGESTION, STATS_BULLETIN_KIND_SUGGESTION, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence suggests dropping the fraud statistic kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "fraud_statistic" }, "警政署打詐儀錶板最近公布了哪些執行成效？"),
    { text: "可以改這樣問：" + FRAUD_STATISTIC_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence suggests dropping the dataset kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "dataset" }, "警政署有哪些開放資料集？"),
    { text: "可以改這樣問：" + DATASET_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence appends the fraud statistic kind suggestion after jurisdiction suggestions", () => {
  const { text } = emptyResultHintSentence({ jurisdiction: "臺中市", kind: "fraud_statistic" }, "臺中市打詐成效");
  assert.ok(text.startsWith("可以改這樣問：拿掉轄區「臺中市」改查全國；" + FRAUD_STATISTIC_KIND_SUGGESTION));
});

test("emptyResultHintSentence fraud statistic kind suggestion does not mention other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "fraud_statistic" }, "警政署打詐儀錶板最近公布了哪些執行成效？");
  assert.ok(!text.includes(DATASET_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!text.includes(STATS_BULLETIN_KIND_SUGGESTION));
});

test("emptyResultHintSentence dataset kind suggestion does not mention other kinds", () => {
  const { text } = emptyResultHintSentence({ kind: "dataset" }, "警政署有哪些開放資料集？");
  assert.ok(!text.includes(FRAUD_STATISTIC_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!text.includes(STATS_BULLETIN_KIND_SUGGESTION));
});

test("emptyResultHintSentence adds no fraud or dataset kind suggestion without those kinds", () => {
  const { text } = emptyResultHintSentence({ q: "酒駕" }, "酒駕");
  assert.ok(!text.includes(FRAUD_STATISTIC_KIND_SUGGESTION));
  assert.ok(!text.includes(DATASET_KIND_SUGGESTION));
});
