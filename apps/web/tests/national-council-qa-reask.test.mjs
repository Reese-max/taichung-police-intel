import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaFollowupReaskSentence, councilQaIntentPrefix, REASK_PREFIX, REASK_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("reask sentence lists councilors who re-asked a police term after a follow-up commitment", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：路口監視器故障", outcome: "將於會後提供監視器維修清單" },
    { id: 2, kind: "council_qa", proposer: "王明哲", event_date: "2026-05-20", title: "王明哲議員問警察局：監視器修好了嗎", outcome: "已修復八成" },
    { id: 3, kind: "council_qa", proposer: "李大華", event_date: "2026-06-01", title: "李大華議員問警察局：監視器數量", outcome: "持續增設" },
    { id: 4, kind: "council_qa", proposer: "王明哲", event_date: "2026-02-01", title: "王明哲議員問警察局：監視器", outcome: "好" },
  ];
  assert.deepEqual(councilQaFollowupReaskSentence(records), {
    text: "承諾後同一議員再追問：王明哲議員 2026-03-01 獲答「將於會後提供監視器維修清單」（承諾用語：會後提供），之後 2026-05-20 再問「監視器」。" + REASK_NOTE,
    record_ids: [1, 2],
  });
});

test("reask sentence reports when no councilor re-asked after a commitment", () => {
  assert.deepEqual(councilQaFollowupReaskSentence([
    { id: 7, kind: "council_qa", proposer: "陳小美", event_date: "2026-04-01", title: "陳小美議員問警察局：詐騙案件", outcome: "送市府研究辦理" },
  ]), {
    text: REASK_PREFIX + "本頁 1 筆含承諾用語的答復，查不到同一議員之後再問同一警政詞的紀錄。" + REASK_NOTE,
    record_ids: [7],
  });
});

test("reask sentence is null without commitments", () => {
  assert.equal(councilQaFollowupReaskSentence(null), null);
  assert.equal(councilQaFollowupReaskSentence([]), null);
  assert.equal(councilQaFollowupReaskSentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-01-01", title: "王明哲議員問警察局：詐騙", outcome: "已偵破" },
  ]), null);
});

test("councilQaIntentPrefix maps re-ask questions to the reask sentence", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市警察局過去承諾過的事，議員後來有再追問嗎？"),
    REASK_PREFIX);
  assert.equal(
    councilQaIntentPrefix("吳議員要求會後提供的資料還沒結案的有哪些？"),
    "答復中含會後追蹤承諾");
});

test("national-ask includes the reask sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaFollowupReaskSentence(result.records, { councilor: councilorName })"));
});
