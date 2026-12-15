import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { officialLatestLeadSentence, applyOfficialLatestLead } from "../../../workers/query-gateway/src/national-official-lead.js";

const records = [
  { id: 1, kind: "police_law_order", title: "訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」", event_date: "2026-12-09" },
  { id: 2, kind: "police_law_order", title: "修正「警察人員陞遷辦法」部分條文", event_date: "2026-12-11" },
  { id: 3, kind: "stats_bulletin", title: "115年第50週", event_date: "2026-12-09T00:00:00Z" },
  { id: 4, kind: "police_law_draft", title: "預告草案", event_date: "2025-01-01" },
];
const expected = {
  text: "本頁日期最新的官方紀錄：2026-12-11（警政署法規命令）修正「警察人員陞遷辦法」部分條文；2026-12-09（警政署法規命令）訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」；2026-12-09（警政統計通報）115年第50週。",
  record_ids: [2, 1, 3],
};

test("official latest lead sorts by date desc, labels kinds, takes first three", () => {
  assert.deepEqual(officialLatestLeadSentence(records), expected);
});

test("official latest lead truncates a 45-character title to 39 plus ellipsis", () => {
  const title = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五";
  assert.equal(Array.from(title).length, 45);
  const lead = officialLatestLeadSentence([{ id: 9, kind: "police_press_release", title, event_date: "2026-12-10" }]);
  const shown = Array.from(title).slice(0, 39).join("") + "…";
  assert.deepEqual(lead, { text: `本頁日期最新的官方紀錄：2026-12-10（警政署新聞稿）${shown}。`, record_ids: [9] });
});

test("official latest lead returns null for ineligible input", () => {
  assert.equal(officialLatestLeadSentence(null), null);
  assert.equal(officialLatestLeadSentence("records"), null);
  assert.equal(officialLatestLeadSentence([{ id: 1, kind: "council_qa", title: "質詢", event_date: "2026-12-09" },
    { id: 2, kind: "dataset", title: "資料集", event_date: "2026-12-09" }]), null);
  assert.equal(officialLatestLeadSentence([{ id: 1, kind: "police_law_order", title: "辦法", event_date: null }]), null);
  assert.equal(officialLatestLeadSentence([{ id: 1, kind: "police_law_order", title: "  ", event_date: "2026-12-09" }]), null);
  assert.equal(officialLatestLeadSentence([]), null);
});

test("official latest lead dedupes by id keeping the first occurrence", () => {
  const lead = officialLatestLeadSentence([
    { id: 1, kind: "police_law_order", title: "第一筆", event_date: "2026-12-09" },
    { id: 1, kind: "police_law_order", title: "重複標題", event_date: "2026-12-12" },
    { id: 2, kind: "stats_bulletin", title: "通報", event_date: "2026-12-10" },
  ]);
  assert.deepEqual(lead, { text: "本頁日期最新的官方紀錄：2026-12-10（警政統計通報）通報；2026-12-09（警政署法規命令）第一筆。", record_ids: [2, 1] });
});

test("applyOfficialLatestLead replaces only the generic first sentence", () => {
  const tail = { text: "其他", record_ids: [1] };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, tail];
  const result = applyOfficialLatestLead(sentences, records);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.strictEqual(result[1], tail);
});

test("applyOfficialLatestLead preserves unmatched input by identity", () => {
  const other = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他" }];
  assert.strictEqual(applyOfficialLatestLead(other, records), other);
  const generic = [{ text: "相關紀錄包括「x」。" }];
  assert.strictEqual(applyOfficialLatestLead(generic, [{ id: 1, kind: "council_qa", title: "質詢", event_date: "2026-12-09" }]), generic);
  assert.equal(applyOfficialLatestLead(null, records), null);
  assert.equal(applyOfficialLatestLead(undefined, records), undefined);
});

test("national-ask wires the official latest lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8")
    .includes("applyOfficialLatestLead(answer.sentences, result.records)"));
});
