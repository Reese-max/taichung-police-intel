import { test } from "node:test";
import assert from "node:assert/strict";
import { crossCityLeadSentence } from "../../../workers/query-gateway/src/national-cross-city-lead.js";

const records = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "詐騙防制成效" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "詐騙車手查緝" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "酒駕取締" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "請加強詐騙宣導" },
  { id: 5, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "監視器故障" },
  { id: 6, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "監視器增設" },
  { id: 7, kind: "council_qa", jurisdiction: "高雄市", title: "酒駕累犯" },
];
const subset = [records[0], records[1], records[2], records[4], records[5]];
const top3Question = "六都議會都在問哪些警政議題？各市前三名是什麼？";

test("cross-city lead lists each city's top N when the question asks 前三名", () => {
  assert.deepEqual(crossCityLeadSentence(records, top3Question), {
    text: "本頁六都紀錄中，最多城市都有人問的警政議題是「詐騙」（臺北市、臺中市，共 3 筆）、「酒駕」（臺中市、高雄市，共 2 筆）；各市最常被問的前 3 名：臺北市「監視器」2 筆、「詐騙」1 筆；臺中市「詐騙」2 筆、「酒駕」1 筆；高雄市「酒駕」1 筆。",
    record_ids: [1, 2, 3, 4, 5, 6, 7],
  });
});

test("top N lead works without a shared cross-city topic", () => {
  assert.deepEqual(crossCityLeadSentence(subset, top3Question), {
    text: "本頁紀錄中沒有同一個警政議題出現在兩個以上城市；各市最常被問的前 3 名：臺北市「監視器」2 筆；臺中市「詐騙」2 筆、「酒駕」1 筆。",
    record_ids: [1, 2, 3, 5, 6],
  });
});

test("questions without 前N keep the single-top-per-city lead", () => {
  assert.deepEqual(crossCityLeadSentence(subset, "六都議會都在問哪些警政議題？"), {
    text: "本頁紀錄中沒有同一個警政議題出現在兩個以上城市；各市最常被問的是臺北市「監視器」2 筆、臺中市「詐騙」2 筆。",
    record_ids: [1, 2, 5, 6],
  });
});

test("top N is capped at 5", () => {
  const lead = crossCityLeadSentence(subset, "六都議會前十名的警政議題是什麼？");
  assert.ok(lead.text.includes("各市最常被問的前 5 名："));
});

test("phrases like 前後 do not trigger the top-N lead", () => {
  const lead = crossCityLeadSentence(subset, "六都議會前後都在問哪些警政議題？");
  assert.ok(lead.text.includes("各市最常被問的是"));
  assert.ok(!lead.text.includes("前 "));
});
