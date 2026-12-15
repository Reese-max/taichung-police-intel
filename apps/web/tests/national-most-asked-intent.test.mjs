import assert from "node:assert/strict";
import test from "node:test";

import { councilQaIntentPrefix, CROSS_CITY_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";
import { forecastLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const FORECAST = "依本頁質詢問答排序，議員較常問警察局的警政詞：";

test("councilQaIntentPrefix maps most-asked phrasings to the forecast sentence", () => {
  assert.equal(councilQaIntentPrefix("新北市議會議員最常問警察局哪些主題？"), FORECAST);
  assert.equal(councilQaIntentPrefix("臺中市議會議員較常質詢警察局哪些議題？"), FORECAST);
  assert.equal(councilQaIntentPrefix("臺中市警察局最常被問什麼？"), FORECAST);
  assert.equal(councilQaIntentPrefix("桃園市議會問最多的警政議題是什麼？"), FORECAST);
});

test("councilQaIntentPrefix keeps earlier intents unchanged", () => {
  assert.equal(councilQaIntentPrefix("哪些議員最常問詐騙？"), "依本頁質詢問答，提問議員與質詢日期：");
  assert.equal(councilQaIntentPrefix("六都議會最常問哪些警政議題？"), CROSS_CITY_PREFIX);
  assert.equal(councilQaIntentPrefix("議員最常問的監視器，警察局怎麼答？"), "質詢問答（依日期由新到舊）：");
  assert.equal(councilQaIntentPrefix("臺中市議案統計"), null);
});

test("forecastLeadSentence ranks most-asked topics for most-asked phrasing", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王小明", title: "詐騙車手查緝" },
    { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙集團" },
    { id: 3, kind: "council_qa", proposer: "李大華", title: "酒駕取締" },
  ];
  assert.deepEqual(forecastLeadSentence(records, "臺中市議會議員最常問警察局哪些主題？"), {
    text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（1 筆）。",
    record_ids: [1, 2, 3],
  });
});
