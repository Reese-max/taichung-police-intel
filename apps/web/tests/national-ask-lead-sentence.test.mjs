import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";
import { leadTemplateAnswer } from "../../../workers/query-gateway/src/national-lead.js";
import { chatAnswerSources, chatLeadFirstAnswer } from "../lib/national-chat.js";
import { validateAskResponse } from "../lib/national-search.js";

const qa = { id: 1, kind: "council_qa", jurisdiction: "臺中市", proposer: "林霈涵", title: "議員就詐騙質詢警察局" + "內容".repeat(40), outcome: "警察局答覆" + "內容".repeat(40), event_date: "2026-08-31" };
const bill = { id: 2, kind: "ly_bill", jurisdiction: "立法院", title: "警察職權行使法第八條修正草案" };
const qa2 = { ...qa, id: 3, proposer: "何文海", event_date: "2026-07-01" };
const qa3 = { ...qa, id: 4, proposer: "林霈涵", event_date: "2026-06-01" };
const bill2 = { ...bill, id: 5, title: "警察職權行使法第十條修正草案" };
for (const [name, records, options] of [
  ["council Q&A", [qa, qa2, qa3], { asks_interpellation: true }],
  ["undated bills with dropped range", [bill, bill2], { dropped_range: { from: "2025-12-14", to: "2026-12-14" } }],
  ["mixed records", [qa, qa2, bill, bill2], {}],
]) {
  test(name + " opens with a short cited answer", () => {
    const built = buildAskAnswer(records, options);
    const answer = { kind: "template", sentences: leadTemplateAnswer(built.sentences, records, [], { q: "詐騙" }) };
    const rendered = chatAnswerSources(chatLeadFirstAnswer(answer), records);
    const lead = rendered.sentences[0];
    assert.ok(Array.from(lead.text).length <= 80);
    assert.doesNotMatch(lead.text, /查詢調整|查詢條件|期間查不到/);
    for (const match of lead.text.matchAll(/「([^」]*)」/g)) assert.ok(Array.from(match[1]).length <= 40);
    assert.ok(lead.refs.length > 0);
    assert.ok(answer.sentences[0].record_ids.every(id => records.some(row => row.id === id)));
    assert.deepEqual(answer.sentences[0].record_ids, records.map(row => row.id));
    if (records.includes(qa2)) {
      assert.match(lead.text, /詐騙/);
      assert.match(lead.text, /林/);
      assert.match(lead.text, /何文海/);
      assert.match(lead.text, /2 位/);
    }
    if (records.includes(bill2)) {
      assert.match(lead.text, /2 筆議案/);
      if (!records.includes(qa)) {
        assert.match(lead.text, /第八條/);
        assert.match(lead.text, /第十條/);
      }
    }
    if (records.includes(qa)) {
      const excerpt = answer.sentences.find(s => s.text.startsWith("質詢問答"));
      for (const match of excerpt.text.matchAll(/「([^」]*)」/g)) assert.ok(Array.from(match[1]).length <= 40);
      assert.equal(rendered.sources.find(source => source.id === qa.id).outcome, qa.outcome);
      assert.equal(rendered.sources.find(source => source.id === qa.id).title, qa.title);
    }
    if (options.dropped_range) assert.ok(answer.sentences.slice(2).some(s => s.text.includes("期間查不到")));
  });
}

test("no results still start with what was not found", () => {
  const answer = buildAskAnswer([]);
  assert.equal(leadTemplateAnswer(answer.sentences, [])[0].text, "查不到符合條件的紀錄。");
});

test("the source list retains the original excerpt even when it differs from the record title", () => {
  const quote = "完整提問內容".repeat(12);
  const original = `質詢問答（依日期由新到舊）：「${quote}」。`;
  const sentences = leadTemplateAnswer([{ text: original, record_ids: [qa.id] }], [qa]);
  assert.ok(!sentences[1].text.includes(quote));
  const data = validateAskResponse({ parser: { kind: "rules" }, filters: {}, notice: "", records: [qa], answer: { kind: "template", sentences } });
  const rendered = chatAnswerSources(data.answer, data.records);
  assert.deepEqual(rendered.sources[0].excerpts, [{ text: original, refs: [1] }]);
  assert.equal(rendered.sources[0].title, qa.title);
  assert.equal(rendered.sources[0].outcome, qa.outcome);
});

test("caveats remain visible after a cited lead and content", () => {
  const caveat = { text: "資料尚未收錄指定議會。", record_ids: [1] };
  const count = { text: "本頁列出 1 筆符合條件的紀錄。", record_ids: [1] };
  const content = { text: "質詢內容。", record_ids: [1] };
  const answer = leadTemplateAnswer([caveat, count, content], [qa], [caveat]);
  assert.deepEqual(answer.slice(1), [content, caveat, count]);
});
