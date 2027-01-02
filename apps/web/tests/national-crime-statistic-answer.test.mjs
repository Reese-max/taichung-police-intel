import { test } from "node:test";
import assert from "node:assert/strict";
import { crimeStatisticLeadSentence, applyOfficialLatestLead } from "../../../workers/query-gateway/src/national-official-lead.js";
import { uncoveredSourceSentence, UNCOVERED_STATS_CRIME_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_RECORDS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

const TITLE = "臺中市每週犯罪初步統計（115年12月21日至115年12月27日）：全般刑案發生1266件（當期547、補報719）、破獲962件；竊盜發生500件（當期300、補報200）、破獲400件";
const SUFFIX = "。這是警政署每週初步統計，正式數字以年度刑案統計為準。";

const records = [
  { id: 5, kind: "crime_statistic", title: "臺中市每週犯罪初步統計（115年12月7日至115年12月13日）：全般刑案發生1000件（當期400、補報600）、破獲800件", event_date: "2026-12-13" },
  { id: 7, kind: "crime_statistic", title: TITLE, event_date: "2026-12-27" },
  { id: 9, kind: "stats_bulletin", title: "115年第50週", event_date: "2026-12-30" },
];

test("crime statistic lead picks the newest week and keeps the full numbers", () => {
  assert.deepEqual(crimeStatisticLeadSentence(records), {
    text: TITLE + SUFFIX,
    record_ids: [7],
  });
});

test("crime statistic lead returns null without an eligible record", () => {
  assert.equal(crimeStatisticLeadSentence(null), null);
  assert.equal(crimeStatisticLeadSentence([{ id: 1, kind: "crime_statistic", title: " ", event_date: "2026-12-27" }]), null);
  assert.equal(crimeStatisticLeadSentence([{ kind: "crime_statistic", title: TITLE, event_date: "2026-12-27" }]), null);
  assert.equal(crimeStatisticLeadSentence([{ id: 1, kind: "crime_statistic", title: TITLE, event_date: "nope" }]), null);
});

test("applyOfficialLatestLead leaves an answer not starting with 相關紀錄包括 unchanged", () => {
  const other = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }];
  assert.strictEqual(applyOfficialLatestLead(other, records), other);
});

test("applyOfficialLatestLead uses the crime statistic lead before the official and fraud leads", () => {
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, { text: "其他" }];
  const result = applyOfficialLatestLead(sentences, records);
  assert.deepEqual(result[0], { text: TITLE + SUFFIX, record_ids: [7] });
});

test("uncoveredSourceSentence replaces the stats note and cites crime records", () => {
  const result = uncoveredSourceSentence("臺中市竊盜發生件數", records);
  assert.deepEqual(result, { text: UNCOVERED_STATS_CRIME_NOTE, record_ids: [5, 7] });
});

test("uncoveredSourceSentence keeps the old note without crime_statistic records", () => {
  assert.deepEqual(uncoveredSourceSentence("臺中市竊盜發生件數", []),
    { text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] });
  assert.deepEqual(uncoveredSourceSentence("臺中市竊盜發生件數",
    [{ id: 9, kind: "stats_bulletin", title: "115年第50週", event_date: "2026-12-30" }]),
    { text: "本站目前還沒有收錄警政統計數字的完整資料表，只收錄內政部警政署警政統計通報的標題、日期與摘要；下列通報請開啟官方原文查證數字。", record_ids: [9] });
});
