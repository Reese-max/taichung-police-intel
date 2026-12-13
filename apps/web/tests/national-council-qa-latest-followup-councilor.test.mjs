import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const WANG_PLEDGED = { id: 1, kind: "council_qa", proposer: "王大明", event_date: "2026-08-06", title: "路口監視器", outcome: "本局將於會後提供書面資料。" };
const WANG_PLAIN = { id: 3, kind: "council_qa", proposer: "王大明", event_date: "2026-08-06", title: "警力配置", outcome: "持續辦理。" };
const LEE_PLEDGED = { id: 2, kind: "council_qa", proposer: "李小華", event_date: "2026-09-30", title: "詐騙防制", outcome: "會後提供專案報告。" };

test("councilQaLatestDayFollowupSentence scopes the latest day to the named councilor", () => {
  const result = councilQaLatestDayFollowupSentence([WANG_PLEDGED, WANG_PLAIN, LEE_PLEDGED], { councilor: "王大明" });
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：只計王大明議員，2026-08-06 共 2 筆質詢問答，其中 1 筆答復含承諾用語"));
  assert.deepEqual(result.record_ids, [1]);
});

test("councilQaLatestDayFollowupSentence without a matching councilor keeps the newest day overall", () => {
  const records = [WANG_PLEDGED, WANG_PLAIN, LEE_PLEDGED];
  for (const options of [undefined, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }]) {
    const result = councilQaLatestDayFollowupSentence(records, options);
    assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：2026-09-30 共 1 筆質詢問答，其中 1 筆答復含承諾用語"));
    assert.ok(!result.text.includes("只計"));
    assert.deepEqual(result.record_ids, [2]);
  }
});

test("councilQaLatestDayFollowupSentence scoped no-pledge branch names the councilor", () => {
  const result = councilQaLatestDayFollowupSentence([WANG_PLAIN, LEE_PLEDGED], { councilor: "王大明" });
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：只計王大明議員，2026-08-06 共 1 筆質詢問答，答復都沒有"));
  assert.deepEqual(result.record_ids, [3]);
});

test("councilQaLatestDayFollowupSentence applies councilor before meeting type", () => {
  const records = [
    { ...WANG_PLEDGED, case_number: "第4屆第8次定期會 業務質詢" },
    { id: 4, kind: "council_qa", proposer: "王大明", event_date: "2026-09-01", case_number: "第4屆第8次定期會 市政總質詢", title: "市政總質詢", outcome: "會後補充說明。" },
    { ...LEE_PLEDGED, case_number: "第4屆第8次定期會 業務質詢" },
  ];
  const result = councilQaLatestDayFollowupSentence(records, { councilor: "王大明", meetingType: "業務質詢" });
  assert.ok(result.text.startsWith("最近一次質詢日的會後追蹤承諾：只計王大明議員，2026-08-06（第4屆第8次定期會 業務質詢）共 1 筆質詢問答，其中 1 筆答復含承諾用語"));
  assert.deepEqual(result.record_ids, [1]);
});

test("national-ask passes the councilor to the latest-day follow-up sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaLatestDayFollowupSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
