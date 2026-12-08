import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { asksAboutReply, councilCatalogReplyGapSentence, REPLY_GAP_NOTE, REPLY_GAP_PREFIX } from "../../../workers/query-gateway/src/national-reply-gap.js";

const RECORDS = [
  { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市" },
  { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市" },
  { id: 3, kind: "council_transcript", jurisdiction: "高雄市" },
  { id: 4, kind: "council_qa", jurisdiction: "臺中市" },
  { id: 5, kind: "bill", jurisdiction: "臺北市" },
];

test("reply gap sentence counts catalog-only records by jurisdiction when the question asks about replies", () => {
  assert.deepEqual(councilCatalogReplyGapSentence(RECORDS, "臺北市議會今年哪些警政書面質詢還查不到答復？"), {
    text: REPLY_GAP_PREFIX + "臺北市 2 筆、高雄市 1 筆，共 3 筆。" + REPLY_GAP_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("reply gap sentence is null when the question is not about replies", () => {
  assert.equal(councilCatalogReplyGapSentence(RECORDS, "臺北市議會今年有哪些關於警察執法爭議的書面質詢？"), null);
});

test("reply gap sentence is null without eligible records or without a records array", () => {
  assert.equal(councilCatalogReplyGapSentence(RECORDS.filter(record => record.id === 4), "高雄市警察局在最近一次業務質詢中回應了哪些議員？"), null);
  assert.equal(councilCatalogReplyGapSentence(null, "高雄市警察局在最近一次業務質詢中回應了哪些議員？"), null);
});

test("reply gap sentence dedupes records by id and labels missing jurisdictions", () => {
  const result = councilCatalogReplyGapSentence([{ id: 9, kind: "council_transcript" }, { id: 9, kind: "council_transcript" }], "怎麼答？");
  assert.equal(result.text, REPLY_GAP_PREFIX + "未標示轄區 1 筆，共 1 筆。" + REPLY_GAP_NOTE);
  assert.deepEqual(result.record_ids, [9]);
});

test("asksAboutReply ignores whitespace and rejects non-strings", () => {
  assert.equal(asksAboutReply("答 覆"), true);
  assert.equal(asksAboutReply("議案統計"), false);
  assert.equal(asksAboutReply(null), false);
});

test("national-ask includes the reply gap sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilCatalogReplyGapSentence(result.records, question)"));
});
