import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, FOLLOWUP_NOTE }
  from "../../../workers/query-gateway/src/national-answer.js";

const RECORDS = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：監視器", event_date: "2026-05-20", proposer: "王明哲", authority: null, case_number: "第4屆第5次定期會 市政總質詢", outcome: "會後提供書面資料" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "李大華議員問警察局：詐騙", event_date: "2026-06-01", proposer: "李大華", authority: null, case_number: "第4屆第5次定期會 業務質詢", outcome: "將送市府研究辦理" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "陳小美議員問警察局：酒駕", event_date: "2026-06-10", proposer: "陳小美", authority: null, case_number: "第4屆第5次定期會 業務質詢", outcome: "已加強取締" },
  { id: 4, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：交通", event_date: "2026-06-05", proposer: "王明哲", authority: null, case_number: "第4屆第5次定期會 業務質詢", outcome: "會後補充說明" },
];

const followupSentence = (councilor, meeting_type) => {
  const answer = buildAskAnswer(RECORDS, { total: 4, asks_interpellation: true, filters: {}, councilor, meeting_type });
  return answer.sentences.find(entry => entry.text.startsWith("答復中含會後追蹤承諾"));
};

const UNSCOPED = {
  text: "答復中含會後追蹤承諾的 3 筆（依日期由新到舊列前 3 筆）："
    + "2026-06-05 王明哲議員問，警察局答「會後補充說明」（承諾用語：會後補充）；"
    + "2026-06-01 李大華議員問，警察局答「將送市府研究辦理」（承諾用語：送市府研究、研究辦理）；"
    + "2026-05-20 王明哲議員問，警察局答「會後提供書面資料」（承諾用語：會後提供、書面資料）。"
    + FOLLOWUP_NOTE,
  record_ids: [4, 2, 1],
};

test("buildAskAnswer narrows the follow-up sentence to the asked councilor", () => {
  assert.deepEqual(followupSentence("王明哲"), {
    text: "答復中含會後追蹤承諾的 2 筆（只計王明哲議員的紀錄，依日期由新到舊列前 2 筆）："
      + "2026-06-05 王明哲議員問，警察局答「會後補充說明」（承諾用語：會後補充）；"
      + "2026-05-20 王明哲議員問，警察局答「會後提供書面資料」（承諾用語：會後提供、書面資料）。"
      + FOLLOWUP_NOTE,
    record_ids: [4, 1],
  });
});

test("buildAskAnswer narrows the follow-up sentence by councilor and meeting type", () => {
  assert.deepEqual(followupSentence(" 王明哲 ", "業務質詢"), {
    text: "答復中含會後追蹤承諾的 1 筆（只計王明哲議員、案號含「業務質詢」的紀錄，依日期由新到舊列前 1 筆）："
      + "2026-06-05 王明哲議員問，警察局答「會後補充說明」（承諾用語：會後補充）。"
      + FOLLOWUP_NOTE,
    record_ids: [4],
  });
});

test("buildAskAnswer keeps the councilor scope when the meeting type has no match", () => {
  assert.deepEqual(followupSentence("王明哲", "審查議案"), followupSentence("王明哲"));
});

test("buildAskAnswer keeps the full follow-up list without a matching councilor", () => {
  for (const councilor of ["陳小美", "張三", undefined, null, "", "   "]) {
    assert.deepEqual(followupSentence(councilor), UNSCOPED, `councilor=${JSON.stringify(councilor)}`);
  }
});
