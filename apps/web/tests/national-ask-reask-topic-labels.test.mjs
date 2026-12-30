import test from "node:test";
import assert from "node:assert/strict";
import { reaskLeadSentence } from "../../../workers/query-gateway/src/national-reask-lead.js";
import { councilQaFollowupReaskSentence, councilQaRepeatSentence } from "../../../workers/query-gateway/src/national-forecast.js";
import { repeatAskerLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";
import { councilCaseListSentence } from "../../../workers/query-gateway/src/national-council-case-list.js";

const reask = "臺中市警察局過去承諾過的事，議員後來有再追問嗎？";
const repeat = "哪些議員多次質詢警察局同一個議題？";
const row = (id, topic, date, outcome = "", proposer = "王甲明") => ({
  id, kind: "council_qa", title: `${proposer}議員問警察局：${topic}`, proposer, event_date: date, outcome,
});
const first = (topic, outcome = "會後提供書面資料") => row(1, topic, "2026-03-01", outcome);
const second = topic => row(2, topic, "2026-06-01");
const ids = result => assert.deepEqual(new Set(result.record_ids), new Set([1, 2]));

test("違停 synonyms match in both reask answers", () => {
  const rows = [first("違停取締"), second("違規停車嚴重")];
  const lead = reaskLeadSentence(rows, reask);
  assert.match(lead.text, /^有，/);
  assert.match(lead.text, /再問「違停」/);
  ids(lead);
  const detail = councilQaFollowupReaskSentence(rows);
  assert.match(detail.text, /再問「違停」/);
  ids(detail);
});

test("generic 員警 does not link unrelated topics", () => {
  const rows = [first("員警加班費"), second("員警槍枝管理")];
  const lead = reaskLeadSentence(rows, reask);
  const detail = councilQaFollowupReaskSentence(rows);
  assert.match(lead.text, /查不到/);
  for (const result of [lead, detail]) {
    assert.doesNotMatch(result.text, /再問「員警」/);
    assert.doesNotMatch(result.text, /再問「.*」/);
  }
  assert.equal(councilQaRepeatSentence(rows), null);
  assert.equal(repeatAskerLeadSentence(rows, repeat), null);
});

test("case list merges 詐欺 with 詐騙", () => {
  ids(councilCaseListSentence([first("詐騙案件"), second("詐欺車手")], reask));
});

test("improvement pledge and 宿舍 synonyms match", () => {
  const result = reaskLeadSentence([first("宿舍漏水", "會加強修繕"), second("職務宿舍整修")], reask);
  assert.match(result.text, /^有，/);
  assert.match(result.text, /再問「宿舍」/);
});

test("unrecognized topic is indeterminate", () => {
  const rows = [first("值勤服裝")];
  for (const result of [reaskLeadSentence(rows, reask), councilQaFollowupReaskSentence(rows)]) {
    assert.match(result.text, /無法判斷/);
    assert.doesNotMatch(result.text, /查不到同一議員|依本頁紀錄查不到/);
    assert.deepEqual(result.record_ids, [1]);
  }
});

test("only comparable commitments are counted and cited", () => {
  const rows = [first("監視器故障"), row(2, "值勤服裝", "2026-04-01", "會後提供書面資料")];
  for (const result of [reaskLeadSentence(rows, reask), councilQaFollowupReaskSentence(rows)]) {
    assert.match(result.text, /1 筆含承諾用語/);
    assert.match(result.text, /另有 1 筆承諾的質詢摘錄沒有可辨識的警政主題/);
    assert.deepEqual(result.record_ids, [1]);
  }
});

test("repeat groups and citations merge traffic accident synonyms", () => {
  const rows = [first("車禍防制", ""), second("交通事故統計")];
  for (const result of [councilQaRepeatSentence(rows), repeatAskerLeadSentence(rows, repeat)]) {
    assert.match(result.text, /問「交通事故」2 次/);
    ids(result);
  }
});

test("same date and different councilors cannot be a reask", () => {
  for (const candidate of [row(2, "違規停車嚴重", "2026-03-01"), row(2, "違規停車嚴重", "2026-06-01", "", "李乙明")]) {
    const rows = [first("違停取締"), candidate];
    assert.match(reaskLeadSentence(rows, reask).text, /查不到/);
    assert.match(councilQaFollowupReaskSentence(rows).text, /查不到/);
    assert.equal(councilQaRepeatSentence(rows), null);
    assert.equal(repeatAskerLeadSentence(rows, repeat), null);
  }
});

test("titles without the councilor prefix match multiple labels", () => {
  const rows = [first("違停及監視器"), second("違規停車嚴重")];
  rows[0].title = "違停及監視器";
  rows[1].title = "違規停車嚴重";
  assert.match(reaskLeadSentence(rows, reask).text, /再問「違停」/);
  assert.match(councilQaFollowupReaskSentence(rows).text, /再問「違停」/);
});
