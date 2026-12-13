import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { asksLatestMeeting, councilCatalogSpeakerSentence, CATALOG_COUNCILOR_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("asksLatestMeeting detects latest-meeting phrasing", () => {
  assert.equal(asksLatestMeeting("高雄市議會最近一次業務質詢有哪些議員發言？"), true);
  assert.equal(asksLatestMeeting("上次 誰質詢"), true);
  assert.equal(asksLatestMeeting("高雄市議會有哪些議員發言？"), false);
  assert.equal(asksLatestMeeting(null), false);
});

test("catalog speaker sentence leads with the latest day for 最近一次 questions", () => {
  const records = [
    { id: 1, kind: "council_transcript", proposer: "王小明", event_date: "2026-05-01", title: "較舊會議" },
    { id: 2, kind: "council_transcript", proposer: "陳小美", event_date: "2026-09-23", title: "第4屆第8次定期大會第23次會議--市政總質詢" },
    { id: 3, kind: "council_transcript", proposer: "王小明", event_date: "2026-04-01", title: "更舊會議" },
  ];
  assert.deepEqual(councilCatalogSpeakerSentence(records, "高雄市議會最近一次業務質詢有哪些議員發言？"), {
    text: "依本頁議會目錄紀錄（共 3 筆），日期最新的一筆是 2026-09-23「第4屆第8次定期大會第23次會議--市政總質詢」，列名議員：陳小美。全部列名議員與日期：王小明 2 筆（2026-05-01、2026-04-01）、陳小美 1 筆（2026-09-23）。" + CATALOG_COUNCILOR_NOTE,
    record_ids: [2, 1, 3],
  });
});

test("catalog speaker sentence is unchanged without a latest-meeting question", () => {
  const records = [
    { id: 1, kind: "council_transcript", proposer: "王小明", event_date: "2026-05-01", title: "較舊會議" },
    { id: 2, kind: "council_transcript", proposer: "陳小美", event_date: "2026-09-23", title: "第4屆第8次定期大會第23次會議--市政總質詢" },
    { id: 3, kind: "council_transcript", proposer: "王小明", event_date: "2026-04-01", title: "更舊會議" },
  ];
  const withQuestion = councilCatalogSpeakerSentence(records, "高雄市議會有哪些議員發言？");
  assert.ok(withQuestion.text.startsWith("依本頁議會目錄紀錄（共 3 筆），列名議員與日期："));
  assert.deepEqual(withQuestion.record_ids, [1, 2, 3]);
  assert.deepEqual(withQuestion, councilCatalogSpeakerSentence(records));
});

test("catalog speaker sentence lists all same-day newest records first", () => {
  const records = [
    { id: 5, kind: "council_transcript", proposer: "王小明", event_date: "2026-09-23", title: "會議甲" },
    { id: 6, kind: "council_transcript", proposer: "李大華", event_date: "2026-09-23", title: "會議乙" },
    { id: 7, kind: "council_transcript", proposer: "王小明", event_date: "2026-01-01", title: "較舊會議" },
  ];
  const result = councilCatalogSpeakerSentence(records, "高雄市議會最近一次業務質詢有哪些議員發言？");
  assert.ok(result.text.startsWith("依本頁議會目錄紀錄（共 3 筆），日期最新的是 2026-09-23 共 2 筆紀錄（「會議甲」等），當天列名議員：王小明、李大華。全部列名議員與日期："));
  assert.deepEqual(result.record_ids, [5, 6, 7]);
});

test("latest question with no dated record falls back to default output", () => {
  const records = [
    { id: 1, kind: "council_transcript", proposer: "王小明", title: "無日期會議" },
  ];
  assert.deepEqual(
    councilCatalogSpeakerSentence(records, "高雄市議會最近一次業務質詢有哪些議員發言？"),
    councilCatalogSpeakerSentence(records),
  );
});

test("national-ask passes the question to the catalog councilor sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilCatalogSpeakerSentence(result.records, question)"));
});
