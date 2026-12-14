import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repeatAskerLeadSentence, applyRepeatAskerLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", title: "詐騙防制成效", proposer: "吳佩芸", event_date: "2026-03-01" };
const B = { id: 2, kind: "council_qa", title: "詐騙車手查緝", proposer: "吳佩芸", event_date: "2026-05-01" };
const C = { id: 3, kind: "council_qa", title: "詐騙宣導", proposer: "吳佩芸", event_date: "2026-09-01" };
const D = { id: 4, kind: "council_qa", title: "酒駕取締", proposer: "張三豐", event_date: "2026-04-01" };
const E = { id: 5, kind: "council_qa", title: "酒駕累犯", proposer: "張三豐", event_date: "2026-08-01" };
const F = { id: 6, kind: "council_qa", title: "交通違規", proposer: "李四", event_date: "2026-07-01" };
const all = [A, B, C, D, E, F];
const question = "哪些議員多次質詢警察局同一個議題？";
const expected = {
  text: "在不同日期重複問同一警政議題最多的是吳佩芸議員問「詐騙」3 次（最近 2026-09-01）、張三豐議員問「酒駕」2 次（最近 2026-08-01）。",
  record_ids: [1, 2, 3, 4, 5],
};

test("repeat asker lead names councilor, term, count and latest day", () => {
  assert.deepEqual(repeatAskerLeadSentence(all, question), expected);
  assert.deepEqual(repeatAskerLeadSentence(all, "張三豐議員多次問警察局什麼議題？"), {
    text: "在不同日期重複問同一警政議題最多的是張三豐議員問「酒駕」2 次（最近 2026-08-01）。",
    record_ids: [4, 5],
  });
  assert.deepEqual(repeatAskerLeadSentence(all, "李四議員多次問警察局什麼議題？"), expected);
});

test("a single date of repeats has no lead", () => {
  const sameDay = [
    { id: 7, kind: "council_qa", title: "詐騙防制", proposer: "吳佩芸", event_date: "2026-03-01" },
    { id: 8, kind: "council_qa", title: "詐騙宣導", proposer: "吳佩芸", event_date: "2026-03-01" },
  ];
  assert.equal(repeatAskerLeadSentence(sameDay, question), null);
});

test("unrelated questions and ineligible inputs have no lead", () => {
  for (const q of ["哪些議員問過詐騙？", "吳佩芸議員多次質詢後警察局怎麼答？", null]) {
    assert.equal(repeatAskerLeadSentence(all, q), null);
  }
  assert.equal(repeatAskerLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatches", () => {
  const sentences = [{ text: "本頁有 6 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyRepeatAskerLead(sentences, all, question);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.deepEqual(result[1], sentences[1]);
  assert.equal(applyRepeatAskerLead([{ text: "其他內容。", record_ids: [1] }], all, question).length, 2);
  assert.strictEqual(applyRepeatAskerLead(sentences, all, "哪些議員問過詐騙？"), sentences);
  assert.equal(applyRepeatAskerLead(null, all, question), null);
  assert.equal(applyRepeatAskerLead(undefined, all, question), undefined);
});

test("national ask applies the repeat asker lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyRepeatAskerLead(answer.sentences, result.records, question)"));
});
