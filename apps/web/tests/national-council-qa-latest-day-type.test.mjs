import assert from "node:assert/strict";
import test from "node:test";

import { meetingTypeFromQuestion, councilQaLatestDaySentence, councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", outcome: "會後提供書面資料。", event_date: "2026-09-30", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 2, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：監視器", outcome: "本局將於會後提供書面資料。", event_date: "2026-08-31", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 3, kind: "council_qa", proposer: "林小華", title: "林小華議員問警察局：警力", outcome: "已成立專責小組。", event_date: "2026-08-31", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 4, kind: "council_qa", outcome: "持續推動。", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
];

test("meetingTypeFromQuestion detects the meeting type named in the question", () => {
  assert.equal(meetingTypeFromQuestion("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料給哪位議員？"), "業務質詢");
  assert.equal(meetingTypeFromQuestion("最近一次業務 質詢"), "業務質詢");
  assert.equal(meetingTypeFromQuestion("最近一次市政總質詢問了什麼"), "總質詢");
  assert.equal(meetingTypeFromQuestion("桃園市警察局長在工作報告中承諾要改善的事項"), "工作報告");
  assert.equal(meetingTypeFromQuestion("委員會這個會期審查了哪些議案"), "審查議案");
  assert.equal(meetingTypeFromQuestion("最近一次質詢是什麼時候"), null);
  assert.equal(meetingTypeFromQuestion(undefined), null);
  assert.equal(meetingTypeFromQuestion(42), null);
});

test("councilQaLatestDaySentence picks the newest day of the asked meeting type", () => {
  const result = councilQaLatestDaySentence(records, { meetingType: "業務質詢" });
  assert.ok(result.text.startsWith("最近一次質詢日的質詢問答：2026-08-31（第4屆第8次定期會 業務質詢）共 2 筆："));
  assert.deepEqual(result.record_ids, [2, 3]);
});

test("councilQaLatestDaySentence falls back to the newest day overall without a matching type", () => {
  const expected = "最近一次質詢日的質詢問答：2026-09-30（第4屆第8次定期會 市政總質詢）共 1 筆：";
  for (const options of [undefined, { meetingType: null }, { meetingType: "工作報告" }, null]) {
    const result = councilQaLatestDaySentence(records, options);
    assert.ok(result.text.startsWith(expected));
    assert.deepEqual(result.record_ids, [1]);
  }
});

test("councilQaLatestDayFollowupSentence picks the newest day of the asked meeting type", () => {
  const result = councilQaLatestDayFollowupSentence(records, { meetingType: "業務質詢" });
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：2026-08-31（第4屆第8次定期會 業務質詢）共 2 筆質詢問答，其中 1 筆答復含承諾用語"));
  assert.deepEqual(result.record_ids, [2]);
});

test("councilQaLatestDayFollowupSentence without options keeps the newest day overall", () => {
  const result = councilQaLatestDayFollowupSentence(records);
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：2026-09-30（第4屆第8次定期會 市政總質詢）共 1 筆質詢問答，其中 1 筆答復含承諾用語"));
  assert.deepEqual(result.record_ids, [1]);
});

test("councilQaLatestDaySentence returns null when nothing is eligible", () => {
  assert.equal(councilQaLatestDaySentence([], { meetingType: "業務質詢" }), null);
});
