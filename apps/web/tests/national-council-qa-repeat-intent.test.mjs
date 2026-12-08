import assert from "node:assert/strict";
import test from "node:test";

import {
  councilQaIntentPrefix,
  councilQaRepeatSentence,
  promoteCouncilQaIntentSentence,
  REASK_PREFIX,
  REPEAT_PREFIX,
} from "../../../workers/query-gateway/src/national-forecast.js";

test("REPEAT_PREFIX is the repeat-term sentence prefix", () => {
  assert.equal(REPEAT_PREFIX, "依本頁質詢問答，同一議員在不同日期重複問的警政詞：");
});

test("councilQaIntentPrefix maps repeated-questioning questions to the repeat sentence", () => {
  assert.equal(
    councilQaIntentPrefix("桃園市議會哪些議員連續幾次都問同一個警政議題？"),
    REPEAT_PREFIX);
  assert.equal(councilQaIntentPrefix("同一位議員多次問過詐騙嗎？"), REPEAT_PREFIX);
  assert.equal(councilQaIntentPrefix("哪些議員重複質詢酒駕？"), REPEAT_PREFIX);
  assert.equal(councilQaIntentPrefix("議員屢次問到監視器嗎？"), REPEAT_PREFIX);
});

test("councilQaIntentPrefix keeps the reask rule ahead of the repeat rule", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市警察局過去承諾過的事，議員後來有再追問嗎？"),
    REASK_PREFIX);
  assert.equal(councilQaIntentPrefix("議員連續再追問詐騙嗎？"), REASK_PREFIX);
});

test("councilQaIntentPrefix keeps the other rules unchanged", () => {
  assert.equal(
    councilQaIntentPrefix("哪些議員問過詐騙？"),
    "依本頁質詢問答，提問議員與質詢日期：");
  assert.equal(councilQaIntentPrefix("臺中市議案統計"), null);
});

test("councilQaRepeatSentence builds its text from REPEAT_PREFIX", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王小明", event_date: "2026-03-01", title: "王小明議員問警察局：詐騙案件增加", outcome: "持續宣導" },
    { id: 2, kind: "council_qa", proposer: "王小明", event_date: "2026-06-01", title: "王小明議員問警察局：詐騙車手查緝", outcome: "加強查緝" },
  ];
  const sentence = councilQaRepeatSentence(records);
  assert.ok(sentence.text.startsWith(REPEAT_PREFIX));
  assert.deepEqual(sentence.record_ids, [1, 2]);
});

test("promoteCouncilQaIntentSentence lifts the repeat sentence for repeated-questioning asks", () => {
  const sentences = [
    { text: "共找到 9 筆紀錄。", record_ids: [1] },
    { text: "質詢問答（依日期由新到舊）：…", record_ids: [2] },
    { text: "依本頁質詢問答，提問議員與質詢日期：…", record_ids: [3] },
    { text: REPEAT_PREFIX + "…", record_ids: [4] },
    { text: "這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", record_ids: [5] },
  ];
  const promoted = promoteCouncilQaIntentSentence(
    sentences,
    "桃園市議會哪些議員連續幾次都問同一個警政議題？");
  assert.deepEqual(promoted.map(sentence => sentence.record_ids[0]), [1, 4, 2, 3, 5]);
});
