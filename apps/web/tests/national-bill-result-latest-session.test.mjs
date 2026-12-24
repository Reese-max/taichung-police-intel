import { test } from "node:test";
import assert from "node:assert/strict";
import { billResultLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "bill", jurisdiction: "臺中市", title: "甲案", outcome: "照案通過", case_number: "第4屆 第8次 定期會 第99號", event_date: "2026-05-01" };
const B = { id: 2, kind: "bill", jurisdiction: "臺中市", title: "乙案", outcome: "修正通過", case_number: "第4屆 第7次 定期會 第12號", event_date: "2026-06-01" };
const C = { id: 3, kind: "bill_gov", jurisdiction: "臺中市", title: "丙案", outcome: "送市府研究辦理", case_number: "第4屆 第8次 定期會 第100號" };
const D = { id: 4, kind: "bill", jurisdiction: "臺中市", title: "丁案", outcome: "照案通過", case_number: "第4屆 第2次 臨時會 第3號", event_date: "2026-07-01" };
const latestQ = "委員會這個會期審查了哪些警察局議案？結果如何？";
const plainQ = "委員會審查了哪些警察局議案？結果如何？";

test("this-session question keeps only bills in the newest session", () => {
  assert.deepEqual(billResultLeadSentence([A, B, C, D], latestQ), {
    text: "依本頁 2 筆有審查結果的議案（依議案案號判斷最近一個會期：第4屆第8次定期會），最近的是：2026-05-01「甲案」結果「照案通過」；「丙案」結果「送市府研究辦理」。",
    record_ids: [1, 3],
  });
});

test("question without a latest-session phrase lists every session", () => {
  const lead = billResultLeadSentence([A, B, C, D], plainQ);
  assert.ok(lead.text.startsWith("依本頁 4 筆有審查結果的議案，最近的是："));
  assert.deepEqual(lead.record_ids, [4, 2, 1]);
});

test("referral question scoped to this session keeps only matching bills", () => {
  assert.deepEqual(billResultLeadSentence([A, B, C, D], "這個會期決議送市府研究辦理的議案有哪些？"), {
    text: "依本頁 1 筆決議送市府研究辦理的議案（依議案案號判斷最近一個會期：第4屆第8次定期會），最近的是：「丙案」結果「送市府研究辦理」。",
    record_ids: [3],
  });
});

test("higher term beats a higher session number", () => {
  const A2 = { ...A, case_number: "第3屆 第9次 定期會 第1號" };
  const lead = billResultLeadSentence([A2, B], latestQ);
  assert.deepEqual(lead.record_ids, [2]);
  assert.ok(lead.text.includes("第4屆第7次定期會"));
});

test("multiple jurisdictions skip the session filter", () => {
  const E = { id: 5, kind: "bill", jurisdiction: "新竹市", title: "戊案", outcome: "照案通過", case_number: "第11屆 第5次 定期會 第7號", event_date: "2026-03-01" };
  assert.deepEqual(billResultLeadSentence([A, E], latestQ), billResultLeadSentence([A, E], plainQ));
});

test("no parsable session case number skips the filter", () => {
  const F = { id: 6, kind: "bill", jurisdiction: "臺中市", title: "己案", outcome: "照案通過", event_date: "2026-02-01" };
  assert.deepEqual(billResultLeadSentence([D, F], latestQ), billResultLeadSentence([D, F], plainQ));
});
