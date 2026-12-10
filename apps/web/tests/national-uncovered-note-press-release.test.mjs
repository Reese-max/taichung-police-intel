import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_RECORDS_NOTE, UNCOVERED_RECORDS_WITH_BULLETIN_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("UNCOVERED_RECORDS_NOTE names 警政署新聞稿", () => {
  assert.equal(UNCOVERED_RECORDS_NOTE, "以下紀錄是提到相關主題的議會、立法院、採購資料或警政署新聞稿，不是法規條文或統計數字。");
});

test("UNCOVERED_RECORDS_WITH_BULLETIN_NOTE names 警政署新聞稿", () => {
  assert.equal(UNCOVERED_RECORDS_WITH_BULLETIN_NOTE, "以下紀錄是提到相關主題的議會、立法院、採購資料、警政署新聞稿或警政統計通報，不是法規條文；警政統計通報只收錄標題、日期與摘要，數字請開啟官方原文查證。");
});

test("law question with a press release record uses the note naming 警政署新聞稿", () => {
  assert.deepEqual(
    uncoveredSourceSentence("詐欺犯罪危害防制條例的罰則", [{ id: 7, kind: "police_press_release" }]),
    { text: UNCOVERED_LAW_NOTE + "以下紀錄是提到相關主題的議會、立法院、採購資料或警政署新聞稿，不是法規條文或統計數字。", record_ids: [] },
  );
});

test("law question with a bulletin record uses the note naming 警政署新聞稿與警政統計通報", () => {
  const result = uncoveredSourceSentence("罰則", [{ id: 3, kind: "stats_bulletin" }]);
  assert.ok(result.text.endsWith("警政署新聞稿或警政統計通報，不是法規條文；警政統計通報只收錄標題、日期與摘要，數字請開啟官方原文查證。"));
  assert.deepEqual(result.record_ids, [3]);
});
