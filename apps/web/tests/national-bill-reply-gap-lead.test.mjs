import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer, billReplyGapLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "x", record_ids: [1] }];
const Q = "臺中市警察局長被問到霧峰分局整建時，在審查會上怎麼說明？";
const B1 = { id: 1, kind: "bill", event_date: "2025-10-01", title: "霧峰分局整建案", outcome: "照案通過" };
const B2 = { id: 2, kind: "bill_gov", event_date: "2026-03-15", title: "霧峰分局廳舍整建經費案", outcome: "修正通過" };
const lead = (records, q = Q) => leadTemplateAnswer(sentences, records, [], {}, q)[0];

test("bill-only page answers how-police-answered with the newest review result", () => {
  assert.deepEqual(lead([B1, B2]), {
    text: "本頁 2 筆議會議案紀錄只收審查結果，未收錄警察局對這些議案的說明或答復內容；最近一筆是 2026-03-15「霧峰分局廳舍整建經費案」，結果「修正通過」。",
    record_ids: [2],
  });
});

test("title and outcome are shortened by code point with full text in source_text", () => {
  const long = lead([B1, { ...B2, title: "題".repeat(40), outcome: "果".repeat(50) }]);
  assert.ok(long.text.includes(`「${"題".repeat(29)}…」`));
  assert.ok(long.text.includes(`「${"果".repeat(29)}…」`));
  assert.ok(long.source_text.includes("題".repeat(40)));
  assert.ok(long.source_text.includes("果".repeat(50)));
});

test("a council_qa reply still leads and suppresses the bill gap lead", () => {
  const qa = { id: 3, kind: "council_qa", event_date: "2024-01-01", title: "霧峰分局", outcome: "將爭取經費" };
  assert.ok(lead([B1, B2, qa]).text.startsWith("警察局最近一次答復在 2024-01-01"));
  assert.equal(billReplyGapLeadSentence([B1, B2, qa], Q), null);
});

test("non-reply questions keep the generic bill summary", () => {
  const other = "霧峰分局整建議案有哪些？";
  assert.equal(billReplyGapLeadSentence([B1, B2], other), null);
  assert.ok(lead([B1, B2], other).text.startsWith("本頁有 2 筆議案"));
});

test("ly_bill, blank outcomes and non-array records yield no gap lead", () => {
  assert.equal(billReplyGapLeadSentence([{ id: 5, kind: "ly_bill", title: "t", outcome: "交付審查" }], Q), null);
  assert.equal(billReplyGapLeadSentence([{ ...B1, outcome: "  " }], Q), null);
  assert.equal(billReplyGapLeadSentence("x", Q), null);
});

test("undated newest shows a placeholder and dated bills outrank undated ones", () => {
  assert.equal(billReplyGapLeadSentence([{ id: 6, kind: "bill", title: "案", outcome: "通過" }], Q).text,
    "本頁 1 筆議會議案紀錄只收審查結果，未收錄警察局對這些議案的說明或答復內容；最近一筆是 日期未標示「案」，結果「通過」。");
  const mixed = billReplyGapLeadSentence([
    { id: 7, kind: "bill", title: "無日期案", outcome: "通過" },
    { id: 8, kind: "bill", event_date: "2025-01-02", title: "有日期案", outcome: "否決" },
  ], Q);
  assert.deepEqual(mixed.record_ids, [8]);
  assert.ok(mixed.text.includes("最近一筆是 2025-01-02「有日期案」"));
});
