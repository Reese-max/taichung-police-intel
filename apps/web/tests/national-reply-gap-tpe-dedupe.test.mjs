import assert from "node:assert/strict";
import test from "node:test";

import { councilCatalogReplyGapSentence, tpeDqReplyLinkSentence, REPLY_GAP_NOTE, REPLY_GAP_PREFIX } from "../../../workers/query-gateway/src/national-reply-gap.js";

const QUESTION = "臺北市議會哪些警政書面質詢還沒回？";

test("reply gap sentence skips Taipei gazette written interpellations already covered by the link sentence", () => {
  const records = [
    { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
    { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/doc/2" },
    { id: 3, kind: "council_transcript", jurisdiction: "高雄市" },
  ];
  assert.deepEqual(councilCatalogReplyGapSentence(records, QUESTION), {
    text: REPLY_GAP_PREFIX + "高雄市 1 筆，共 1 筆。" + REPLY_GAP_NOTE,
    record_ids: [3],
  });
});

test("reply gap sentence is null when every eligible record is a Taipei gazette written interpellation", () => {
  const records = [
    { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
    { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/doc/2" },
  ];
  assert.equal(councilCatalogReplyGapSentence(records, QUESTION), null);
});

test("reply gap sentence still counts Taipei records without a gazette written-interpellation URL", () => {
  const records = [
    { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市" },
    { id: 5, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://example.org/x" },
    { id: 6, kind: "council_transcript", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/t/6" },
  ];
  assert.deepEqual(councilCatalogReplyGapSentence(records, QUESTION), {
    text: REPLY_GAP_PREFIX + "臺北市 3 筆，共 3 筆。" + REPLY_GAP_NOTE,
    record_ids: [4, 5, 6],
  });
});

test("excluded Taipei gazette records are still cited by the reply link sentence", () => {
  const records = [
    { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
    { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/doc/2" },
    { id: 3, kind: "council_transcript", jurisdiction: "高雄市" },
  ];
  const link = tpeDqReplyLinkSentence(records, QUESTION);
  assert.ok(link !== null);
  assert.ok(link.record_ids.includes(1));
  assert.ok(link.record_ids.includes(2));
});
