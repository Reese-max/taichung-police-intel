import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crossCityLeadSentence, applyCrossCityLead } from "../../../workers/query-gateway/src/national-cross-city-lead.js";

const records = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "詐騙防制成效" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "詐騙車手查緝" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "酒駕取締" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "請加強詐騙宣導" },
  { id: 5, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "監視器故障" },
  { id: 6, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "監視器增設" },
  { id: 7, kind: "council_qa", jurisdiction: "高雄市", title: "酒駕累犯" },
  { id: 8, kind: "ly_bill", jurisdiction: "立法院", title: "詐騙條例" },
];
const question = "今年六都議會同時都有人問的警政議題有哪些？";
const expected = { text: "本頁六都紀錄中，最多城市都有人問的警政議題是「詐騙」（臺北市、臺中市，共 3 筆）、「酒駕」（臺中市、高雄市，共 2 筆）；各市最常被問的是臺北市「監視器」2 筆、臺中市「詐騙」2 筆、高雄市「酒駕」1 筆。", record_ids: [1, 2, 3, 4, 5, 6, 7] };

test("cross-city lead ranks shared and city topics", () => {
  assert.deepEqual(crossCityLeadSentence(records, question), expected);
  assert.deepEqual(crossCityLeadSentence([records[0], records[1], records[4], records[5]], question), {
    text: "本頁紀錄中沒有同一個警政議題出現在兩個以上城市；各市最常被問的是臺北市「監視器」2 筆、臺中市「詐騙」2 筆。", record_ids: [1, 2, 5, 6],
  });
  assert.equal(crossCityLeadSentence(records.slice(0, 3), question), null);
  assert.equal(crossCityLeadSentence(records, "臺中市議會最常問什麼警政議題？"), null);
  assert.equal(crossCityLeadSentence(records, null), null);
  assert.equal(crossCityLeadSentence(null, question), null);
  assert.equal(crossCityLeadSentence(records, "六都議會警察如何回答警政議題？"), null);
});

test("lead replaces generic text or prepends and preserves unmatched input", () => {
  const tail = { text: "其他內容" };
  const generic = [{ text: "本頁有 7 筆議會質詢問答。", record_ids: [1] }, tail];
  assert.deepEqual(applyCrossCityLead(generic, records, question), [expected, tail]);
  const other = [{ text: "共找到 7 筆" }, tail];
  assert.deepEqual(applyCrossCityLead(other, records, question), [expected, ...other]);
  assert.strictEqual(applyCrossCityLead(other, records, "臺中市議會最常問什麼警政議題？"), other);
  assert.equal(applyCrossCityLead(null, records, question), null);
});

test("integration and governed fixture include the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyCrossCityLead(answer.sentences, result.records, question)"));
  assert.ok(readFileSync(new URL("../../../tests/governed_policy_fixture.py", import.meta.url), "utf8").includes("workers/query-gateway/src/national-cross-city-lead.js"));
});
