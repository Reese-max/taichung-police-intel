import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaTopicSentence, FORECAST_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙集團猖獗", event_date: "2026-09-30" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙車手", event_date: "2026-08-31" },
  { id: 3, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：酒駕取締", event_date: "2026-08-06" },
  { id: 4, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕累犯", event_date: "2026-09-29" },
  { id: 5, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕臨檢", event_date: "2026-09-28" },
  { id: 6, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕宣導", event_date: "2026-09-27" },
];

test("councilQaTopicSentence ranks only the named councilor's questions", () => {
  const result = councilQaTopicSentence(records, { councilor: "王大明" });
  assert.equal(result.text, "依本頁質詢問答排序，議員較常問警察局的警政詞：（只計王大明議員的 3 筆）詐騙 2 筆（最近 2026-09-30）、酒駕 1 筆（最近 2026-08-06）。最常見的「詐騙」最近一筆依據：2026-09-30「王大明議員問警察局：詐騙集團猖獗」。" + FORECAST_NOTE);
  assert.deepEqual(result.record_ids, [1, 2, 3]);
});

test("councilQaTopicSentence without a matching councilor ranks all records", () => {
  const expected = "依本頁質詢問答排序，議員較常問警察局的警政詞：酒駕 4 筆（最近 2026-09-29）、詐騙 2 筆（最近 2026-09-30）。最常見的「酒駕」最近一筆依據：2026-09-29「吳佩芸議員問警察局：酒駕累犯」。" + FORECAST_NOTE;
  for (const options of [undefined, null, { councilor: null }, { councilor: "" }, { councilor: "林小華" }]) {
    const result = councilQaTopicSentence(records, options);
    assert.equal(result.text, expected);
    assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5, 6]);
  }
});

test("councilQaTopicSentence returns null when nothing is eligible", () => {
  assert.equal(councilQaTopicSentence([], { councilor: "王大明" }), null);
});

test("national-ask passes the question's councilor name to the topic sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaTopicSentence(result.records, { councilor: councilorName, meetingType: meetingTypeFromQuestion(question) })"));
});
