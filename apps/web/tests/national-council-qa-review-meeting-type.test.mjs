import assert from "node:assert/strict";
import test from "node:test";

import { councilQaAnswerTimelineSentence, meetingTypeFromQuestion, TIMELINE_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("meetingTypeFromQuestion maps 審查會 questions to 審查議案", () => {
  assert.equal(
    meetingTypeFromQuestion("臺中市警察局長被問到霧峰分局整建時，在審查會上怎麼說明？"),
    "審查議案");
  assert.equal(
    meetingTypeFromQuestion("委員會審查時警察局怎麼答"),
    "審查議案");
  assert.equal(
    meetingTypeFromQuestion("委員會這個會期審查了哪些議案"),
    "審查議案");
});

test("meetingTypeFromQuestion still requires 審查 plus a review-meeting keyword", () => {
  assert.equal(meetingTypeFromQuestion("預算審查時警察局怎麼答"), null);
  assert.equal(meetingTypeFromQuestion("警消環衛委員會最近開會問了什麼"), null);
  assert.equal(meetingTypeFromQuestion("最近一次業務質詢在審查會之後嗎"), "業務質詢");
});

test("timeline sentence scopes to 審查議案 case numbers for 審查會 questions", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王大明", outcome: "甲答", event_date: "2026-05-06", case_number: "第4屆第7次定期會 各委員會審查議案" },
    { id: 2, kind: "council_qa", proposer: "王大明", outcome: "乙答", event_date: "2026-05-20", case_number: "第4屆第7次定期會 業務質詢" },
    { id: 3, kind: "council_qa", proposer: "王大明", outcome: "丙答", event_date: "2026-11-10", case_number: "第4屆第8次定期會 各委員會審查議案" },
  ];
  const result = councilQaAnswerTimelineSentence(records, {
    meetingType: meetingTypeFromQuestion("在審查會上怎麼說明？"),
  });
  assert.equal(result.text,
    "警察局答復時間軸（依日期由舊到新，只計案號含「審查議案」的 2 筆）："
    + "2026-05-06 王大明議員問，警察局答「甲答」；"
    + "2026-11-10 王大明議員問，警察局答「丙答」。"
    + TIMELINE_NOTE);
  assert.deepEqual(result.record_ids, [1, 3]);
});
