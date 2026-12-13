import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { COUNCIL_QA_FIGURES_PREFIX, FIGURES_NOTE, councilQaAnswerFiguresSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", outcome: "已增設監視器120支", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "林小華", outcome: "預計2027年完工", event_date: "2026-09-29", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", proposer: "王大明", outcome: "補充警力30名", event_date: "2026-08-30", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 4, kind: "council_qa", proposer: "林小華", outcome: "增設路口號誌5處", event_date: "2026-10-01", case_number: "第4屆第8次定期會 業務質詢" },
];

test("councilQaAnswerFiguresSentence scopes figures to the named councilor", () => {
  const result = councilQaAnswerFiguresSentence(records, { councilor: "王大明" });
  assert.deepEqual(result, {
    text: COUNCIL_QA_FIGURES_PREFIX + "（只計王大明議員的紀錄，共 2 筆答復，依日期由新到舊列前 2 筆）：2026-08-30 王大明議員問，警察局答復提到「30名」；2026-08-06 王大明議員問，警察局答復提到「120支」。" + FIGURES_NOTE,
    record_ids: [3, 1],
  });
});

test("councilQaAnswerFiguresSentence combines councilor and meeting type scopes", () => {
  const result = councilQaAnswerFiguresSentence(records, { councilor: "王大明", meetingType: "業務質詢" });
  assert.deepEqual(result, {
    text: COUNCIL_QA_FIGURES_PREFIX + "（只計王大明議員、案號含「業務質詢」的紀錄，共 1 筆答復，依日期由新到舊列前 1 筆）：2026-08-06 王大明議員問，警察局答復提到「120支」。" + FIGURES_NOTE,
    record_ids: [1],
  });
});

test("councilQaAnswerFiguresSentence keeps the councilor scope when the meeting type has no match", () => {
  const result = councilQaAnswerFiguresSentence(records, { councilor: "王大明", meetingType: "工作報告" });
  assert.deepEqual(result, {
    text: COUNCIL_QA_FIGURES_PREFIX + "（只計王大明議員的紀錄，共 2 筆答復，依日期由新到舊列前 2 筆）：2026-08-30 王大明議員問，警察局答復提到「30名」；2026-08-06 王大明議員問，警察局答復提到「120支」。" + FIGURES_NOTE,
    record_ids: [3, 1],
  });
});

test("councilQaAnswerFiguresSentence falls back to all records without a matching councilor", () => {
  for (const options of [undefined, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }]) {
    const result = councilQaAnswerFiguresSentence(records, options);
    assert.ok(result.text.startsWith(COUNCIL_QA_FIGURES_PREFIX + "（共 4 筆答復，"));
    assert.deepEqual(result.record_ids, [4, 2, 3]);
  }
});

test("national-ask passes the named councilor to the figures sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerFiguresSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
