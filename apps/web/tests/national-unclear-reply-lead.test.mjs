import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unclearReplyLeadSentence, applyUnclearReplyLead } from "../../../workers/query-gateway/src/national-unclear-reply-lead.js";

const A = { id: 1, kind: "council_qa", title: "增設監視器", proposer: "吳佩芸", event_date: "2026-10-01", outcome: "本局將審慎評估增設地點", authority: "警察局" };
const B = { id: 2, kind: "council_qa", title: "警力不足", proposer: "張三豐", event_date: "2026-11-05", outcome: "會再研議調整警力配置", authority: "警察局" };
const C = { ...A, id: 3, event_date: "2026-12-01", outcome: "今年已取締1200件，將持續評估" };
const D = { ...A, id: 4, event_date: "2026-12-02", outcome: "將研議後會後提供書面資料" };
const E = { id: 5, kind: "bill", outcome: "研議" };
const records = [A, B, C, D, E];
const question = "臺中市議會哪些議員問過的事，警察局還沒有明確答復？";

test("unclear replies lead with latest and councilors", () => {
  assert.deepEqual(unclearReplyLeadSentence(records, question), { text: "有 2 筆質詢問答的警察局答復只表示研議或評估、未提數字或時程，提問議員包括張三豐、吳佩芸；最近一筆是 2026-11-05 張三豐議員問「警力不足」，警察局答「會再研議調整警力配置」。", record_ids: [2, 1] });
  assert.deepEqual(unclearReplyLeadSentence(records, "吳佩芸議員問過的事，警察局哪些還沒有明確答復？"), { text: "吳佩芸議員問過的事中，有 1 筆警察局答復只表示研議或評估、未提數字或時程；最近一筆是 2026-10-01 問「增設監視器」，警察局答「本局將審慎評估增設地點」。", record_ids: [1] });
  const long = unclearReplyLeadSentence([{ ...A, outcome: "研議" + "甲".repeat(100) }], question);
  assert.ok(long.text.includes("「研議" + "甲".repeat(37) + "…」"));
  assert.ok(long.source_text.includes("「研議" + "甲".repeat(100) + "」"));
  assert.match(unclearReplyLeadSentence(["張三豐", "吳佩芸", "李小明", "王大明", "陳小華"].map((proposer, i) => ({ ...A, id: i + 1, proposer })), question).text, /等 5 位/);
  assert.equal(unclearReplyLeadSentence(records, "臺中市議會哪些議員問過詐騙？"), null);
  assert.equal(unclearReplyLeadSentence(records, null), null);
  assert.equal(unclearReplyLeadSentence([C, D, E], question), null);
  assert.equal(unclearReplyLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = unclearReplyLeadSentence(records, question);
  const generic = [{ text: "本頁有 4 筆議會質詢問答。" }, { text: "後續。" }];
  assert.deepEqual(applyUnclearReplyLead(generic, records, question), [lead, generic[1]]);
  const other = [{ text: "其他內容。" }];
  assert.deepEqual(applyUnclearReplyLead(other, records, question), [lead, ...other]);
  assert.strictEqual(applyUnclearReplyLead(other, records, "詐騙"), other);
  assert.equal(applyUnclearReplyLead(null, records, question), null);
  assert.equal(applyUnclearReplyLead(undefined, records, question), undefined);
});

test("integration and fixture include the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyUnclearReplyLead(answer.sentences, result.records, question)"));
  assert.ok(readFileSync(new URL("../../../tests/governed_policy_fixture.py", import.meta.url), "utf8").includes("workers/query-gateway/src/national-unclear-reply-lead.js"));
});
