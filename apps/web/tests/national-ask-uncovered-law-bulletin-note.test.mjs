import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_BULLETIN_NOTE, UNCOVERED_RECORDS_NOTE, UNCOVERED_RECORDS_WITH_BULLETIN_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("law-only question listing a bulletin names the bulletin in the records note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", [{ id: 4, kind: "council_qa" }, { id: 8, kind: "stats_bulletin" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_WITH_BULLETIN_NOTE, record_ids: [8] },
  );
});

test("law-only bulletin record_ids keep input order, drop duplicates and cap at five", () => {
  const records = [2, 2, 3, 4, 5, 6, 7].map(id => ({ id, kind: "stats_bulletin" }));
  assert.deepEqual(uncoveredSourceSentence("酒駕罰則是什麼", records).record_ids, [2, 3, 4, 5, 6]);
});

test("law-only question with only unusable bulletin ids keeps the records note", () => {
  const records = [{ id: "4", kind: "stats_bulletin" }, { id: 0, kind: "stats_bulletin" }];
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", records),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] },
  );
});

test("law-only question without bulletin records keeps the records note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", [{ id: 1, kind: "council_qa" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] },
  );
});

test("statistics question with a bulletin still uses the stats bulletin note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("去年詐騙統計", [{ id: 9, kind: "stats_bulletin" }]),
    { text: UNCOVERED_STATS_BULLETIN_NOTE, record_ids: [9] },
  );
});

test("the bulletin records note names 警政統計通報 without the old disclaimer", () => {
  assert.ok(UNCOVERED_RECORDS_WITH_BULLETIN_NOTE.includes("警政統計通報"));
  assert.ok(!UNCOVERED_RECORDS_WITH_BULLETIN_NOTE.includes("不是法規條文或統計數字"));
});
