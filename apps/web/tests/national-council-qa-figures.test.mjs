import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { COUNCIL_QA_FIGURES_PREFIX, FIGURES_NOTE, councilQaAnswerFiguresSentence, councilQaIntentPrefix } from "../../../workers/query-gateway/src/national-forecast.js";

test("councilQaAnswerFiguresSentence lists figures and dates from council_qa outcomes", () => {
  const records = [
    { id: 1, kind: "council_qa", event_date: "2026-09-03", proposer: "王小明", authority: "警察局長", outcome: "目前警力缺額 120 名，預計 115年底 前補足，會後提供書面資料" },
    { id: 2, kind: "council_qa", event_date: "2026-05-01", outcome: "已增設監視器30支，完成率85%，另增設30支" },
    { id: 3, kind: "council_qa", event_date: "2026-10-01", outcome: "會持續加強巡邏" },
    { id: 4, kind: "bill", event_date: "2026-11-01", outcome: "1件" },
    { id: 5, kind: "council_qa", outcome: "共5件" },
  ];
  const result = councilQaAnswerFiguresSentence(records);
  assert.ok(result.text.startsWith("答復摘錄中提到的數字與時程（共 3 筆答復，依日期由新到舊列前 3 筆）："));
  assert.ok(result.text.includes("2026-09-03 王小明議員問，警察局長答復提到「120名」「115年底」"));
  assert.ok(result.text.includes("2026-05-01 警察局答復提到「30支」「85%」"));
  assert.ok(result.text.includes("日期未標示 警察局答復提到「5件」"));
  assert.ok(result.text.endsWith(FIGURES_NOTE));
  assert.deepEqual(result.record_ids, [1, 2, 5]);
});

test("councilQaAnswerFiguresSentence caps figures at 4 per record", () => {
  const result = councilQaAnswerFiguresSentence([
    { id: 1, kind: "council_qa", outcome: "1名2名3名4名5名" },
  ]);
  assert.ok(result.text.includes("「1名」「2名」「3名」「4名」"));
  assert.ok(!result.text.includes("5名"));
});

test("councilQaAnswerFiguresSentence shows only the first 3 of 4 eligible records", () => {
  const result = councilQaAnswerFiguresSentence([
    { id: 1, kind: "council_qa", event_date: "2026-01-01", outcome: "1件" },
    { id: 2, kind: "council_qa", event_date: "2026-02-01", outcome: "2件" },
    { id: 3, kind: "council_qa", event_date: "2026-03-01", outcome: "3件" },
    { id: 4, kind: "council_qa", event_date: "2026-04-01", outcome: "4件" },
  ]);
  assert.ok(result.text.includes("共 4 筆答復，依日期由新到舊列前 3 筆"));
  assert.equal(result.record_ids.length, 3);
});

test("councilQaAnswerFiguresSentence returns null when there is nothing to show", () => {
  assert.equal(councilQaAnswerFiguresSentence(null), null);
  assert.equal(councilQaAnswerFiguresSentence([]), null);
  assert.equal(councilQaAnswerFiguresSentence([
    { id: 3, kind: "council_qa", event_date: "2026-10-01", outcome: "會持續加強巡邏" },
  ]), null);
});

test("councilQaIntentPrefix maps figures and timeline questions to the figures sentence", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市警察局過去被問到警力不足時，答復提過哪些數字？"),
    COUNCIL_QA_FIGURES_PREFIX);
  assert.equal(
    councilQaIntentPrefix("警察宿舍相關質詢的答復，提過哪些時程？"),
    COUNCIL_QA_FIGURES_PREFIX);
});

test("national-ask appends the figures sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerFiguresSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
