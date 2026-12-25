import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";
import { officialLatestLeadSentence } from "../../../workers/query-gateway/src/national-official-lead.js";

test("describeFilters names the record type for constitutional_interpretation", () => {
  assert.equal(
    describeFilters({ kind: "constitutional_interpretation" }),
    "查詢條件：轄區不限、類型 大法官解釋");
  assert.equal(
    describeFilters({ q: "警察", kind: "constitutional_interpretation" }),
    "查詢條件：關鍵字「警察」、轄區不限、類型 大法官解釋");
});

test("buildAskAnswer names the record type in the empty-result sentence", () => {
  assert.ok(
    buildAskAnswer([], { filters: { kind: "constitutional_interpretation" } }).sentences[0].text
      .startsWith("查詢條件：轄區不限、類型 大法官解釋"));
});

test("officialLatestLeadSentence labels constitutional_interpretation records", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 7, kind: "constitutional_interpretation", title: "警察臨檢案", event_date: "2001-12-14" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2001-12-14（大法官解釋）警察臨檢案。",
      record_ids: [7],
    });
});

test("officialLatestLeadSentence sorts constitutional_interpretation with other kinds by date", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 1, kind: "constitutional_judgment", title: "判決案由", event_date: "2024-03-04" },
      { id: 2, kind: "constitutional_interpretation", title: "解釋案由", event_date: "2001-12-14" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2024-03-04（憲法法庭判決）判決案由；2001-12-14（大法官解釋）解釋案由。",
      record_ids: [1, 2],
    });
});

test("officialLatestLeadSentence skips undated constitutional_interpretation records", () => {
  assert.equal(
    officialLatestLeadSentence([
      { id: 3, kind: "constitutional_interpretation", title: "案由", event_date: null },
    ]),
    null);
});
