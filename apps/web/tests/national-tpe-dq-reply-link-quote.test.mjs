import assert from "node:assert/strict";
import test from "node:test";

import { tpeDqReplyLinkSentence } from "../../../workers/query-gateway/src/national-reply-gap.js";

const QUESTION = "臺北市議會今年哪些警政書面質詢還查不到答復？";

function record(id, title) {
  return {
    id,
    kind: "council_written_interpellation",
    jurisdiction: "臺北市",
    official_url: `https://gaz.tcc.gov.tw/odcp/detail?id=${id}`,
    event_date: `2026-10-0${id}`,
    proposer: "王大明",
    title,
  };
}

test("reply-link sentence quotes a 60-character title in full without ellipsis", () => {
  const title = "監視器".repeat(20);
  const result = tpeDqReplyLinkSentence([record(1, title)], QUESTION);
  assert.ok(result.text.includes(`王大明議員「${title}」`));
  assert.ok(!result.text.includes("…"));
});

test("reply-link sentence clips a 130-character title to 120 characters", () => {
  const title = "甲".repeat(100) + "乙".repeat(30);
  const result = tpeDqReplyLinkSentence([record(2, title)], QUESTION);
  assert.ok(result.text.includes(`「${"甲".repeat(100)}${"乙".repeat(20)}…」`));
  assert.ok(!result.text.includes("乙".repeat(21)));
});

test("reply-link sentence still shows （無標題） for an empty title", () => {
  const result = tpeDqReplyLinkSentence([record(3, "")], QUESTION);
  assert.ok(result.text.includes("「（無標題）」"));
});
