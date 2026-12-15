import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { improvementPledgeLeadSentence, applyImprovementPledgeLead } from "../../../workers/query-gateway/src/national-pledge-lead.js";

const A = { id: 1, kind: "council_qa", title: "路口監視器故障", proposer: "陳雅倫", authority: "警察局長", event_date: "2026-09-10", case_number: "第3屆第5次定期會 警察局工作報告及說明", outcome: "將加強巡查並儘速改善" };
const B = { id: 2, kind: "council_qa", title: "詐騙宣導", proposer: "李四", event_date: "2026-08-01", case_number: "第3屆第5次定期會 市政總質詢", outcome: "持續強化宣導" };
const C = { id: 3, kind: "council_qa", title: "酒駕取締", proposer: "陳雅倫", event_date: "2026-07-01", outcome: "已依法取締" };
const D = { id: 4, kind: "bill", title: "x", outcome: "將加強" };
const records = [A, B, C, D];
const question = "警察局答應要加強改善的事項有哪些？";

test("improvement pledges lead with newest matching replies", () => {
  assert.deepEqual(improvementPledgeLeadSentence(records, question), { text: "答復含改善或加強承諾的質詢問答有 2 筆，最近的是：2026-09-10 陳雅倫議員問「路口監視器故障」時，警察局長答「將加強巡查並儘速改善」（承諾用語：將加強、儘速改善）；2026-08-01 李四議員問「詐騙宣導」時，警察局答「持續強化宣導」（承諾用語：持續強化）。", record_ids: [1, 2] });
  assert.deepEqual(improvementPledgeLeadSentence(records, "桃園市警察局長在工作報告中承諾要改善的事項有哪些？"), { text: "只計案號含「工作報告」的紀錄，答復含改善或加強承諾的質詢問答有 1 筆，最近的是：2026-09-10 陳雅倫議員問「路口監視器故障」時，警察局長答「將加強巡查並儘速改善」（承諾用語：將加強、儘速改善）。", record_ids: [1] });
  assert.deepEqual(improvementPledgeLeadSentence(records, "陳雅倫議員問過的事，警察局承諾改善哪些？"), { text: "只計陳雅倫議員的紀錄，答復含改善或加強承諾的質詢問答有 1 筆，最近的是：2026-09-10 陳雅倫議員問「路口監視器故障」時，警察局長答「將加強巡查並儘速改善」（承諾用語：將加強、儘速改善）。", record_ids: [1] });
  assert.deepEqual(improvementPledgeLeadSentence([C], question), { text: "本頁 1 筆質詢問答的答復摘錄中，查不到「會加強」「將改善」等改善承諾用語；是否另有承諾或已辦理完成，市府後續書面答復與管考列管情形不在本站公開資料內。", record_ids: [3] });
});

test("truncated quote keeps full outcome in source_text", () => {
  const E = { id: 5, kind: "council_qa", title: "監視器", proposer: "陳雅倫", event_date: "2026-06-01", outcome: "將加強" + "乙".repeat(50) };
  const result = improvementPledgeLeadSentence([E], question);
  assert.ok(result.text.includes(`「將加強${"乙".repeat(36)}…」`));
  assert.ok(result.source_text.includes(E.outcome));
});

test("null for non-pledge intent and bad input", () => {
  assert.equal(improvementPledgeLeadSentence(records, "桃園市議員問過哪些詐騙議題？"), null);
  assert.equal(improvementPledgeLeadSentence([D], question), null);
  assert.equal(improvementPledgeLeadSentence(records, null), null);
  assert.equal(improvementPledgeLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = improvementPledgeLeadSentence(records, question);
  const generic = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const replaced = applyImprovementPledgeLead(generic, records, question);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0], lead);
  assert.deepEqual(replaced[1], generic[1]);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.equal(applyImprovementPledgeLead(other, records, question).length, 2);
  assert.strictEqual(applyImprovementPledgeLead(other, records, "桃園市議員問過哪些詐騙議題？"), other);
  assert.equal(applyImprovementPledgeLead(null, records, question), null);
});

test("integration includes the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyImprovementPledgeLead(answer.sentences, result.records, question)"));
});
