import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { REPLY_GAP_PREFIX, TPE_REPLY_LINK_PREFIX, asksPendingReply, promoteReplyGapSentences } from "../../../workers/query-gateway/src/national-reply-gap.js";

const PENDING_Q = "臺北市議會今年哪些警政書面質詢還查不到答復？";

const count = { text: "共找到 5 筆", record_ids: [1] };
const qa = { text: "質詢問答（依日期由新到舊）：x", record_ids: [2] };
const gap = { text: REPLY_GAP_PREFIX + "y", record_ids: [3] };
const link = { text: TPE_REPLY_LINK_PREFIX + "z", record_ids: [4] };
const sync = { text: "這些紀錄最近一次同步於 2026-12-01（資料截至日期）。", record_ids: [1] };

test("asksPendingReply detects questions asking which replies are still missing", () => {
  assert.equal(asksPendingReply("臺北市議會今年哪些警政書面質詢還查不到答復？"), true);
  assert.equal(asksPendingReply("其中哪些還查不到警察局的答復？"), true);
  assert.equal(asksPendingReply("市府尚未答復的書面質詢有哪些"), true);
  assert.equal(asksPendingReply("警察局怎麼答復？"), false);
  assert.equal(asksPendingReply("臺北市還查不到的質詢"), false);
  assert.equal(asksPendingReply(""), false);
  assert.equal(asksPendingReply(null), false);
});

test("promoteReplyGapSentences leads with the reply-link and reply-gap sentences for pending questions", () => {
  assert.deepEqual(promoteReplyGapSentences([count, qa, gap, link, sync], PENDING_Q), [count, link, gap, qa, sync]);
});

test("promoteReplyGapSentences returns the same array for non-pending questions", () => {
  const input = [count, qa, gap, link, sync];
  assert.equal(promoteReplyGapSentences(input, "警察局怎麼答復？"), input);
});

test("promoteReplyGapSentences returns input unchanged when nothing to promote", () => {
  const withoutTargets = [count, qa, sync];
  assert.equal(promoteReplyGapSentences(withoutTargets, PENDING_Q), withoutTargets);
  assert.equal(promoteReplyGapSentences(null, PENDING_Q), null);
  const single = [link];
  assert.equal(promoteReplyGapSentences(single, PENDING_Q), single);
});

test("promoteReplyGapSentences never moves index 0", () => {
  assert.deepEqual(promoteReplyGapSentences([link, qa, gap], PENDING_Q), [link, gap, qa]);
});

test("promoteReplyGapSentences keeps null entries in place without throwing", () => {
  assert.deepEqual(promoteReplyGapSentences([count, null, link], PENDING_Q), [count, link, null]);
});

test("national-ask promotes reply-gap sentences after the council QA intent promotion", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("promoteReplyGapSentences(answer.sentences, question)"));
  assert.ok(source.indexOf("promoteReplyGapSentences(answer.sentences, question)") > source.indexOf("promoteCouncilQaIntentSentence(answer.sentences, question)"));
});
