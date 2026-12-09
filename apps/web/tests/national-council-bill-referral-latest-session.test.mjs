import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { asksLatestSession, councilBillReferralSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲", case_number: "第4屆 第8次 定期會 第99號", outcome: "送市府研究辦理" },
  { id: 2, kind: "bill", jurisdiction: "臺中市", title: "乙", case_number: "第4屆 第7次 定期會 第12號", outcome: "送市府研究辦理" },
  { id: 3, kind: "bill", jurisdiction: "臺中市", title: "丙", case_number: "第4屆 第8次 定期會 第100號", outcome: "照案通過；送市府研究辦理" },
  { id: 4, kind: "bill", jurisdiction: "臺中市", title: "丁", case_number: "第4屆 第2次 臨時會 第3號", outcome: "送市府研究辦理" },
];

test("councilBillReferralSentence keeps only the newest session when latestSession is set", () => {
  const result = councilBillReferralSentence(records, { latestSession: true });
  assert.deepEqual(result.record_ids, [1, 3]);
  assert.ok(result.text.startsWith("決議送市府研究辦理的議案（依本頁議案案號判斷最近一個會期：第4屆第8次定期會） 2 筆"));
});

test("councilBillReferralSentence without options lists all sessions", () => {
  const result = councilBillReferralSentence(records);
  assert.ok(result.text.includes("議案 4 筆"));
  assert.deepEqual(result.record_ids, [1, 2, 3]);
});

test("councilBillReferralSentence latestSession: term beats session number", () => {
  const result = councilBillReferralSentence([
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲", case_number: "第3屆 第9次 定期會 第1號", outcome: "送市府研究辦理" },
    { id: 2, kind: "bill", jurisdiction: "臺中市", title: "乙", case_number: "第4屆 第1次 定期會 第1號", outcome: "送市府研究辦理" },
  ], { latestSession: true });
  assert.deepEqual(result.record_ids, [2]);
  assert.ok(result.text.includes("第4屆第1次定期會"));
});

test("councilBillReferralSentence latestSession is ignored when no case number parses to 定期會", () => {
  const unparsable = [
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲", case_number: "第4屆 第2次 臨時會 第3號", outcome: "送市府研究辦理" },
    { id: 2, kind: "bill", jurisdiction: "臺中市", title: "乙", outcome: "送市府研究辦理" },
  ];
  assert.deepEqual(
    councilBillReferralSentence(unparsable, { latestSession: true }),
    councilBillReferralSentence(unparsable));
});

test("councilBillReferralSentence latestSession is ignored across multiple jurisdictions", () => {
  const mixed = [
    { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲", case_number: "第4屆 第8次 定期會 第99號", outcome: "送市府研究辦理" },
    { id: 2, kind: "bill", jurisdiction: "新竹市", title: "乙", case_number: "第11屆 第5次 定期會 第7號", outcome: "送市府研究辦理" },
  ];
  assert.deepEqual(
    councilBillReferralSentence(mixed, { latestSession: true }),
    councilBillReferralSentence(mixed));
});

test("asksLatestSession detects latest-session questions", () => {
  assert.equal(asksLatestSession("臺中市議會決議「送市府研究辦理」的警政議案，最近一個會期有哪些？"), true);
  assert.equal(asksLatestSession("這個會期審查了哪些議案"), true);
  assert.equal(asksLatestSession("本會期"), true);
  assert.equal(asksLatestSession("臺中市議會下個會期最可能被追問的三個警政議題是什麼？"), false);
  assert.equal(asksLatestSession("上個會期"), false);
  assert.equal(asksLatestSession(null), false);
});

test("national-ask passes asksLatestSession(question) into the referral sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilBillReferralSentence(result.records, { latestSession: asksLatestSession(question) })"));
});
