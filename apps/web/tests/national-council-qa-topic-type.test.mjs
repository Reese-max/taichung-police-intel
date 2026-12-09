import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaTopicSentence, FORECAST_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙集團猖獗", event_date: "2026-09-30", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙車手", event_date: "2026-08-31", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 3, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：酒駕取締", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 4, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕累犯", event_date: "2026-09-29", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 5, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕臨檢", event_date: "2026-09-28", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 6, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：路燈維修", event_date: "2026-09-27", case_number: "第4屆第8次定期會 各委員會審查議案" },
];

test("councilQaTopicSentence scopes the named councilor's questions to the asked meeting type", () => {
  const result = councilQaTopicSentence(records, { councilor: "王大明", meetingType: "業務質詢" });
  assert.equal(result.text, "依本頁質詢問答排序，議員較常問警察局的警政詞：（只計王大明議員、案號含「業務質詢」的 2 筆）詐騙 1 筆（最近 2026-08-31）、酒駕 1 筆（最近 2026-08-06）。最常見的「詐騙」最近一筆依據：2026-08-31「王大明議員問警察局：詐騙車手」。" + FORECAST_NOTE);
  assert.deepEqual(result.record_ids, [2, 3]);
});

test("councilQaTopicSentence scopes all questions to the asked meeting type", () => {
  const result = councilQaTopicSentence(records, { meetingType: "業務質詢" });
  assert.equal(result.text, "依本頁質詢問答排序，議員較常問警察局的警政詞：（只計案號含「業務質詢」的 3 筆）酒駕 2 筆（最近 2026-09-29）、詐騙 1 筆（最近 2026-08-31）。最常見的「酒駕」最近一筆依據：2026-09-29「吳佩芸議員問警察局：酒駕累犯」。" + FORECAST_NOTE);
  assert.deepEqual(result.record_ids, [2, 3, 4]);
});

test("councilQaTopicSentence keeps the full pool when the meeting type has no ranked records", () => {
  const expected = "依本頁質詢問答排序，議員較常問警察局的警政詞：酒駕 3 筆（最近 2026-09-29）、詐騙 2 筆（最近 2026-09-30）。最常見的「酒駕」最近一筆依據：2026-09-29「吳佩芸議員問警察局：酒駕累犯」。" + FORECAST_NOTE;
  for (const options of [{ meetingType: "工作報告" }, { meetingType: "審查議案" }]) {
    const result = councilQaTopicSentence(records, options);
    assert.equal(result.text, expected);
    assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5]);
  }
});

test("councilQaTopicSentence keeps the councilor pool when the meeting type has no typed record", () => {
  const result = councilQaTopicSentence(records, { councilor: "王大明", meetingType: "工作報告" });
  assert.equal(result.text, "依本頁質詢問答排序，議員較常問警察局的警政詞：（只計王大明議員的 3 筆）詐騙 2 筆（最近 2026-09-30）、酒駕 1 筆（最近 2026-08-06）。最常見的「詐騙」最近一筆依據：2026-09-30「王大明議員問警察局：詐騙集團猖獗」。" + FORECAST_NOTE);
  assert.deepEqual(result.record_ids, [1, 2, 3]);
});

test("national-ask passes the question's meeting type to the topic sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaTopicSentence(result.records, { councilor: councilorName, meetingType: meetingTypeFromQuestion(question) })"));
});
