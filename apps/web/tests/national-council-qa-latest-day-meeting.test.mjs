import assert from "node:assert/strict";
import test from "node:test";

import { councilQaLatestDaySentence, councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "吳佩芸", authority: "李警察局長", title: "吳佩芸議員問警察局：路口監視器增設進度", outcome: "本局將於會後提供書面資料。", event_date: "2026-08-31", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙案件破獲情形", outcome: "已成立專責小組。", event_date: "2026-08-31", case_number: " 第4屆第8次定期會 業務質詢 " },
  { id: 3, kind: "council_qa", proposer: "林小華", title: "林小華議員問警察局：霧峰分局整建", outcome: "持續推動。", event_date: "2026-08-06", case_number: "第4屆第8次定期會 各委員會審查議案" },
];

test("councilQaLatestDaySentence names the meeting type of the newest day", () => {
  const result = councilQaLatestDaySentence(records);
  assert.ok(result.text.startsWith("最近一次質詢日的質詢問答：2026-08-31（第4屆第8次定期會 業務質詢）共 2 筆："));
  assert.ok(!result.text.includes("各委員會審查議案"));
  assert.deepEqual(result.record_ids, [1, 2]);
});

test("councilQaLatestDayFollowupSentence names the meeting type of the newest day", () => {
  const result = councilQaLatestDayFollowupSentence(records);
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：2026-08-31（第4屆第8次定期會 業務質詢）共 2 筆質詢問答，其中 1 筆答復含承諾用語"));
});

test("councilQaLatestDayFollowupSentence names the meeting type when no reply pledges", () => {
  const result = councilQaLatestDayFollowupSentence([records[1]]);
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：2026-08-31（第4屆第8次定期會 業務質詢）共 1 筆質詢問答，答復都沒有"));
});

test("councilQaLatestDaySentence lists two distinct meeting labels", () => {
  const result = councilQaLatestDaySentence([
    { id: 21, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "第4屆第8次定期會 業務質詢" },
    { id: 22, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "市政總質詢" },
  ]);
  assert.ok(result.text.startsWith("最近一次質詢日的質詢問答：2026-09-30（第4屆第8次定期會 業務質詢、市政總質詢）共 2 筆："));
});

test("councilQaLatestDaySentence abbreviates three or more distinct meeting labels", () => {
  const result = councilQaLatestDaySentence([
    { id: 31, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "A場" },
    { id: 32, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "B場" },
    { id: 33, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "C場" },
  ]);
  assert.ok(result.text.startsWith("最近一次質詢日的質詢問答：2026-09-30（A場、B場等 3 種場次）共 3 筆："));
});

test("councilQaLatestDaySentence adds no label when case_number is blank or missing", () => {
  const result = councilQaLatestDaySentence([
    { id: 41, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30" },
    { id: 42, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: null },
    { id: 43, kind: "council_qa", outcome: "已處理。", event_date: "2026-09-30", case_number: "   " },
  ]);
  assert.ok(result.text.startsWith("最近一次質詢日的質詢問答：2026-09-30 共 3 筆："));
});
