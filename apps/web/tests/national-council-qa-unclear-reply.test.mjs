import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { UNCLEAR_REPLY_PREFIX, UNCLEAR_REPLY_NOTE, councilQaUnclearReplySentence, councilQaIntentPrefix } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王小明議員問警察局：增設監視器", proposer: "王小明", event_date: "2026-03-01", authority: "警察局局長", outcome: "本局將審慎評估後研議辦理。" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "李大華議員問警察局：警力不足", proposer: "李大華", event_date: "2026-05-01", outcome: "預計明年補足120名警力，並研議調整勤務。" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "陳小美議員問警察局：酒駕取締", proposer: "陳小美", outcome: "將檢討現行作法。" },
  { id: 4, kind: "council_qa", jurisdiction: "臺中市", title: "張三議員問警察局：詐騙", event_date: "2026-06-01", outcome: "將研議後會後提供書面資料。" },
  { id: 5, kind: "bill", outcome: "送市府研究辦理" },
  { id: 6, kind: "council_qa", event_date: "2026-07-01", outcome: "已完成改善。" },
];

test("councilQaUnclearReplySentence lists council_qa answers that only say study or evaluate", () => {
  assert.deepEqual(councilQaUnclearReplySentence(records), {
    text: UNCLEAR_REPLY_PREFIX + "的質詢問答 2 筆（依日期由新到舊列前 2 筆，未標示日期者排在後面）：2026-03-01 王小明議員問「增設監視器」，警察局局長答「本局將審慎評估後研議辦理。」（用語：研議、評估、審慎）；日期未標示 陳小美議員問「酒駕取締」，警察局答「將檢討現行作法。」（用語：檢討）。" + UNCLEAR_REPLY_NOTE,
    record_ids: [1, 3],
  });
});

test("councilQaUnclearReplySentence shows only the first 3 of 5 eligible records", () => {
  const result = councilQaUnclearReplySentence([
    { id: 1, kind: "council_qa", outcome: "將研議。" },
    { id: 2, kind: "council_qa", outcome: "將研議。" },
    { id: 3, kind: "council_qa", outcome: "將研議。" },
    { id: 4, kind: "council_qa", outcome: "將研議。" },
    { id: 5, kind: "council_qa", outcome: "將研議。" },
  ]);
  assert.ok(result.text.includes("問答 5 筆"));
  assert.ok(result.text.includes("列前 3 筆"));
  assert.equal(result.record_ids.length, 3);
});

test("councilQaUnclearReplySentence returns null when there is nothing to show", () => {
  assert.equal(councilQaUnclearReplySentence(null), null);
  assert.equal(councilQaUnclearReplySentence([]), null);
  assert.equal(councilQaUnclearReplySentence([records[1], records[3], records[4], records[5]]), null);
});

test("councilQaIntentPrefix maps unclear-reply questions to the unclear reply sentence", () => {
  assert.equal(
    councilQaIntentPrefix("警察局對哪些質詢答得很籠統？"),
    UNCLEAR_REPLY_PREFIX);
  assert.equal(
    councilQaIntentPrefix("哪些議員的質詢，警察局沒有具體回應？"),
    UNCLEAR_REPLY_PREFIX);
  assert.equal(
    councilQaIntentPrefix("哪些議員問過詐騙？"),
    "依本頁質詢問答，提問議員與質詢日期：");
  assert.equal(
    councilQaIntentPrefix("監視器的質詢過去怎麼答？前後說法一致嗎？"),
    "警察局答復時間軸");
});

test("national-ask appends the unclear reply sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaUnclearReplySentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
