import test from "node:test";
import assert from "node:assert/strict";

const { noFiguresLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-figures-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const R1 = { id: 31, kind: "council_qa", event_date: "2025-05-02", proposer: "王小明", title: "警力不足", outcome: "本局將持續爭取增補警力，並評估調整勤務", authority: "臺中市政府警察局" };
const R2 = { id: 32, kind: "council_qa", event_date: "2024-11-20", title: "警力不足", outcome: "會再檢討" };
const R3 = { id: 33, kind: "bill", event_date: "2026-01-01", title: "警力議案", outcome: "照案通過" };

const Q = "臺中市警察局過去被問到警力不足時，答復提過哪些數字？";
const EXPECTED = { text: "臺中市政府警察局在本頁的答復摘錄都沒有提到數字或時程；最近一次答復在 2025-05-02，答「本局將持續爭取增補警力」。", record_ids: [31, 32] };

test("figure questions with no figures in any reply say so and cite the newest reply", () => {
  assert.deepEqual(noFiguresLeadSentence([R1, R2, R3], Q), EXPECTED);
});

test("returns null when a reply cites a figure, for non-reply or non-figure questions, without replies, or non-array records", () => {
  assert.equal(noFiguresLeadSentence([R1, R2, R3, { id: 34, kind: "council_qa", title: "警力", outcome: "增補50名警力" }], Q), null);
  assert.equal(noFiguresLeadSentence([R1, R2, R3], "臺中市警察局對警力不足怎麼答？"), null);
  assert.equal(noFiguresLeadSentence([R1, R2, R3], "臺中市議員問過警力數字嗎？"), null);
  assert.equal(noFiguresLeadSentence([R3], Q), null);
  assert.equal(noFiguresLeadSentence("records", Q), null);
});

test("undated newest reply uses the undated wording", () => {
  assert.equal(noFiguresLeadSentence([{ ...R2, event_date: undefined }], Q).text,
    "警察局在本頁的答復摘錄都沒有提到數字或時程；其中一筆未標示日期的答復答「會再檢討」。");
});

test("quotes are cut to exactly 40 code points with no ellipsis", () => {
  const lead = noFiguresLeadSentence([{ ...R1, outcome: "答".repeat(50) }], Q);
  assert.ok(lead.text.includes(`「${"答".repeat(40)}」`));
  assert.ok(!lead.text.includes("…"));
});

test("leadTemplateAnswer uses the no-figures lead for figure questions without figures", () => {
  const sentences = [{ text: "共找到 3 筆。", record_ids: [] }, { text: "x", record_ids: [31] }];
  assert.deepEqual(leadTemplateAnswer(sentences, [R1, R2, R3], [], {}, Q)[0], EXPECTED);
});

test("the reply-change lead still wins for consistency questions", () => {
  const sentences = [{ text: "共找到 3 筆。", record_ids: [] }, { text: "x", record_ids: [31] }];
  const lead = leadTemplateAnswer(sentences, [R1, R2, R3], [], {}, "臺中市警察局對警力不足的答復前後一致嗎？提到的數字有變嗎？")[0];
  assert.deepEqual(lead.record_ids, [32, 31]);
});
