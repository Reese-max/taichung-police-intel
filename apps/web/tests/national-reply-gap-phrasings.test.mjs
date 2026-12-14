import assert from "node:assert/strict";
import test from "node:test";

import { asksAboutReply, asksPendingReply, councilCatalogReplyGapSentence, REPLY_GAP_PREFIX } from "../../../workers/query-gateway/src/national-reply-gap.js";

test("asksAboutReply treats 回答 and 怎麼回 as reply questions", () => {
  assert.equal(asksAboutReply("警察局怎麼回？"), true);
  assert.equal(asksAboutReply("局長當時怎麼回答？"), true);
});

test("asksAboutReply still rejects non-reply phrasings", () => {
  assert.equal(asksAboutReply("這是怎麼回事"), false);
  assert.equal(asksAboutReply("議案統計"), false);
});

test("asksPendingReply treats 還沒回 and 還沒答 as pending reply questions", () => {
  assert.equal(asksPendingReply("哪些書面質詢警察局還沒回？"), true);
  assert.equal(asksPendingReply("臺北市今年哪些警政書面質詢還沒答？"), true);
});

test("asksPendingReply rejects 回來 and keeps prior exclusions unchanged", () => {
  assert.equal(asksPendingReply("他還沒回來"), false);
  assert.equal(asksPendingReply("臺北市還查不到的質詢"), false);
  assert.equal(asksPendingReply("警察局怎麼答復？"), false);
});

test("reply gap sentence fires for 還沒回 phrasing and lists the record", () => {
  const result = councilCatalogReplyGapSentence(
    [{ id: 1, kind: "council_transcript", jurisdiction: "高雄市" }],
    "高雄市議會哪些質詢還沒回？"
  );
  assert.ok(result.text.startsWith(REPLY_GAP_PREFIX));
  assert.deepEqual(result.record_ids, [1]);
});
