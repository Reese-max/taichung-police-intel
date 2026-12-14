import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pendingReplyLeadSentence, applyPendingReplyLead } from "../../../workers/query-gateway/src/national-reply-gap.js";

const t = fields => ({ kind: "council_written_interpellation", jurisdiction: "臺北市", ...fields });
const T1 = t({ id: 1, official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=1", title: "監視器維護", proposer: "甲乙", event_date: "2026-03-01" });
const T2 = t({ id: 2, official_url: "https://gaz.tcc.gov.tw/doc/2", title: "路口監視器增設", proposer: "王小明", event_date: "2026-05-02" });
const T3 = t({ id: 3, official_url: "https://gaz.tcc.gov.tw/doc/3", title: "警察執法爭議", proposer: "李大華議員", event_date: "2026-06-10" });
const T4 = t({ id: 4, official_url: "https://gaz.tcc.gov.tw/doc/4", title: "派出所整建", proposer: "" });
const K = { id: 5, kind: "council_transcript", jurisdiction: "高雄市", official_url: "https://cissearch.kcc.gov.tw/x", title: "x" };
const Q = "臺北市議會今年哪些警政書面質詢還查不到答復？";

test("pendingReplyLeadSentence lists the newest pending Taipei written interpellations", () => {
  assert.deepEqual(pendingReplyLeadSentence([T1, T2, T3, T4, K, T2], Q), {
    text: "本頁 4 筆臺北市書面質詢中，有 3 筆同步時官方頁面未見答復連結，最新的是：2026-06-10 李大華議員「警察執法爭議」；2026-05-02 王小明議員「路口監視器增設」；日期未標示「派出所整建」。",
    record_ids: [3, 2, 4],
  });
});

test("pendingReplyLeadSentence keeps only the three newest pending records", () => {
  const records = [11, 12, 13, 14, 15].map(id => t({
    id, official_url: `https://gaz.tcc.gov.tw/doc/${id}`, title: `案${id}`,
    proposer: "王", event_date: `2026-01-0${id - 10}`,
  }));
  const lead = pendingReplyLeadSentence(records, Q);
  assert.deepEqual(lead.record_ids, [15, 14, 13]);
  assert.ok(lead.text.startsWith("本頁 5 筆臺北市書面質詢中，有 5 筆"));
});

test("pendingReplyLeadSentence reports all linked when nothing is pending", () => {
  assert.deepEqual(pendingReplyLeadSentence([T1], "其中哪些還查不到警察局的答復？"), {
    text: "本頁 1 筆臺北市書面質詢都已在官方頁面附答復連結（本站未收錄答復內容）。",
    record_ids: [1],
  });
});

test("pendingReplyLeadSentence truncates the title in text but keeps source_text", () => {
  const record = t({ id: 7, official_url: "https://gaz.tcc.gov.tw/doc/7", title: "甲".repeat(50) + "\n附件", proposer: "王", event_date: "2026-01-01" });
  const lead = pendingReplyLeadSentence([record], Q);
  assert.ok(lead.text.includes("「" + "甲".repeat(29) + "…」"));
  assert.ok(lead.source_text.includes("「" + "甲".repeat(50) + "」"));
  assert.ok(!lead.source_text.includes("附件"));
});

test("pendingReplyLeadSentence returns null when the question or records do not qualify", () => {
  assert.equal(pendingReplyLeadSentence([T1, T2], "臺北市議會今年有哪些書面質詢？"), null);
  assert.equal(pendingReplyLeadSentence([T1, T2], "臺北市警察局怎麼答？"), null);
  assert.equal(pendingReplyLeadSentence([K], Q), null);
  assert.equal(pendingReplyLeadSentence(null, Q), null);
  assert.equal(pendingReplyLeadSentence([T2], null), null);
});

test("applyPendingReplyLead replaces the generic first sentence or prepends the lead", () => {
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [2] }, { text: "其他", record_ids: [2] }];
  const applied = applyPendingReplyLead(sentences, [T2], Q);
  assert.equal(applied.length, 2);
  assert.deepEqual(applied[0], pendingReplyLeadSentence([T2], Q));
  assert.deepEqual(applied[1], { text: "其他", record_ids: [2] });
  assert.equal(applyPendingReplyLead([{ text: "其他內容。", record_ids: [2] }], [T2], Q).length, 2);
  assert.equal(applyPendingReplyLead(sentences, [T2], "哪些議員問過詐騙？"), sentences);
  assert.equal(applyPendingReplyLead(null, [T2], Q), null);
});

test("national-ask applies the pending-reply lead in template answers", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyPendingReplyLead(answer.sentences, result.records, question)"));
});
