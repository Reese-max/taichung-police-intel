import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_LAW_ORDER_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_RECORDS_NOTE, UNCOVERED_RECORDS_WITH_BULLETIN_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("law question listing law orders and drafts uses the law order note and their ids", () => {
  assert.deepEqual(
    uncoveredSourceSentence("警政署最近發布了哪些法規命令", [
      { id: 3, kind: "police_law_order" },
      { id: 5, kind: "police_law_draft" },
      { id: 7, kind: "council_qa" },
    ]),
    { text: UNCOVERED_LAW_ORDER_NOTE, record_ids: [3, 5] },
  );
});

test("law question with a police_law record uses the law order note and its id", () => {
  assert.deepEqual(
    uncoveredSourceSentence("社會秩序維護法法規內容", [
      { id: 7, kind: "police_law" },
    ]),
    { text: UNCOVERED_LAW_ORDER_NOTE, record_ids: [7] },
  );
});

test("law ids keep input order, drop duplicates and invalid ids, cap at five", () => {
  const records = [2, 2, "4", 0, 3, 4, 5, 6, 7].map(id => ({ id, kind: "police_law_order" }));
  assert.deepEqual(uncoveredSourceSentence("警政署最近發布了哪些法規命令", records).record_ids, [2, 3, 4, 5, 6]);
});

test("the law order note keeps the 全國法規資料庫 marker prefix and names both kinds", () => {
  assert.ok(UNCOVERED_LAW_ORDER_NOTE.startsWith("本站目前還沒有收錄法規條文"));
  assert.ok(UNCOVERED_LAW_ORDER_NOTE.includes("法規命令"));
  assert.ok(UNCOVERED_LAW_ORDER_NOTE.includes("法規草案預告"));
});

test("law question with a law draft and a bulletin keeps the bulletin records note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則法規", [
      { id: 9, kind: "police_law_draft" },
      { id: 8, kind: "stats_bulletin" },
    ]),
    { text: UNCOVERED_LAW_ORDER_NOTE + UNCOVERED_RECORDS_WITH_BULLETIN_NOTE, record_ids: [9, 8] },
  );
});

test("law question without law-kind records keeps the old disclaimer", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", [{ id: 1, kind: "council_qa" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] },
  );
});

test("law question with only council records names the collected MOI police laws", () => {
  const out = uncoveredSourceSentence("社會秩序維護法的罰則與函釋", [{ id: 1, kind: "council_qa" }]);
  assert.equal(out.text, UNCOVERED_LAW_ORDER_NOTE + UNCOVERED_RECORDS_NOTE);
  assert.ok(out.text.includes("內政部警政類法規"));
  assert.deepEqual(out.record_ids, []);
});

test("stats-only question with a law order record keeps the stats disclaimer", () => {
  assert.deepEqual(
    uncoveredSourceSentence("去年詐騙統計", [{ id: 3, kind: "police_law_order" }]),
    { text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] },
  );
});
