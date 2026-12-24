import test from "node:test";
import assert from "node:assert/strict";
import { pendingQaReplyLeadSentence, pendingReplyLeadSentence, applyPendingReplyLead } from "../../../workers/query-gateway/src/national-reply-gap.js";

const qa = fields => ({ kind: "council_qa", jurisdiction: "臺中市", ...fields });
const Q1 = qa({ id: 21, title: "路口監視器增設", proposer: "王小明", event_date: "2026-05-02", outcome: "" });
const Q2 = qa({ id: 22, title: "警力不足", proposer: "李大華議員", event_date: "2026-06-10", outcome: null });
const Q3 = qa({ id: 23, title: "酒駕取締", proposer: "王小明", event_date: "2026-04-01", outcome: "持續加強取締。" });
const Q4 = qa({ id: 24, title: "派出所整建", proposer: "", outcome: "  " });
const Q = "臺中市議會哪些質詢還查不到警察局答復？";

test("pendingQaReplyLeadSentence lists the newest council Q&A rows without a police reply excerpt", () => {
  assert.deepEqual(pendingQaReplyLeadSentence([Q1, Q2, Q3, Q4, Q1], Q), {
    text: "本頁 4 筆議會質詢問答中，有 3 筆本站查不到警察局答復摘錄（不代表警察局未答復），最新的是：2026-06-10 李大華議員「警力不足」；2026-05-02 王小明議員「路口監視器增設」；日期未標示「派出所整建」。",
    record_ids: [22, 21, 24],
  });
});

test("pendingQaReplyLeadSentence scopes to the councilor named in the question", () => {
  assert.deepEqual(pendingQaReplyLeadSentence([Q1, Q2, Q3, Q4], "王小明議員問的質詢哪些還沒有警察局答復？"), {
    text: "王小明議員在本頁的 2 筆議會質詢問答中，有 1 筆本站查不到警察局答復摘錄（不代表警察局未答復），最新的是：2026-05-02 王小明議員「路口監視器增設」。",
    record_ids: [21],
  });
});

test("pendingQaReplyLeadSentence reports all replied when nothing is pending", () => {
  assert.deepEqual(pendingQaReplyLeadSentence([Q3], Q), {
    text: "本頁 1 筆議會質詢問答都已收錄警察局答復摘錄。",
    record_ids: [23],
  });
});

test("pendingQaReplyLeadSentence truncates the title in text but keeps source_text", () => {
  const record = qa({ id: 25, title: "甲".repeat(50) + "\n附件", proposer: "王小明", event_date: "2026-01-01", outcome: "" });
  const lead = pendingQaReplyLeadSentence([record], Q);
  assert.ok(lead.text.includes("「" + "甲".repeat(29) + "…」"));
  assert.ok(lead.source_text.includes("「" + "甲".repeat(50) + "」"));
  assert.ok(!lead.source_text.includes("附件"));
});

test("pendingQaReplyLeadSentence returns null when the question or records do not qualify", () => {
  assert.equal(pendingQaReplyLeadSentence([Q1], "臺中市警察局怎麼答？"), null);
  assert.equal(pendingQaReplyLeadSentence([Q1], "哪些議員問過詐騙？"), null);
  assert.equal(pendingQaReplyLeadSentence([{ id: 9, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/doc/9", title: "x" }], Q), null);
  assert.equal(pendingQaReplyLeadSentence(null, Q), null);
  assert.equal(pendingQaReplyLeadSentence([Q1], null), null);
});

test("applyPendingReplyLead replaces the generic first sentence with the council Q&A lead", () => {
  const sentences = [{ text: "本頁有 4 筆議會質詢問答。", record_ids: [21] }, { text: "其他", record_ids: [21] }];
  const applied = applyPendingReplyLead(sentences, [Q1, Q2, Q3, Q4], Q);
  assert.equal(applied.length, 2);
  assert.deepEqual(applied[0], pendingQaReplyLeadSentence([Q1, Q2, Q3, Q4], Q));
  assert.deepEqual(applied[1], { text: "其他", record_ids: [21] });
});

test("applyPendingReplyLead keeps the Taipei lead when Taipei written interpellations are present", () => {
  const T = { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/doc/2", title: "路口監視器增設", proposer: "王小明", event_date: "2026-05-02" };
  const applied = applyPendingReplyLead([{ text: "相關紀錄包括「x」。", record_ids: [2] }], [T, Q1], Q);
  assert.deepEqual(applied[0], pendingReplyLeadSentence([T, Q1], Q));
});
