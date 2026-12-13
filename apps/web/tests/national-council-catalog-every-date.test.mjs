import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { asksEveryMeeting, councilCatalogEveryDateSentence, CATALOG_COUNCILOR_NOTE }
  from "../../../workers/query-gateway/src/national-forecast.js";

const QUESTION = "哪幾位議員每次業務質詢都會發言？";

const EVERY_DATE_RECORDS = [
  { id: 1, kind: "council_transcript", proposer: "王小明、李大華", event_date: "2026-09-23" },
  { id: 2, kind: "council_transcript", proposer: "王小明", event_date: "2026-05-01" },
  { id: 3, kind: "council_transcript", proposer: "王小明、陳小美", event_date: "2026-03-10" },
  { id: 4, kind: "council_transcript", proposer: "李大華", event_date: "2026-05-01" },
];

test("catalog every-date sentence names councilors listed on all catalog dates", () => {
  assert.deepEqual(councilCatalogEveryDateSentence(EVERY_DATE_RECORDS, QUESTION), {
    text: "依本頁議會目錄紀錄的日期，共 3 個日期（2026-03-10 至 2026-09-23），每個日期都列名的議員：王小明。" + CATALOG_COUNCILOR_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("catalog every-date sentence ranks councilors by listed days when none is on every date", () => {
  const records = [
    { id: 1, kind: "council_transcript", proposer: "王小明", event_date: "2026-09-23" },
    { id: 2, kind: "council_transcript", proposer: "李大華", event_date: "2026-05-01" },
    { id: 3, kind: "council_transcript", proposer: "李大華、王小明", event_date: "2026-03-10" },
    { id: 4, kind: "council_transcript", proposer: "陳小美", event_date: "2026-03-10" },
  ];
  assert.deepEqual(councilCatalogEveryDateSentence(records, QUESTION), {
    text: "依本頁議會目錄紀錄的日期，共 3 個日期（2026-03-10 至 2026-09-23），沒有議員在每個日期都列名；列名日期最多的是：王小明（2 個日期）、李大華（2 個日期）、陳小美（1 個日期）。" + CATALOG_COUNCILOR_NOTE,
    record_ids: [1, 2, 3, 4],
  });
});

test("catalog every-date sentence is null without every-meeting wording or enough dates", () => {
  assert.equal(councilCatalogEveryDateSentence(EVERY_DATE_RECORDS, "高雄市議會最近一次業務質詢有哪些議員發言？"), null);
  assert.equal(councilCatalogEveryDateSentence([
    { id: 1, kind: "council_transcript", proposer: "王小明", event_date: "2026-09-23" },
    { id: 2, kind: "council_transcript", proposer: "李大華", event_date: "2026-09-23" },
  ], QUESTION), null);
  assert.equal(councilCatalogEveryDateSentence(null, QUESTION), null);
  assert.equal(councilCatalogEveryDateSentence([
    { id: 1, kind: "council_qa", proposer: "王小明", event_date: "2026-09-23" },
    { id: 2, kind: "council_qa", proposer: "王小明", event_date: "2026-05-01" },
  ], QUESTION), null);
});

test("asksEveryMeeting ignores whitespace and rejects non-strings", () => {
  assert.equal(asksEveryMeeting("每 次 都 發 言"), true);
  assert.equal(asksEveryMeeting(42), false);
});

test("national-ask includes the catalog every-date sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilCatalogEveryDateSentence(result.records, question)"));
});
