import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogMeetingKeywords, catalogLatestMeetingLeadSentence, catalogEveryMeetingLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

test("catalogMeetingKeywords maps business-interpellation phrasings to 警消衛環", () => {
  assert.deepEqual(catalogMeetingKeywords("高雄市議會業務質詢"), ["警消衛環"]);
  assert.deepEqual(catalogMeetingKeywords("警消衛環部門業務質詢"), ["警消衛環"]);
  assert.deepEqual(catalogMeetingKeywords("最近一次市政總質詢"), ["總質詢"]);
  assert.deepEqual(catalogMeetingKeywords("有哪些議員"), []);
  assert.deepEqual(catalogMeetingKeywords(null), []);
});

const A = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環）" };
const B = { id: 2, kind: "council_transcript", title: "乙", proposer: "林小華、陳志明", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環）" };
const C = { id: 3, kind: "council_transcript", title: "丙", proposer: "張美玲", event_date: "2026-11-02", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [A, B, C];
const businessLead = { text: "最近一次是 2026-10-20，場次：質詢答復譯文稿（警消衛環），列名議員：王大同、林小華、陳志明；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [1, 2] };
const generalLead = { text: "最近一次是 2026-11-02，場次：質詢答復譯文稿（市政總質詢），列名議員：張美玲；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [3] };

test("business and department interpellation questions narrow to 警消衛環 meetings", () => {
  assert.deepEqual(catalogLatestMeetingLeadSentence(records, "高雄市警察局在最近一次業務質詢中回應了哪些議員？"), businessLead);
  assert.deepEqual(catalogLatestMeetingLeadSentence(records, "高雄市議會最近一次部門質詢有哪些議員？"), businessLead);
  assert.deepEqual(catalogLatestMeetingLeadSentence(records, "高雄市議會最近一次市政總質詢有哪些議員？"), generalLead);
});

test("business-interpellation narrowing falls back to the whole pool without matches", () => {
  assert.deepEqual(catalogLatestMeetingLeadSentence([C], "高雄市警察局在最近一次業務質詢中回應了哪些議員？"), generalLead);
});

test("catalog latest lead never contains record titles", () => {
  const questions = [
    "高雄市警察局在最近一次業務質詢中回應了哪些議員？",
    "高雄市議會最近一次部門質詢有哪些議員？",
    "高雄市議會最近一次市政總質詢有哪些議員？",
  ];
  const leads = [
    ...questions.map(question => catalogLatestMeetingLeadSentence(records, question)),
    catalogLatestMeetingLeadSentence([C], "高雄市警察局在最近一次業務質詢中回應了哪些議員？"),
  ];
  for (const lead of leads) {
    for (const title of ["甲", "乙", "丙"]) assert.ok(!lead.text.includes(title));
  }
});

const everyRecords = [
  { id: 1, kind: "council_transcript", title: "丁", proposer: "王大同、林小華", event_date: "2026-09-01", case_number: "質詢答復譯文稿（警消衛環）" },
  { id: 2, kind: "council_transcript", title: "戊", proposer: "王大同", event_date: "2026-10-01", case_number: "質詢答復譯文稿（警消衛環）" },
  { id: 3, kind: "council_transcript", title: "己", proposer: "王大同、陳志明", event_date: "2026-11-01", case_number: "質詢答復譯文稿（警消衛環）" },
  { id: 4, kind: "council_transcript", title: "庚", proposer: "林小華", event_date: "2026-11-05", case_number: "質詢答復譯文稿（市政總質詢）" },
];

test("every-meeting business interpellation narrows to 警消衛環 meetings", () => {
  assert.deepEqual(catalogEveryMeetingLeadSentence(everyRecords, "高雄市議會哪幾位議員每次業務質詢都會發言？"), {
    text: "本頁 3 個質詢日（2026-09-01 至 2026-11-01）每次都列名的議員：王大同；本站只收目錄資料，發言與答復內容請開官方原文查閱。",
    record_ids: [1, 2, 3],
  });
});
