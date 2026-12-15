import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lyBillLatestLeadSentence, applyLyBillLatestLead } from "../../../workers/query-gateway/src/national-ly-lead.js";

const records = [
  { id: 1, kind: "ly_bill", title: "修正道路交通管理處罰條例部分條文", case_number: "第10屆第8會期 202110001", event_date: null },
  { id: 2, kind: "ly_bill", title: "警察職權行使法修正草案", case_number: "第11屆第2會期 202110100" },
  { id: 3, kind: "ly_bill", title: "  社會秩序維護法修正草案 ", case_number: "第11屆第3會期 202110200" },
  { id: 4, kind: "ly_bill", title: "舊案", case_number: "第9屆第8會期 1" },
  { id: 5, kind: "ly_bill", title: "無會期", case_number: null },
  { id: 6, kind: "ly_interp", title: "質詢", case_number: "第11屆第03會期第1次會議" },
];
const expected = {
  text: "本頁會期最新的立法院議案（官方資料未提供日期，依屆、會期排序）：第11屆第3會期 202110200，社會秩序維護法修正草案；第11屆第2會期 202110100，警察職權行使法修正草案；第10屆第8會期 202110001，修正道路交通管理處罰條例部分條文。",
  record_ids: [3, 2, 1],
};

test("ly bill latest lead sorts by term and session, takes first three", () => {
  assert.deepEqual(lyBillLatestLeadSentence(records), expected);
});

test("ly bill latest lead compares sessions as numbers", () => {
  const lead = lyBillLatestLeadSentence([
    { id: 1, kind: "ly_bill", title: "第九會期", case_number: "第11屆第9會期 8" },
    { id: 2, kind: "ly_bill", title: "第十會期", case_number: "第11屆第10會期 9" },
  ]);
  assert.deepEqual(lead.record_ids, [2, 1]);
});

test("ly bill latest lead keeps input order for equal term and session", () => {
  const lead = lyBillLatestLeadSentence([
    { id: 1, kind: "ly_bill", title: "先", case_number: "第11屆第2會期 1" },
    { id: 2, kind: "ly_bill", title: "後", case_number: "第11屆第2會期 2" },
  ]);
  assert.deepEqual(lead.record_ids, [1, 2]);
});

test("ly bill latest lead truncates a 45-character title to 39 plus ellipsis", () => {
  const title = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五";
  assert.equal(Array.from(title).length, 45);
  const lead = lyBillLatestLeadSentence([{ id: 9, kind: "ly_bill", title, case_number: "第11屆第3會期 1" }]);
  const shown = Array.from(title).slice(0, 39).join("") + "…";
  assert.deepEqual(lead, { text: `本頁會期最新的立法院議案（官方資料未提供日期，依屆、會期排序）：第11屆第3會期 1，${shown}。`, record_ids: [9] });
});

test("ly bill latest lead returns null for ineligible input", () => {
  assert.equal(lyBillLatestLeadSentence(null), null);
  assert.equal(lyBillLatestLeadSentence("records"), null);
  assert.equal(lyBillLatestLeadSentence([]), null);
  assert.equal(lyBillLatestLeadSentence([{ id: 1, kind: "ly_interp", title: "質詢", case_number: "第11屆第03會期第1次會議" },
    { id: 2, kind: "council_qa", title: "質詢", case_number: "第11屆第02會期第3次會議" }]), null);
  assert.equal(lyBillLatestLeadSentence([{ id: 1, kind: "ly_bill", title: "  ", case_number: "第11屆第2會期 1" }]), null);
  assert.equal(lyBillLatestLeadSentence([{ id: 1, kind: "ly_bill", title: "議案", case_number: "第11屆第2會期" }]), null);
});

test("ly bill latest lead dedupes by id keeping the first occurrence", () => {
  const lead = lyBillLatestLeadSentence([
    { id: 1, kind: "ly_bill", title: "第一筆", case_number: "第11屆第1會期 1" },
    { id: 1, kind: "ly_bill", title: "重複", case_number: "第11屆第2會期 2" },
  ]);
  assert.deepEqual(lead, { text: "本頁會期最新的立法院議案（官方資料未提供日期，依屆、會期排序）：第11屆第1會期 1，第一筆。", record_ids: [1] });
});

test("applyLyBillLatestLead replaces the bill-list first sentence", () => {
  const tail = { text: "其他", record_ids: [1] };
  const sentences = [{ text: "本頁有 2 筆議案，包括「x」。", record_ids: [1, 2] }, tail];
  const result = applyLyBillLatestLead(sentences, records);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.strictEqual(result[1], tail);
});

test("applyLyBillLatestLead replaces a generic 相關紀錄包括 first sentence", () => {
  const result = applyLyBillLatestLead([{ text: "相關紀錄包括「x」。" }], records);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0], expected);
});

test("applyLyBillLatestLead preserves unmatched input by identity", () => {
  const qaAndBills = [{ text: "本頁有 3 筆議會質詢問答及 2 筆議案。" }];
  assert.strictEqual(applyLyBillLatestLead(qaAndBills, records), qaAndBills);
  const generic = [{ text: "本頁有 2 筆議案，包括「x」。" }];
  assert.strictEqual(applyLyBillLatestLead(generic, [...records, { id: 7, kind: "bill", title: "市議會議案" }]), generic);
  const noEligible = [{ text: "本頁有 2 筆議案，包括「x」。" }];
  assert.strictEqual(applyLyBillLatestLead(noEligible, [{ id: 1, kind: "ly_interp", title: "質詢", case_number: "第11屆第03會期第1次會議" }]), noEligible);
});

test("applyLyBillLatestLead passes non-array sentences through unchanged", () => {
  assert.equal(applyLyBillLatestLead(null, records), null);
  assert.equal(applyLyBillLatestLead(undefined, records), undefined);
});

test("national-ask wires the ly bill latest lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8")
    .includes("applyLyBillLatestLead(answer.sentences, result.records)"));
});
