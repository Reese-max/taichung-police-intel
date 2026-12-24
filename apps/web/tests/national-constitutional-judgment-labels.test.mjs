import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";
import { officialLatestLeadSentence } from "../../../workers/query-gateway/src/national-official-lead.js";

test("describeFilters names the record type for constitutional_judgment", () => {
  assert.equal(
    describeFilters({ kind: "constitutional_judgment" }),
    "查詢條件：轄區不限、類型 憲法法庭判決");
  assert.equal(
    describeFilters({ q: "警察", kind: "constitutional_judgment" }),
    "查詢條件：關鍵字「警察」、轄區不限、類型 憲法法庭判決");
});

test("buildAskAnswer names the record type in the empty-result sentence", () => {
  assert.ok(
    buildAskAnswer([], { filters: { kind: "constitutional_judgment" } }).sentences[0].text
      .startsWith("查詢條件：轄區不限、類型 憲法法庭判決"));
});

test("officialLatestLeadSentence labels constitutional_judgment records", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 7, kind: "constitutional_judgment", title: "警察職權行使法案", event_date: "2024-05-10" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2024-05-10（憲法法庭判決）警察職權行使法案。",
      record_ids: [7],
    });
});

test("officialLatestLeadSentence sorts constitutional_judgment with other kinds by date", () => {
  assert.deepEqual(
    officialLatestLeadSentence([
      { id: 1, kind: "police_law_order", title: "辦法", event_date: "2024-01-02" },
      { id: 2, kind: "constitutional_judgment", title: "判決案由", event_date: "2024-03-04" },
    ]),
    {
      text: "本頁日期最新的官方紀錄：2024-03-04（憲法法庭判決）判決案由；2024-01-02（警政署法規命令）辦法。",
      record_ids: [2, 1],
    });
});

test("officialLatestLeadSentence skips undated constitutional_judgment records", () => {
  assert.equal(
    officialLatestLeadSentence([
      { id: 3, kind: "constitutional_judgment", title: "案由", event_date: null },
    ]),
    null);
});
