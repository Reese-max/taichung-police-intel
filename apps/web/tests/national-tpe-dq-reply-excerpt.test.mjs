import assert from "node:assert/strict";
import test from "node:test";

import { TPE_REPLY_LINK_NOTE, TPE_REPLY_LINK_PREFIX, tpeDqReplyLinkSentence } from "../../../workers/query-gateway/src/national-reply-gap.js";

const RECORDS = [
  { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-10-01", proposer: "甲", title: "A", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
  { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-11-02", proposer: "乙", title: "警察執法爭議", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=ab12" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-09-01", title: "B", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12" },
  { id: 21, kind: "council_qa", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
  { id: 23, kind: "council_qa", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
  { id: 22, kind: "council_qa", jurisdiction: "新北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12" },
];

const REPLY_QUESTION = "臺北市議會今年哪些警政書面質詢還查不到答復？";

test("Taipei written interpellations with matching council_qa excerpt are counted and cited", () => {
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, REPLY_QUESTION), {
    text: TPE_REPLY_LINK_PREFIX + "本頁 3 筆中，1 筆本站已收錄警察局答復摘錄（見對應的質詢問答紀錄）、1 筆官方頁面已附答復連結（本站未收錄答復內容）、1 筆同步時官方頁面未見答復連結，依日期由新到舊列前 1 筆：2026-11-02 乙議員「警察執法爭議」。" + TPE_REPLY_LINK_NOTE,
    record_ids: [1, 2, 4, 21],
  });
});

test("sentence is unchanged when no council_qa record matches", () => {
  const result = tpeDqReplyLinkSentence(RECORDS.filter(record => record.id === 1 || record.id === 4), REPLY_QUESTION);
  assert.deepEqual(result, {
    text: TPE_REPLY_LINK_PREFIX + "本頁 2 筆中，2 筆官方頁面已附答復連結（本站未收錄答復內容）、0 筆同步時官方頁面未見答復連結。" + TPE_REPLY_LINK_NOTE,
    record_ids: [1, 4],
  });
});
