import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { TPE_REPLY_LINK_NOTE, TPE_REPLY_LINK_PREFIX, tpeDqReplyLinkSentence } from "../../../workers/query-gateway/src/national-reply-gap.js";

const RECORDS = [
  { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-10-01", proposer: "王小明", title: "A", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=11" },
  { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-11-02", proposer: "王小明", title: "警察執法爭議", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=ab12" },
  { id: 3, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-11-05", proposer: "李大華", title: "交通違規", official_url: "https://gaz.tcc.gov.tw/pdf/viewer.html?id=cd34" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-09-01", proposer: "李大華", title: "B", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12" },
  { id: 5, kind: "council_qa", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=12" },
];

const Q = "王小明議員的書面質詢市府答復了嗎？";

test("scoping to 王小明 counts and lists only that councilor's records", () => {
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, { councilor: "王小明" }), {
    text: TPE_REPLY_LINK_PREFIX + "只計王小明議員，本頁 2 筆中，1 筆官方頁面已附答復連結（本站未收錄答復內容）、1 筆同步時官方頁面未見答復連結，依日期由新到舊列前 1 筆：2026-11-02 王小明議員「警察執法爭議」。" + TPE_REPLY_LINK_NOTE,
    record_ids: [1, 2],
  });
});

test("scoping to 李大華 counts and lists only that councilor's records, citing only matching qa excerpts", () => {
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, { councilor: "李大華" }), {
    text: TPE_REPLY_LINK_PREFIX + "只計李大華議員，本頁 2 筆中，1 筆本站已收錄警察局答復摘錄（見對應的質詢問答紀錄）、0 筆官方頁面已附答復連結（本站未收錄答復內容）、1 筆同步時官方頁面未見答復連結，依日期由新到舊列前 1 筆：2026-11-05 李大華議員「交通違規」。" + TPE_REPLY_LINK_NOTE,
    record_ids: [3, 4, 5],
  });
});

test("unscoped, empty, null, missing, or non-matching councilor all return the unscoped baseline", () => {
  const baseline = tpeDqReplyLinkSentence(RECORDS, Q);
  assert.deepEqual(baseline.record_ids, [1, 2, 3, 4, 5]);
  assert.ok(!baseline.text.includes("只計"));
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, { councilor: "陳某某" }), baseline);
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, { councilor: "" }), baseline);
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, { councilor: null }), baseline);
  assert.deepEqual(tpeDqReplyLinkSentence(RECORDS, Q, {}), baseline);
});

test("national-ask passes the question's councilor to the Taipei reply link sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("tpeDqReplyLinkSentence(result.records, question, { councilor: councilorName })"));
});
