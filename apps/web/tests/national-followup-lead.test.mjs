import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { followupCommitmentLeadSentence, applyFollowupCommitmentLead } from "../../../workers/query-gateway/src/national-followup-lead.js";

const A = { id: 1, kind: "council_qa", title: "增設路口監視器", proposer: "吳佩芸", authority: "警察局", event_date: "2026-03-01", outcome: "會後提供各分局設置清單" };
const B = { id: 2, kind: "council_qa", title: "詐騙車手查緝", proposer: "張三豐", event_date: "2026-05-01", outcome: "本局將提供議員書面資料" };
const C = { id: 3, kind: "council_qa", title: "酒駕取締", proposer: "吳佩芸", event_date: "2026-04-01", outcome: "持續加強取締" };
const D = { id: 4, kind: "bill", title: "x", outcome: "會後提供" };
const question = "臺中市警察局答應會後提供哪些資料？";

test("followup commitment lead lists the newest pledged replies first", () => {
  assert.deepEqual(followupCommitmentLeadSentence([A, B, C, D], question), {
    text: "含會後追蹤承諾的答復有 2 筆，最近的是：2026-05-01 張三豐議員問「詐騙車手查緝」時，警察局答「本局將提供議員書面資料」（承諾用語：書面資料、提供議員）；2026-03-01 吳佩芸議員問「增設路口監視器」時，警察局答「會後提供各分局設置清單」（承諾用語：會後提供）。",
    record_ids: [2, 1],
  });
  assert.deepEqual(followupCommitmentLeadSentence([A, B, C, D], "吳佩芸議員質詢時，警察局承諾會後提供什麼？"), {
    text: "只計吳佩芸議員的紀錄，含會後追蹤承諾的答復有 1 筆，最近的是：2026-03-01 吳佩芸議員問「增設路口監視器」時，警察局答「會後提供各分局設置清單」（承諾用語：會後提供）。",
    record_ids: [1],
  });
  assert.deepEqual(followupCommitmentLeadSentence([C], question), {
    text: "本頁 1 筆質詢問答的答復摘錄中，查不到會後提供、書面資料等追蹤承諾用語；市府後續書面答復與管考列管情形不在本站公開資料內。",
    record_ids: [3],
  });
});

test("long quotes truncate in text and stay full in source_text", () => {
  const E = { id: 5, kind: "council_qa", title: "監視器", proposer: "吳佩芸", event_date: "2026-06-01", outcome: "會後提供" + "甲".repeat(50) };
  const lead = followupCommitmentLeadSentence([E], question);
  assert.ok(lead.text.includes(`「會後提供${"甲".repeat(35)}…」`));
  assert.ok(lead.source_text.includes("「會後提供" + "甲".repeat(50) + "」"));
});

test("non-followup intents and ineligible input return null", () => {
  assert.equal(followupCommitmentLeadSentence([A, B], "臺中市警察局最近一次業務質詢答應會後提供哪些資料？"), null);
  assert.equal(followupCommitmentLeadSentence([A, B], "吳佩芸議員問過哪些議題？"), null);
  assert.equal(followupCommitmentLeadSentence([D], question), null);
  assert.equal(followupCommitmentLeadSentence([A, B], null), null);
  assert.equal(followupCommitmentLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = followupCommitmentLeadSentence([A, B, C, D], question);
  const generic = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const replaced = applyFollowupCommitmentLead(generic, [A, B, C, D], question);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0], lead);
  assert.deepEqual(replaced[1], generic[1]);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.equal(applyFollowupCommitmentLead(other, [A, B, C, D], question).length, 2);
  assert.strictEqual(applyFollowupCommitmentLead(other, [A, B], "吳佩芸議員問過哪些議題？"), other);
  assert.equal(applyFollowupCommitmentLead(null, [A, B], question), null);
});

test("national-ask wires the followup lead into template answers", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyFollowupCommitmentLead(answer.sentences, result.records, question)"));
});
