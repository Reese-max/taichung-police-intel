import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_STATS_BULLETIN_NOTE, UNCOVERED_STATS_FRAUD_NOTE, UNCOVERED_FRAUD_ADDENDUM, UNCOVERED_RECORDS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("statistics question with a fraud_statistic record points at the fraud statistics", () => {
  assert.deepEqual(
    uncoveredSourceSentence("打詐儀錶板最近的統計", [{ id: 4, kind: "council_qa" }, { id: 8, kind: "fraud_statistic" }]),
    { text: UNCOVERED_STATS_FRAUD_NOTE, record_ids: [8] },
  );
});

test("statistics question with bulletin and fraud records mentions both", () => {
  assert.deepEqual(
    uncoveredSourceSentence("打詐儀錶板最近的統計", [{ id: 2, kind: "stats_bulletin" }, { id: 8, kind: "fraud_statistic" }]),
    { text: UNCOVERED_STATS_BULLETIN_NOTE + UNCOVERED_FRAUD_ADDENDUM, record_ids: [2, 8] },
  );
});

test("law and statistics question with a fraud record keeps the law note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則與詐騙統計", [{ id: 8, kind: "fraud_statistic" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_STATS_FRAUD_NOTE, record_ids: [8] },
  );
});

test("fraud record_ids keep input order, drop duplicates and cap at five", () => {
  const records = [1, 2, 3, 4, 5, 6, 1].map(id => ({ id, kind: "fraud_statistic" }));
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", records).record_ids, [1, 2, 3, 4, 5]);
});

test("fraud records with unusable ids are skipped", () => {
  const records = [{ id: "4", kind: "fraud_statistic" }, { id: 0, kind: "fraud_statistic" }, { id: 1.5, kind: "fraud_statistic" }, null];
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", records), { text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] });
});

test("fraud note keeps the marker prefix the web page looks for", () => {
  assert.ok(UNCOVERED_STATS_FRAUD_NOTE.startsWith("本站目前還沒有收錄警政統計數字"));
});

test("law-only question with a fraud record keeps the old wording", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", [{ id: 8, kind: "fraud_statistic" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] },
  );
});
