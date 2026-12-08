import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CATALOG_EVERY_MEETING_PREFIX, CATALOG_EVERY_MEETING_NOTE, REPEAT_PREFIX,
  councilCatalogEveryMeetingSentence, councilQaIntentPrefix,
} from "../../../workers/query-gateway/src/national-forecast.js";

const record = (id, proposer, event_date, jurisdiction = "高雄市", kind = "council_transcript") =>
  ({ id, kind, jurisdiction, proposer, event_date, title: "t" });

test("finds councilors named on every eligible meeting", () => {
  const records = [
    record(1, "王小明、李大華", "2026-09-23"),
    record(2, "王小明，陳小美", "2025-09-23"),
    record(3, "李大華、王小明、王小明", "2024-09-23"),
    record(4, "王小明", "2026-10-01", "高雄市", "council_qa"),
    record(5, "陳小美", undefined, "新北市", "council_written_interpellation"),
    record(6, "張三", "2026-05-01", "臺北市"),
  ];
  assert.deepEqual(councilCatalogEveryMeetingSentence(records), {
    text: CATALOG_EVERY_MEETING_PREFIX + "高雄市 3 場（2024-09-23 至 2026-09-23）每場都列名：王小明。" + CATALOG_EVERY_MEETING_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("reports the most frequently named when none are on every record", () => {
  assert.deepEqual(councilCatalogEveryMeetingSentence([
    record(1, "王小明、李大華", "2026-09-23"), record(2, "李大華", "2025-09-23"), record(3, "陳小美"),
  ]), {
    text: CATALOG_EVERY_MEETING_PREFIX + "高雄市 3 場（2025-09-23 至 2026-09-23）沒有議員每場都列名，列名最多的是李大華（2/3 場）。" + CATALOG_EVERY_MEETING_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("requires at least two eligible records in a city", () => {
  for (const records of [null, [], [record(1, "王小明")], [record(1, "王小明", null, "高雄市", "council_qa"), record(2, "王小明", null, "高雄市", "council_qa")]]) {
    assert.equal(councilCatalogEveryMeetingSentence(records), null);
  }
});

test("routes intent and integrates the sentence into national ask", () => {
  assert.equal(councilQaIntentPrefix("哪些議員每場會議都有發言？"), CATALOG_EVERY_MEETING_PREFIX);
  assert.equal(councilQaIntentPrefix("桃園市議會哪些議員連續幾次都問同一個警政議題？"), REPEAT_PREFIX);
  assert.equal(councilQaIntentPrefix("哪些議員問過詐騙？"), "依本頁質詢問答，提問議員與質詢日期：");
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("councilCatalogEveryMeetingSentence(result.records)"));
});

test("orders ids by kept record position even when excluded records share an id", () => {
  const result = councilCatalogEveryMeetingSentence([
    record(1, "張三", undefined, "臺北市"), record(2, "王小明"), record(3, "王小明"), record(1, "王小明"),
  ]);
  assert.deepEqual(result.record_ids, [2, 3, 1]);
});

test("orders cities, breaks ties by appearance, and limits displayed names", () => {
  const names = "甲、乙、丙、丁、戊、己、庚、辛、壬";
  const result = councilCatalogEveryMeetingSentence([
    record(1, "王、李", undefined, "其他"), record(2, "甲", "2026-01-01", "臺北市"),
    record(3, "李、王", undefined, "其他"), record(4, names, "2026-01-01", "高雄市"),
    record(5, "乙", "2026-01-01", "臺北市"), record(6, names, undefined, "高雄市"),
  ]);
  assert.equal(result.text, CATALOG_EVERY_MEETING_PREFIX + "臺北市 2 場（2026-01-01）沒有議員每場都列名，列名最多的是甲（1/2 場）；高雄市 2 場（2026-01-01）每場都列名：甲、乙、丙、丁、戊、己、庚、辛等 9 位；其他 2 場（日期未標示）每場都列名：王、李。" + CATALOG_EVERY_MEETING_NOTE);
  assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5, 6]);
});
