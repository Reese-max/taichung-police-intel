import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";
import { officialLatestLeadSentence } from "../../../workers/query-gateway/src/national-official-lead.js";

test("describeFilters names the record type for cib_case_news", () => {
  assert.equal(
    describeFilters({ kind: "cib_case_news" }),
    "查詢條件：轄區不限、類型 刑事局破案快訊");
  assert.equal(
    describeFilters({ q: "詐騙", kind: "cib_case_news" }),
    "查詢條件：關鍵字「詐騙」、轄區不限、類型 刑事局破案快訊");
});

test("buildAskAnswer names the record type in the empty-result sentence", () => {
  assert.ok(
    buildAskAnswer([], { filters: { kind: "cib_case_news" } }).sentences[0].text
      .startsWith("查詢條件：轄區不限、類型 刑事局破案快訊"));
});

test("officialLatestLeadSentence labels cib_case_news records", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 7, kind: "cib_case_news", title: "破獲跨境詐騙機房", event_date: "2026-12-20" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2026-12-20（刑事局破案快訊）破獲跨境詐騙機房。",
      record_ids: [7],
    });
});

test("officialLatestLeadSentence sorts cib_case_news with other kinds by date", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 1, kind: "police_press_release", title: "新聞稿", event_date: "2026-12-22" },
      { id: 2, kind: "cib_case_news", title: "查獲毒品工廠", event_date: "2026-12-18" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2026-12-22（警政署新聞稿）新聞稿；2026-12-18（刑事局破案快訊）查獲毒品工廠。",
      record_ids: [1, 2],
    });
});

test("officialLatestLeadSentence skips undated cib_case_news records", () => {
  assert.equal(
    officialLatestLeadSentence([
      { id: 3, kind: "cib_case_news", title: "案由", event_date: null },
    ]),
    null);
});
