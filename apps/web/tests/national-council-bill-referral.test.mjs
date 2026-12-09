import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { BILL_REFERRAL_NOTE, BILL_REFERRAL_PREFIX, councilBillReferralSentence, councilQaIntentPrefix } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "bill", jurisdiction: "臺中市", title: "建請增設路口監視器", case_number: "第4屆 第8次 定期會 第99號", proposer: "吳瓊華, 張瀞分", outcome: "照案通過；送市府研究辦理。" },
  { id: 2, kind: "bill", jurisdiction: "臺中市", title: "改善派出所廳舍", case_number: "第4屆 第7次 定期會 第12號", proposer: "王小明", outcome: "照案通過" },
  { id: 3, kind: "bill_gov", jurisdiction: "新竹市", title: "警察局預算案", event_date: "2026-05-01", case_number: "第11屆第5次定期會 府提案", proposer: "", outcome: "送市府研究辦理" },
  { id: 4, kind: "council_qa", jurisdiction: "臺中市", title: "王議員問警察局：路燈", event_date: "2026-09-01", outcome: "將送市府研究辦理" },
];

test("councilBillReferralSentence lists bills resolved to be sent to the city government for study", () => {
  assert.deepEqual(councilBillReferralSentence(records), {
    text: "決議送市府研究辦理的議案 2 筆（依日期由新到舊列前 2 筆，未標示日期者排在後面）：新竹市「警察局預算案」（2026-05-01，案號 第11屆第5次定期會 府提案，結果 送市府研究辦理）；臺中市「建請增設路口監視器」（案號 第4屆 第8次 定期會 第99號，提案人 吳瓊華, 張瀞分，結果 照案通過；送市府研究辦理。）。" + BILL_REFERRAL_NOTE,
    record_ids: [3, 1],
  });
});

test("councilBillReferralSentence matches outcome phrases across whitespace", () => {
  const result = councilBillReferralSentence([
    { id: 1, kind: "bill", outcome: "研究\n辦理" },
  ]);
  assert.notEqual(result, null);
});

test("councilBillReferralSentence shows only the first 3 of 5 eligible records", () => {
  const result = councilBillReferralSentence([
    { id: 1, kind: "bill", outcome: "送市府研究辦理" },
    { id: 2, kind: "bill", outcome: "送市府研究辦理" },
    { id: 3, kind: "bill", outcome: "送市府研究辦理" },
    { id: 4, kind: "bill", outcome: "送市府研究辦理" },
    { id: 5, kind: "bill", outcome: "送市府研究辦理" },
  ]);
  assert.ok(result.text.includes("議案 5 筆"));
  assert.ok(result.text.includes("列前 3 筆"));
  assert.equal(result.record_ids.length, 3);
});

test("councilBillReferralSentence returns null when there is nothing to show", () => {
  assert.equal(councilBillReferralSentence(null), null);
  assert.equal(councilBillReferralSentence([]), null);
  assert.equal(councilBillReferralSentence([records[1], records[3]]), null);
});

test("councilQaIntentPrefix maps bill referral questions to the referral sentence", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會決議「送市府研究辦理」的警政議案，最近一個會期有哪些？"),
    BILL_REFERRAL_PREFIX);
  assert.equal(
    councilQaIntentPrefix("桃園市警察局長在工作報告中承諾會後提供資料的事項有哪些？"),
    "答復中含會後追蹤承諾");
  assert.equal(councilQaIntentPrefix("臺中市議案統計"), null);
});

test("national-ask appends the bill referral sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilBillReferralSentence(result.records, { latestSession: asksLatestSession(question) })"));
});
