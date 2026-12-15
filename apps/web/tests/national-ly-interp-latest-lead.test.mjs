import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lyInterpLatestLeadSentence, applyLyInterpLatestLead } from "../../../workers/query-gateway/src/national-ly-lead.js";

const records = [
  { id: 1, kind: "ly_interp", title: "請改善全國通學道路並補足偏鄉交通資源", case_number: "第10屆第01會期第2次會議", event_date: null },
  { id: 2, kind: "ly_interp", title: "針對詐騙集團猖獗要求警政署強化查緝", case_number: "第11屆第02會期第3次會議" },
  { id: 3, kind: "ly_interp", title: "  短質詢仍保留 ", case_number: "第11屆第02會期第12次會議" },
  { id: 4, kind: "ly_interp", title: "舊質詢", case_number: "第9屆第8會期第1次會議" },
  { id: 5, kind: "ly_interp", title: "無會次", case_number: null },
  { id: 6, kind: "ly_bill", title: "議案", case_number: "第11屆第02會期 1234" },
];
const expected = {
  text: "本頁會次最新的立法院質詢（官方資料未提供日期，依屆、會期、會次排序）：第11屆第02會期第12次會議，短質詢仍保留；第11屆第02會期第3次會議，針對詐騙集團猖獗要求警政署強化查緝；第10屆第01會期第2次會議，請改善全國通學道路並補足偏鄉交通資源。",
  record_ids: [3, 2, 1],
};

test("ly interp latest lead sorts by term, period and meeting as numbers, takes first three", () => {
  assert.deepEqual(lyInterpLatestLeadSentence(records), expected);
});

test("ly interp latest lead truncates a 45-character title to 39 plus ellipsis", () => {
  const title = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五";
  assert.equal(Array.from(title).length, 45);
  const lead = lyInterpLatestLeadSentence([{ id: 9, kind: "ly_interp", title, case_number: "第11屆第03會期第1次會議" }]);
  const shown = Array.from(title).slice(0, 39).join("") + "…";
  assert.deepEqual(lead, { text: `本頁會次最新的立法院質詢（官方資料未提供日期，依屆、會期、會次排序）：第11屆第03會期第1次會議，${shown}。`, record_ids: [9] });
});

test("ly interp latest lead returns null for ineligible input", () => {
  assert.equal(lyInterpLatestLeadSentence(null), null);
  assert.equal(lyInterpLatestLeadSentence("records"), null);
  assert.equal(lyInterpLatestLeadSentence([]), null);
  assert.equal(lyInterpLatestLeadSentence([{ id: 1, kind: "ly_bill", title: "議案", case_number: "第11屆第02會期 1234" },
    { id: 2, kind: "council_qa", title: "質詢", case_number: "第11屆第02會期第3次會議" }]), null);
  assert.equal(lyInterpLatestLeadSentence([{ id: 1, kind: "ly_interp", title: "  ", case_number: "第11屆第02會期第3次會議" }]), null);
  assert.equal(lyInterpLatestLeadSentence([{ id: 1, kind: "ly_interp", title: "質詢", case_number: "第11屆第02會期" }]), null);
});

test("ly interp latest lead dedupes by id keeping the first occurrence", () => {
  const lead = lyInterpLatestLeadSentence([
    { id: 1, kind: "ly_interp", title: "第一筆", case_number: "第11屆第1會期第1次會議" },
    { id: 1, kind: "ly_interp", title: "重複", case_number: "第11屆第2會期第1次會議" },
  ]);
  assert.deepEqual(lead, { text: "本頁會次最新的立法院質詢（官方資料未提供日期，依屆、會期、會次排序）：第11屆第1會期第1次會議，第一筆。", record_ids: [1] });
});

test("applyLyInterpLatestLead replaces only the generic first sentence", () => {
  const tail = { text: "其他", record_ids: [1] };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, tail];
  const result = applyLyInterpLatestLead(sentences, records);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.strictEqual(result[1], tail);
});

test("applyLyInterpLatestLead preserves unmatched input by identity", () => {
  const other = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他" }];
  assert.strictEqual(applyLyInterpLatestLead(other, records), other);
  const generic = [{ text: "相關紀錄包括「x」。" }];
  assert.strictEqual(applyLyInterpLatestLead(generic, [{ id: 1, kind: "council_qa", title: "質詢", case_number: "第11屆第02會期第3次會議" }]), generic);
  assert.equal(applyLyInterpLatestLead(null, records), null);
  assert.equal(applyLyInterpLatestLead(undefined, records), undefined);
});

test("national-ask wires the ly interp latest lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8")
    .includes("applyLyInterpLatestLead(answer.sentences, result.records)"));
});

test("governed fixture copies the ly interp lead module", () => {
  assert.ok(readFileSync(new URL("../../../tests/governed_policy_fixture.py", import.meta.url), "utf8")
    .includes("workers/query-gateway/src/national-ly-lead.js"));
});
