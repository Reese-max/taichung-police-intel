import { test } from "node:test";
import assert from "node:assert/strict";
import { missingPersonLeadSentence, applyOfficialLatestLead } from "../../../workers/query-gateway/src/national-official-lead.js";
import { uncoveredSourceSentence, UNCOVERED_STATS_MISSING_NOTE, UNCOVERED_STATS_CRIME_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_RECORDS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

const SUFFIX = "。這是警政署公布的年度統計，請以官方原文為準。";
const T114 = "臺中市失蹤人口統計（114年）：發生數2963、查獲數2905；男發生數1650、女發生數1313";
const T113 = "臺中市失蹤人口統計（113年）：發生數3210、查獲數3349；男發生數1590、女發生數1620";
const T112 = "臺中市失蹤人口統計（112年）：發生數3000、查獲數2950；男發生數1500、女發生數1500";
const T111 = "臺中市失蹤人口統計（111年）：發生數2900、查獲數2800；男發生數1400、女發生數1500";
const N114 = "全國失蹤人口統計（114年）：發生數23974、查獲數23544；男發生數13591、女發生數10383";
const N113 = "全國失蹤人口統計（113年）：發生數26940、查獲數27137；男發生數12989、女發生數13951";

const cityRecords = [
  { id: 4, kind: "missing_person_statistic", title: T111, event_date: "2022-12-31", jurisdiction: "臺中市" },
  { id: 1, kind: "missing_person_statistic", title: T114, event_date: "2025-12-31", jurisdiction: "臺中市" },
  { id: 9, kind: "missing_person_statistic", title: "高雄市失蹤人口統計（114年）：發生數2533、查獲數2586；男發生數1483、女發生數1050", event_date: "2025-12-31", jurisdiction: "高雄市" },
  { id: 2, kind: "missing_person_statistic", title: T113, event_date: "2024-12-31", jurisdiction: "臺中市" },
  { id: 3, kind: "missing_person_statistic", title: T112, event_date: "2023-12-31", jurisdiction: "臺中市" },
];

test("missing person lead lists up to three years of the same jurisdiction, newest first", () => {
  assert.deepEqual(missingPersonLeadSentence(cityRecords), {
    text: [T114, T113, T112].join("；") + SUFFIX,
    record_ids: [1, 2, 3],
  });
});

test("missing person lead prefers 全國 among records of the newest date", () => {
  const records = [
    { id: 1, kind: "missing_person_statistic", title: T114, event_date: "2025-12-31", jurisdiction: "臺中市" },
    { id: 5, kind: "missing_person_statistic", title: N114, event_date: "2025-12-31", jurisdiction: "全國" },
    { id: 6, kind: "missing_person_statistic", title: N113, event_date: "2024-12-31", jurisdiction: "全國" },
  ];
  assert.deepEqual(missingPersonLeadSentence(records), {
    text: [N114, N113].join("；") + SUFFIX,
    record_ids: [5, 6],
  });
});

test("missing person lead returns null without eligible records", () => {
  assert.equal(missingPersonLeadSentence(null), null);
  assert.equal(missingPersonLeadSentence([]), null);
  assert.equal(missingPersonLeadSentence([{ id: 1, kind: "missing_person_statistic", title: " ", event_date: "2025-12-31" }]), null);
  assert.equal(missingPersonLeadSentence([{ kind: "missing_person_statistic", title: T114, event_date: "2025-12-31" }]), null);
  assert.equal(missingPersonLeadSentence([{ id: 1, kind: "missing_person_statistic", title: T114, event_date: "2025-13-40" }]), null);
  assert.equal(missingPersonLeadSentence([{ id: 1, kind: "crime_statistic", title: T114, event_date: "2025-12-31" }]), null);
});

test("applyOfficialLatestLead tries the missing lead after crime and before the official lead", () => {
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [0] }, { text: "其他" }];
  const records = [
    ...cityRecords,
    { id: 8, kind: "police_law_order", title: "警政署法規命令", event_date: "2026-06-01" },
  ];
  const result = applyOfficialLatestLead(sentences, records);
  assert.deepEqual(result[0], { text: [T114, T113, T112].join("；") + SUFFIX, record_ids: [1, 2, 3] });
});

test("applyOfficialLatestLead keeps the crime lead ahead of the missing lead", () => {
  const crime = { id: 7, kind: "crime_statistic", title: "臺中市每週犯罪初步統計（115年12月21日至115年12月27日）：全般刑案發生1266件（當期547、補報719）、破獲962件", event_date: "2026-12-27" };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [0] }];
  const result = applyOfficialLatestLead(sentences, [crime, ...cityRecords]);
  assert.equal(result[0].text, crime.title + "。這是警政署每週初步統計，正式數字以年度刑案統計為準。");
});

test("uncoveredSourceSentence uses the missing note and cites up to 5 ids", () => {
  const records = [...cityRecords, { id: 10, kind: "missing_person_statistic", title: N114, event_date: "2025-12-31", jurisdiction: "全國" }, { id: 11, kind: "missing_person_statistic", title: N113, event_date: "2024-12-31", jurisdiction: "全國" }];
  assert.deepEqual(uncoveredSourceSentence("臺中市失蹤人口統計有幾件", records), {
    text: UNCOVERED_STATS_MISSING_NOTE,
    record_ids: [4, 1, 9, 2, 3],
  });
});

test("uncoveredSourceSentence keeps the crime note ahead of the missing note", () => {
  const records = [...cityRecords, { id: 7, kind: "crime_statistic", title: "x", event_date: "2026-12-27" }];
  assert.deepEqual(uncoveredSourceSentence("臺中市失蹤人口統計有幾件", records), {
    text: UNCOVERED_STATS_CRIME_NOTE,
    record_ids: [7],
  });
});

test("uncoveredSourceSentence keeps the old stats note without the records", () => {
  assert.deepEqual(uncoveredSourceSentence("臺中市失蹤人口統計有幾件", []), {
    text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE,
    record_ids: [],
  });
});
