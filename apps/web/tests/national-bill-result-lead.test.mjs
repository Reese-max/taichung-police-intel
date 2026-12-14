import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { billResultLeadSentence, applyBillResultLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const B1 = { id: 1, kind: "bill", title: "警察局預算案", outcome: "照案通過", event_date: "2026-05-01" };
const B2 = { id: 2, kind: "bill_gov", title: "增設監視器案", outcome: "送市府研究辦理", event_date: "2026-06-10" };
const B3 = { id: 3, kind: "bill_other", title: "交通安全案", outcome: "修正通過" };
const B4 = { id: 4, kind: "bill", title: "無結果案", outcome: "  ", event_date: "2026-07-01" };
const Q = { id: 5, kind: "council_qa", title: "詐騙", outcome: "加強查緝", event_date: "2026-07-02" };
const question = "委員會這個會期審查了哪些警察局議案？結果如何？";
const text = "依本頁 3 筆有審查結果的議案，最近的是：2026-06-10「增設監視器案」結果「送市府研究辦理」；2026-05-01「警察局預算案」結果「照案通過」；「交通安全案」結果「修正通過」。";

test("bill results are filtered and sorted by date", () => {
  assert.deepEqual(billResultLeadSentence([B1, B2, B3, B4, Q], question), { text, record_ids: [2, 1, 3] });
  assert.deepEqual(billResultLeadSentence([B1, B2, B3], "決議送市府研究辦理的警政議案有哪些？"), {
    text: "依本頁 1 筆決議送市府研究辦理的議案，最近的是：2026-06-10「增設監視器案」結果「送市府研究辦理」。",
    record_ids: [2],
  });
  const bills = [10, 11, 12, 13].map((id, index) => ({ ...B1, id, event_date: `2026-01-0${index + 1}` }));
  const lead = billResultLeadSentence(bills, question);
  assert.ok(lead.text.startsWith("依本頁 4 筆有審查結果的議案"));
  assert.deepEqual(lead.record_ids, [13, 12, 11]);
});

test("long fields retain a longer source while excluding subsequent lines", () => {
  const lead = billResultLeadSentence([{ id: 20, kind: "bill", title: "甲".repeat(50), outcome: "乙".repeat(80) + "\n附帶決議", event_date: "2026-02-01" }], question);
  assert.ok(lead.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(lead.text.includes(`「${"乙".repeat(29)}…」`));
  assert.ok(lead.source_text.includes(`「${"甲".repeat(50)}」`));
  assert.ok(lead.source_text.includes(`「${"乙".repeat(80)}」`));
  assert.ok(!lead.source_text.includes("附帶決議"));
});

test("unrelated questions and ineligible records have no lead", () => {
  assert.equal(billResultLeadSentence([B1], "哪些議員問過詐騙？"), null);
  assert.equal(billResultLeadSentence([B1], "議案審查時警察局怎麼答？"), null);
  assert.equal(billResultLeadSentence([Q, B4], question), null);
  assert.equal(billResultLeadSentence([B1], null), null);
});

test("apply replaces a generic lead or prepends and preserves nonmatches", () => {
  const sentences = [{ text: "本頁有 3 筆議案。", record_ids: [1, 2, 3] }, { text: "其他", record_ids: [1] }];
  const result = applyBillResultLead(sentences, [B1, B2, B3], question);
  assert.equal(result.length, 2);
  assert.equal(result[0].text, text);
  assert.deepEqual(result[1], { text: "其他", record_ids: [1] });
  assert.equal(applyBillResultLead([{ text: "其他內容。", record_ids: [1] }], [B1], question).length, 2);
  assert.strictEqual(applyBillResultLead(sentences, [B1], "哪些議員問過詐騙？"), sentences);
  assert.equal(applyBillResultLead(null, [B1], question), null);
  assert.equal(applyBillResultLead(undefined, [B1], question), undefined);
});

test("national ask applies the bill result lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyBillResultLead(answer.sentences, result.records, question)"));
});
