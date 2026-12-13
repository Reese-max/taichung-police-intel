import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { TPE_REPLY_LINK_NOTE, TPE_REPLY_LINK_PREFIX, tpeDqReplyLinkSentence } from "../../../workers/query-gateway/src/national-reply-gap.js";

const RECORDS = [
  { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-10-01", proposer: "甲", title: "A", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
  { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-11-02", proposer: "乙", title: "警察執法爭議", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=ab12" },
  { id: 3, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "", official_url: "https://gaz.tcc.gov.tw/search/dq/x" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-09-01", title: "B", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12" },
  { id: 5, kind: "council_written_interpellation", jurisdiction: "新北市", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=x" },
  { id: 6, kind: "council_qa", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=y" },
  { id: 7, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "C" },
];

const REPLY_QUESTION = "臺北市議會今年哪些警政書面質詢還查不到答復？";

test("Taipei written interpellations split by official reply link, no-link records listed newest first", () => {
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, REPLY_QUESTION), {
    text: TPE_REPLY_LINK_PREFIX + "本頁 4 筆中，2 筆官方頁面已附答復連結（本站未收錄答復內容）、2 筆同步時官方頁面未見答復連結，依日期由新到舊列前 2 筆：2026-11-02 乙議員「警察執法爭議」；日期未標示「（無標題）」。" + TPE_REPLY_LINK_NOTE,
    record_ids: [1, 2, 3, 4],
  });
});

test("sentence omits the listing when every eligible record already has a reply link", () => {
  const result = tpeDqReplyLinkSentence(RECORDS.filter(record => record.id === 1 || record.id === 4), REPLY_QUESTION);
  assert.deepEqual(result, {
    text: TPE_REPLY_LINK_PREFIX + "本頁 2 筆中，2 筆官方頁面已附答復連結（本站未收錄答復內容）、0 筆同步時官方頁面未見答復連結。" + TPE_REPLY_LINK_NOTE,
    record_ids: [1, 4],
  });
});

test("sentence is null when the question is not about replies, records are ineligible, or records is not an array", () => {
  assert.equal(tpeDqReplyLinkSentence(RECORDS, "臺北市議會今年有哪些關於警察執法爭議的書面質詢？"), null);
  assert.equal(tpeDqReplyLinkSentence(RECORDS.filter(record => record.id >= 5), REPLY_QUESTION), null);
  assert.equal(tpeDqReplyLinkSentence(null, REPLY_QUESTION), null);
});

test("national-ask includes the Taipei reply link sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("tpeDqReplyLinkSentence(result.records, question, { councilor: councilorName })"));
});
