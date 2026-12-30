import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyCommitment, excludedCommitmentNote } from "../../../workers/query-gateway/src/national-commitment-kind.js";
import { buildAskAnswer, FOLLOWUP_PHRASES } from "../../../workers/query-gateway/src/national-answer.js";
import { IMPROVEMENT_PLEDGE_PHRASES, councilQaImprovementPledgeSentence, councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";
import { councilCaseListSentence } from "../../../workers/query-gateway/src/national-council-case-list.js";
import { followupCommitmentLeadSentence } from "../../../workers/query-gateway/src/national-followup-lead.js";
import { reaskLeadSentence } from "../../../workers/query-gateway/src/national-reask-lead.js";

const kind = (text, phrases = FOLLOWUP_PHRASES) => classifyCommitment(text, phrases)?.kind;

const qa = (id, fields) => ({
  id, kind: "council_qa", event_date: "2026-05-01",
  title: `${fields.proposer}議員問警察局：監視器`, ...fields,
});

const FUTURE_QA = qa(1, { proposer: "王甲明", event_date: "2026-06-01", outcome: "會後提供書面資料" });
const DONE_QA = qa(2, { proposer: "王乙明", event_date: "2026-05-01", outcome: "補充資料今年四月已有送件" });
const UNCLEAR_QA = qa(3, { proposer: "王丙明", event_date: "2026-04-01", outcome: "這個在書面資料裡面都有" });
const FOLLOWUP_QUESTION = "答復中有哪些會後追蹤承諾？";

test("classifyCommitment marks already-delivered replies as done", () => {
  for (const text of [
    "補充資料今年四月已有送件",
    "補充資料的部分，今年四月已有送件",
    "書面資料有送到議員服務處",
    "已將書面資料提供議員參考",
    "已於上個月提供議員書面資料",
    "會後已提供書面資料",
  ]) {
    assert.equal(kind(text), "done", text);
  }
});

test("classifyCommitment marks open commitments as future", () => {
  for (const text of [
    "會後提供書面資料",
    "四月已送件，會後再提供議員補充資料",
    "本局將提供議員書面資料",
    "書面資料還沒有送到，會後補充",
    "送市府研究辦理",
  ]) {
    assert.equal(kind(text), "future", text);
  }
  const classified = classifyCommitment("相關數據會後再提供，並提供議員參考", FOLLOWUP_PHRASES);
  assert.equal(classified.kind, "future");
  assert.ok(classified.phrases.includes("會後再提供"));
  assert.ok(classified.phrases.includes("提供議員"));
});

test("classifyCommitment marks undecidable replies as unclear", () => {
  for (const text of [
    "這個在書面資料裡面都有",
    "會後提供的資料，今年四月已有送件",
    "委員會提供議員的名單",
  ]) {
    assert.equal(kind(text), "unclear", text);
  }
});

test("classifyCommitment returns null when no phrase matches", () => {
  assert.equal(classifyCommitment("持續加強取締", FOLLOWUP_PHRASES), null);
  assert.equal(classifyCommitment(null, FOLLOWUP_PHRASES), null);
});

test("classifyCommitment handles improvement pledge phrases", () => {
  assert.equal(kind("已持續加強巡邏", IMPROVEMENT_PLEDGE_PHRASES), "done");
  assert.equal(kind("將持續加強巡邏", IMPROVEMENT_PLEDGE_PHRASES), "future");
  assert.equal(kind("已完成增設，後續會加強巡邏", IMPROVEMENT_PLEDGE_PHRASES), "future");
});

test("excludedCommitmentNote formats the four combinations", () => {
  assert.equal(excludedCommitmentNote(0, 0), "");
  assert.equal(excludedCommitmentNote(2, 0), "另有 2 筆是已送出或已辦理的說明，未列入待追蹤。");
  assert.equal(excludedCommitmentNote(0, 3), "另有 3 筆無法判定是否為承諾，未列入待追蹤。");
  assert.equal(excludedCommitmentNote(2, 3), "另有 2 筆是已送出或已辦理的說明、3 筆無法判定是否為承諾，未列入待追蹤。");
});

test("councilCaseListSentence lists only future commitments and counts the rest", () => {
  const lead = councilCaseListSentence([FUTURE_QA, DONE_QA, UNCLEAR_QA], FOLLOWUP_QUESTION);
  assert.ok(lead !== null);
  assert.ok(lead.text.includes("找到 1 筆"), lead.text);
  assert.ok(lead.text.includes("未找到公開結案證據"), lead.text);
  assert.ok(lead.text.includes("另有 1 筆是已送出或已辦理的說明、1 筆無法判定是否為承諾"), lead.text);
  assert.deepEqual(lead.record_ids, [1]);
});

test("a councilor with only delivered replies reports no pending commitment", () => {
  const question = "王乙明議員關心的案子，答復中有哪些會後追蹤承諾？";
  for (const lead of [
    councilCaseListSentence([FUTURE_QA, DONE_QA, UNCLEAR_QA], question),
    followupCommitmentLeadSentence([FUTURE_QA, DONE_QA, UNCLEAR_QA], question),
  ]) {
    assert.ok(lead !== null);
    assert.ok(lead.text.includes("查不到尚待追蹤的承諾"), lead.text);
    assert.ok(!lead.text.includes("王甲明"), lead.text);
    assert.ok(!lead.text.includes("王丙明"), lead.text);
  }
});

test("councilQaImprovementPledgeSentence returns null for a done-only reply", () => {
  assert.equal(councilQaImprovementPledgeSentence([
    { id: 1, kind: "council_qa", outcome: "已持續加強巡邏", event_date: "2026-05-01" },
  ]), null);
});

test("buildAskAnswer skips the follow-up sentence for a done-only reply", () => {
  const answer = buildAskAnswer([
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王乙明議員問警察局：監視器", event_date: "2026-05-20", proposer: "王乙明", authority: "警察局", outcome: "補充資料今年四月已有送件" },
  ], { total: 1, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences.every(entry => !entry.text.startsWith("答復中含會後追蹤承諾")));
});

test("councilQaLatestDayFollowupSentence notes a done-only latest day", () => {
  const result = councilQaLatestDayFollowupSentence([
    { id: 1, kind: "council_qa", outcome: "補充資料今年四月已有送件", event_date: "2026-05-01" },
  ]);
  assert.ok(result !== null);
  assert.ok(result.text.includes("沒有尚待追蹤的承諾"), result.text);
  assert.ok(!result.text.includes("承諾用語："), result.text);
});

test("reaskLeadSentence returns null when the only earlier reply is done", () => {
  assert.equal(reaskLeadSentence([
    qa(1, { proposer: "王甲明", event_date: "2026-03-01", outcome: "補充資料今年四月已有送件" }),
    qa(2, { proposer: "王甲明", event_date: "2026-06-01", outcome: "評估中" }),
  ], "臺中市警察局過去承諾過的事，議員後來有再追問嗎？"), null);
});
