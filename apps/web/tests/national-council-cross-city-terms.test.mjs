import assert from "node:assert/strict";
import test from "node:test";

import {
  CROSS_CITY_JURISDICTIONS,
  CROSS_CITY_NOTE,
  CROSS_CITY_PREFIX,
  councilCrossCityTermSentence,
  councilQaIntentPrefix,
} from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：詐騙案件增加" },
  { id: 2, kind: "bill", jurisdiction: "臺中市", title: "加強詐騙防制宣導案" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "李大華議員問警察局：監視器故障" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "桃園市", title: "詐騙車手查緝" },
  { id: 5, kind: "council_qa", jurisdiction: "桃園市", title: "陳小美議員問警察局：酒駕取締" },
  { id: 6, kind: "bill", jurisdiction: "宜蘭縣", title: "詐騙防制" },
  { id: 7, kind: "council_transcript", jurisdiction: "高雄市", title: "警消衛環部門業務質詢" },
];

test("councilCrossCityTermSentence lists per-city terms and shared terms", () => {
  assert.deepEqual(councilCrossCityTermSentence(records), {
    text: CROSS_CITY_PREFIX
      + "桃園市 詐騙 1 筆、酒駕 1 筆；臺中市 詐騙 2 筆、監視器 1 筆。"
      + "多市都出現的警政詞：詐騙（桃園市、臺中市）。"
      + CROSS_CITY_NOTE,
    record_ids: [1, 2, 3, 4, 5],
  });
});

test("councilCrossCityTermSentence returns null when fewer than two cities have terms", () => {
  assert.equal(councilCrossCityTermSentence([records[0], records[1], records[5]]), null);
  assert.equal(councilCrossCityTermSentence("not an array"), null);
});

test("councilCrossCityTermSentence trims jurisdiction and notes no shared terms", () => {
  const result = councilCrossCityTermSentence([
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "監視器增設" },
    { id: 2, kind: "bill", jurisdiction: " 高雄市 ", title: "毒品防制" },
  ]);
  assert.deepEqual(result, {
    text: CROSS_CITY_PREFIX
      + "臺中市 監視器 1 筆；高雄市 毒品 1 筆。"
      + "本頁沒有同一個警政詞出現在兩個以上城市。"
      + CROSS_CITY_NOTE,
    record_ids: [1, 2],
  });
});

test("councilCrossCityTermSentence caps each city at three terms with 等 n 個詞", () => {
  const result = councilCrossCityTermSentence([
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "詐騙毒品酒駕竊盜" },
    { id: 2, kind: "bill", jurisdiction: "桃園市", title: "詐騙" },
  ]);
  assert.ok(result.text.startsWith(
    CROSS_CITY_PREFIX
    + "桃園市 詐騙 1 筆；臺中市 詐騙 1 筆、毒品 1 筆、酒駕 1 筆等 4 個詞。"
    + "多市都出現的警政詞：詐騙（桃園市、臺中市）。"));
});

test("councilCrossCityTermSentence ignores records with bad id or jurisdiction", () => {
  assert.equal(councilCrossCityTermSentence([
    { id: "x", kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：詐騙案件增加" },
    { id: "x", kind: "council_qa", jurisdiction: "桃園市", title: "陳小美議員問警察局：酒駕取締" },
    { id: 9, kind: "bill", jurisdiction: 42, title: "詐騙防制" },
    { id: 10, kind: "bill", title: "詐騙防制" },
  ]), null);
});

test("councilQaIntentPrefix maps cross-city questions to the cross-city sentence", () => {
  assert.equal(
    councilQaIntentPrefix("今年六都議會同時都有人問的警政議題有哪些？"),
    CROSS_CITY_PREFIX);
  assert.equal(
    councilQaIntentPrefix("六都議會最近半年都在問哪些警政議題？各市前三名是什麼？"),
    CROSS_CITY_PREFIX);
});

test("councilQaIntentPrefix keeps follow-up intent ahead of cross-city", () => {
  assert.equal(
    councilQaIntentPrefix("六都議會答應會後提供的追蹤事項有哪些？"),
    "答復中含會後追蹤承諾");
});

test("CROSS_CITY_JURISDICTIONS lists the six municipalities", () => {
  assert.deepEqual([...CROSS_CITY_JURISDICTIONS],
    ["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"]);
});
