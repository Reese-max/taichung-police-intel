import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { COUNCIL_QA_FIGURES_PREFIX, FIGURES_NOTE, councilQaAnswerFiguresSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", outcome: "已增設監視器120支", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "林小華", outcome: "預計2027年完工", event_date: "2026-09-29", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", outcome: "補充警力30名", event_date: "2026-08-30", case_number: "第4屆第8次定期會 業務質詢" },
];

test("councilQaAnswerFiguresSentence scopes to the asked meeting type", () => {
  const result = councilQaAnswerFiguresSentence(records, { meetingType: "業務質詢" });
  assert.deepEqual(result, {
    text: COUNCIL_QA_FIGURES_PREFIX + "（只計案號含「業務質詢」的紀錄，共 2 筆答復，依日期由新到舊列前 2 筆）：2026-08-30 警察局答復提到「30名」；2026-08-06 王大明議員問，警察局答復提到「120支」。" + FIGURES_NOTE,
    record_ids: [3, 1],
  });
});

test("councilQaAnswerFiguresSentence falls back to all records without a matching meeting type", () => {
  for (const options of [{ meetingType: "工作報告" }, undefined, null, { meetingType: null }]) {
    const result = councilQaAnswerFiguresSentence(records, options);
    assert.ok(result.text.startsWith(COUNCIL_QA_FIGURES_PREFIX + "（共 3 筆答復，"));
    assert.deepEqual(result.record_ids, [2, 3, 1]);
  }
});

test("national-ask passes the asked meeting type to the figures sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerFiguresSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
