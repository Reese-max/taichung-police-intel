import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { procurementLatestLeadSentence, applyProcurementLatestLead } from "../../../workers/query-gateway/src/national-procurement-lead.js";

const records = [
  { id: 1, kind: "tender", title: "臺中市政府警察局115年度路口監視器維護案", authority: "臺中市政府警察局", event_date: "2026-12-01" },
  { id: 2, kind: "award", title: "警用機車採購案", authority: "內政部警政署", event_date: "2026-12-08T00:00:00Z" },
  { id: 3, kind: "tender", title: "偵防車租賃", authority: "  ", event_date: "2026-11-20" },
  { id: 4, kind: "tender", title: "舊案", authority: "桃園市政府警察局", event_date: "2025-01-01" },
  { id: 5, kind: "council_qa", title: "質詢", event_date: "2026-12-30" },
];
const expected = {
  text: "本頁日期最新的政府採購公告：2026-12-08（決標公告）警用機車採購案（內政部警政署）；2026-12-01（招標公告）臺中市政府警察局115年度路口監視器維護案（臺中市政府警察局）；2026-11-20（招標公告）偵防車租賃。",
  record_ids: [2, 1, 3],
};

test("procurement latest lead sorts by date desc, labels kinds, takes first three", () => {
  assert.deepEqual(procurementLatestLeadSentence(records), expected);
});

test("procurement latest lead truncates a 45-character title to 39 plus ellipsis", () => {
  const title = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五";
  assert.equal(Array.from(title).length, 45);
  const lead = procurementLatestLeadSentence([{ id: 9, kind: "tender", title, event_date: "2026-12-10" }]);
  const shown = Array.from(title).slice(0, 39).join("") + "…";
  assert.deepEqual(lead, { text: `本頁日期最新的政府採購公告：2026-12-10（招標公告）${shown}。`, record_ids: [9] });
});

test("procurement latest lead returns null for ineligible input", () => {
  assert.equal(procurementLatestLeadSentence(null), null);
  assert.equal(procurementLatestLeadSentence("records"), null);
  assert.equal(procurementLatestLeadSentence([]), null);
  assert.equal(procurementLatestLeadSentence([{ id: 1, kind: "council_qa", title: "質詢", event_date: "2026-12-09" },
    { id: 2, kind: "dataset", title: "資料集", event_date: "2026-12-09" }]), null);
  assert.equal(procurementLatestLeadSentence([{ id: 1, kind: "tender", title: "標案", event_date: null }]), null);
  assert.equal(procurementLatestLeadSentence([{ id: 1, kind: "tender", title: "  ", event_date: "2026-12-09" }]), null);
});

test("procurement latest lead dedupes by id keeping the first occurrence", () => {
  const lead = procurementLatestLeadSentence([
    { id: 1, kind: "tender", title: "第一筆", event_date: "2026-12-09" },
    { id: 1, kind: "tender", title: "重複", event_date: "2026-12-12" },
  ]);
  assert.deepEqual(lead, { text: "本頁日期最新的政府採購公告：2026-12-09（招標公告）第一筆。", record_ids: [1] });
});

test("applyProcurementLatestLead replaces only the generic first sentence", () => {
  const tail = { text: "其他", record_ids: [1] };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, tail];
  const result = applyProcurementLatestLead(sentences, records);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.strictEqual(result[1], tail);
});

test("applyProcurementLatestLead preserves unmatched input by identity", () => {
  const other = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他" }];
  assert.strictEqual(applyProcurementLatestLead(other, records), other);
  const generic = [{ text: "相關紀錄包括「x」。" }];
  assert.strictEqual(applyProcurementLatestLead(generic, [{ id: 1, kind: "council_qa", title: "質詢", event_date: "2026-12-09" }]), generic);
  assert.equal(applyProcurementLatestLead(null, records), null);
  assert.equal(applyProcurementLatestLead(undefined, records), undefined);
});

test("national-ask wires the procurement latest lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8")
    .includes("applyProcurementLatestLead(answer.sentences, result.records)"));
});

test("governed fixture copies the procurement lead module", () => {
  assert.ok(readFileSync(new URL("../../../tests/governed_policy_fixture.py", import.meta.url), "utf8")
    .includes("workers/query-gateway/src/national-procurement-lead.js"));
});
