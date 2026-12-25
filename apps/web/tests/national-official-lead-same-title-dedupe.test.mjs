import { test } from "node:test";
import assert from "node:assert/strict";
import { officialLatestLeadSentence } from "../../../workers/query-gateway/src/national-official-lead.js";

test("official latest lead shows a same-day same-title headline once and fills the slot with the next record", () => {
  const lead = officialLatestLeadSentence([
    { id: 5, kind: "police_press_release", title: "破獲跨境詐騙機房", event_date: "2026-12-20" },
    { id: 6, kind: "cib_case_news", title: "破獲跨境詐騙機房", event_date: "2026-12-20" },
    { id: 7, kind: "cib_case_news", title: "查獲毒品工廠", event_date: "2026-12-18" },
    { id: 8, kind: "stats_bulletin", title: "115年第50週", event_date: "2026-12-10" },
  ]);
  assert.deepEqual(lead, {
    text: "本頁日期最新的官方紀錄：2026-12-20（警政署新聞稿）破獲跨境詐騙機房；2026-12-18（刑事局破案快訊）查獲毒品工廠；2026-12-10（警政統計通報）115年第50週。",
    record_ids: [5, 7, 8],
  });
});

test("official latest lead keeps the record that comes first in sorted order", () => {
  const lead = officialLatestLeadSentence([
    { id: 6, kind: "cib_case_news", title: "破獲跨境詐騙機房", event_date: "2026-12-20" },
    { id: 5, kind: "police_press_release", title: "破獲跨境詐騙機房", event_date: "2026-12-20" },
    { id: 7, kind: "cib_case_news", title: "查獲毒品工廠", event_date: "2026-12-18" },
    { id: 8, kind: "stats_bulletin", title: "115年第50週", event_date: "2026-12-10" },
  ]);
  assert.deepEqual(lead, {
    text: "本頁日期最新的官方紀錄：2026-12-20（刑事局破案快訊）破獲跨境詐騙機房；2026-12-18（刑事局破案快訊）查獲毒品工廠；2026-12-10（警政統計通報）115年第50週。",
    record_ids: [6, 7, 8],
  });
});

test("official latest lead dedupes on trimmed title and date prefix", () => {
  const lead = officialLatestLeadSentence([
    { id: 1, kind: "police_press_release", title: "破獲跨境詐騙機房", event_date: "2026-12-20T00:00:00Z" },
    { id: 2, kind: "cib_case_news", title: "  破獲跨境詐騙機房 ", event_date: "2026-12-20" },
  ]);
  assert.deepEqual(lead, {
    text: "本頁日期最新的官方紀錄：2026-12-20（警政署新聞稿）破獲跨境詐騙機房。",
    record_ids: [1],
  });
});

test("official latest lead does not collapse the same title on different dates", () => {
  const lead = officialLatestLeadSentence([
    { id: 1, kind: "police_press_release", title: "同名新聞", event_date: "2026-12-20" },
    { id: 2, kind: "cib_case_news", title: "同名新聞", event_date: "2026-12-19" },
  ]);
  assert.deepEqual(lead, {
    text: "本頁日期最新的官方紀錄：2026-12-20（警政署新聞稿）同名新聞；2026-12-19（刑事局破案快訊）同名新聞。",
    record_ids: [1, 2],
  });
});
